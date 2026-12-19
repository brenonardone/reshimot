/**
 * Toca acordes e arpejos em loop com os sintetizadores do app (Piano ou Rhodes do Tone.js).
 *
 * Usa um agendador próprio (olhando 150 ms à frente no relógio de áudio) em vez do
 * Tone.Transport, que é o relógio das camadas do Estúdio: assim um não dispara o outro.
 * Ao tocar aqui, o Estúdio para; ao tocar o Estúdio, isto para.
 */
import * as Tone from 'tone';
import { criarInstrumento, type Instrumento } from '../engine/instruments';
import { iniciarAudio, parar as pararEstudio } from '../engine/player';
import { perfil } from '../profiles';
import { store } from '../store/store';
import type { MidiNote } from '../midi/types';
import { enviarNotaMidi, silenciarMidi, type Som } from './midi';

export interface Faixa {
  notas: MidiNote[];
  /** Canal MIDI externo (0 = acordes, 1 = arpejo). */
  canal: number;
}

interface Estado {
  faixas: Faixa[];
  /** Tamanho do loop em batidas. */
  batidas: number;
  bpm: number;
  som: Som;
  somInterno: boolean;
  saidaMidi: string | null;
}

let est: Estado | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let ancoraT = 0;
let ancoraB = 0;
/** Até que batida cada faixa (canal) já foi agendada. */
const agendadoAte = new Map<number, number>();
/** Instrumento atual de cada faixa ("som:canal"). */
const insts = new Map<string, Instrumento>();
/** Assinatura das notas de cada faixa, para saber o que mudou. */
const assinaturas = new Map<number, string>();
let aoMudar: ((tocando: boolean) => void) | null = null;

export const definirAoMudar = (f: typeof aoMudar) => (aoMudar = f);

/** Quanto à frente (s) as notas são entregues ao áudio: folga para o celular travar sem falhar. */
const HORIZONTE = 0.25;

function instrumento(som: Som, canal: number): Instrumento {
  const k = `${som}:${canal}`;
  let i = insts.get(k);
  if (!i) {
    i = criarInstrumento(perfil(som));
    i.saida.toDestination();
    insts.set(k, i);
  }
  return i;
}

/** Abaixa o volume do instrumento em `t` (sem estalo) e descarta: notas já agendadas nele não soam. */
function aposentar(i: Instrumento, t: number) {
  const g = (i.saida as Tone.Gain).gain;
  if (g) {
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.getValueAtTime(t), t);
    g.linearRampToValueAtTime(0, t + 0.04);
  }
  setTimeout(() => i.dispose(), Math.max(0, (t - Tone.now()) * 1000) + 1500);
}

/** Troca o instrumento das faixas por um novo a partir de `t` (o velho some em 40 ms). */
function renovar(t: number, filtro: (canal: number) => boolean = () => true) {
  for (const [k, i] of [...insts]) {
    if (!filtro(Number(k.split(':')[1]))) continue;
    insts.delete(k);
    aposentar(i, t);
  }
}

const batidaEm = (t: number) => ancoraB + ((t - ancoraT) * (est?.bpm ?? 120)) / 60;
const tempoDe = (b: number) => ancoraT + ((b - ancoraB) * 60) / (est?.bpm ?? 120);

/** Diferença entre o relógio de áudio e performance.now() (para o Web MIDI). */
function msDe(t: number): number {
  const ctx = Tone.getContext().rawContext as AudioContext;
  const ts = ctx.getOutputTimestamp?.();
  if (ts?.contextTime !== undefined && ts.performanceTime !== undefined) return ts.performanceTime + (t - ts.contextTime) * 1000;
  return performance.now() + (t - ctx.currentTime) * 1000;
}

function soar(f: Faixa, n: MidiNote, t: number, d: number) {
  if (!est) return;
  const spb = 60 / est.bpm;
  if (est.somInterno) instrumento(est.som, f.canal).tocar(n, t, d, spb);
  if (est.saidaMidi) enviarNotaMidi(est.saidaMidi, f.canal, n.pitch, n.velocity, msDe(t), msDe(t + d));
}

function agendar() {
  if (!est) return;
  const agora = Tone.now();
  const limite = batidaEm(agora + HORIZONTE);
  const L = est.batidas;
  const spb = 60 / est.bpm;
  for (const f of est.faixas) {
    const de = agendadoAte.get(f.canal) ?? 0;
    for (let ciclo = Math.floor(de / L); ciclo * L < limite; ciclo++) {
      for (const n of f.notas) {
        const b = ciclo * L + n.start;
        if (b < de || b >= limite) continue;
        soar(f, n, Math.max(agora, tempoDe(b)), Math.max(0.03, n.dur * spb));
      }
    }
    agendadoAte.set(f.canal, limite);
  }
}

const assinatura = (f: Faixa) => f.notas.map((n) => `${n.pitch}@${n.start.toFixed(3)}+${n.dur.toFixed(3)}v${n.velocity}`).join(',');

/** Notas que estão soando na batida `b` do loop (começaram antes e ainda não acabaram). */
function soando(f: Faixa, b: number, L: number) {
  const x = ((b % L) + L) % L;
  return f.notas.filter((n) => n.start < x - 1e-6 && n.start + n.dur > x + 1e-6);
}
const chaveSoando = (ns: MidiNote[]) => ns.map((n) => n.pitch).sort((a, b) => a - b).join(',');

/** Começa (ou continua, se já tocando) o loop com estas notas. */
export async function tocarLoop(e: Estado) {
  await iniciarAudio();
  const ant = est;
  if (!ant) pararEstudio();
  if (ant) {
    // troca sem perder o lugar; BPM novo vale a partir de agora. Os 30 ms extras evitam um
    // estouro: um sintetizador recém-criado só assume o volume dele em Tone.now().
    const t = Tone.now() + 0.03;
    const b = batidaEm(t);
    ancoraB = b;
    ancoraT = t;
    if (ant.saidaMidi && ant.saidaMidi !== e.saidaMidi) silenciarMidi(ant.saidaMidi);
    est = e;
    const trocouSom = ant.som !== e.som || ant.somInterno !== e.somInterno;
    for (const f of e.faixas) {
      const sig = assinatura(f);
      if (!trocouSom && assinaturas.get(f.canal) === sig) continue;
      assinaturas.set(f.canal, sig);
      const velha = ant.faixas.find((x) => x.canal === f.canal);
      const agoraNovo = soando(f, b, e.batidas);
      // o mesmo acorde continua soando: deixa como está (sem repetir o ataque)
      if (!trocouSom && velha && chaveSoando(soando(velha, b * 1, ant.batidas)) === chaveSoando(agoraNovo)) continue;
      // mudou o que soa: o som velho some em 40 ms e o novo entra já, do ponto em que o loop está
      renovar(t, (c) => c === f.canal);
      if (ant.saidaMidi) silenciarMidi(ant.saidaMidi);
      agendadoAte.set(f.canal, b);
      const x = ((b % e.batidas) + e.batidas) % e.batidas;
      for (const n of agoraNovo) {
        const resta = n.start + n.dur - x;
        if (resta >= 0.2) soar(f, n, t, resta * (60 / e.bpm));
      }
    }
    agendar();
    return;
  }
  est = e;
  ancoraT = Tone.now() + 0.05;
  ancoraB = 0;
  agendadoAte.clear();
  assinaturas.clear();
  e.faixas.forEach((f) => assinaturas.set(f.canal, assinatura(f)));
  timer = setInterval(agendar, 25);
  agendar();
  aoMudar?.(true);
}

/** Atualiza o que está tocando (sem parar). Não faz nada se parado. */
export function atualizarLoop(e: Estado) {
  if (est) void tocarLoop(e);
}

export function pararLoop() {
  if (timer) clearInterval(timer);
  timer = null;
  if (est?.saidaMidi) silenciarMidi(est.saidaMidi);
  const tocava = !!est;
  est = null;
  // corta também as notas já entregues ao áudio (senão soam depois do Parar)
  if (tocava) renovar(Tone.immediate());
  aoMudar?.(false);
}

export const tocandoLoop = () => !!est;

/** Posição atual em batidas dentro do loop (−1 parado). */
export function posicaoLoop(): number {
  if (!est) return -1;
  const b = batidaEm(Tone.now());
  return b < 0 ? -1 : b % est.batidas;
}

/** Toca uma vez, agora (botão "ouvir acorde"). */
export async function tocarAgora(notas: MidiNote[], som: Som, bpm: number, saidaMidi: string | null, somInterno = true) {
  await iniciarAudio();
  const t0 = Tone.now() + 0.05;
  const spb = 60 / bpm;
  for (const n of notas) {
    const t = t0 + n.start * spb;
    const d = Math.max(0.05, n.dur * spb);
    if (somInterno) instrumento(som, 0).tocar(n, t, d, spb);
    if (saidaMidi) enviarNotaMidi(saidaMidi, 0, n.pitch, n.velocity, msDe(t), msDe(t + d));
  }
}

// o Estúdio começou a tocar: para o loop daqui
store.subscribe((s, ant) => {
  if (!est) return;
  const gravando = (s.fase === 'contagem' || s.fase === 'gravando') && s.fase !== ant.fase;
  const saiu = s.tela !== ant.tela && s.tela !== 'progressoes' && s.tela !== 'arpejador';
  if ((s.tocando && !ant.tocando) || gravando || saiu) pararLoop();
});
