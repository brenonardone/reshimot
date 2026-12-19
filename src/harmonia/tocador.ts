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
let agendadoAte = 0;
const insts = new Map<string, Instrumento>();
let aoMudar: ((tocando: boolean) => void) | null = null;

export const definirAoMudar = (f: typeof aoMudar) => (aoMudar = f);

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

const batidaEm = (t: number) => ancoraB + ((t - ancoraT) * (est?.bpm ?? 120)) / 60;
const tempoDe = (b: number) => ancoraT + ((b - ancoraB) * 60) / (est?.bpm ?? 120);

/** Diferença entre o relógio de áudio e performance.now() (para o Web MIDI). */
function msDe(t: number): number {
  const ctx = Tone.getContext().rawContext as AudioContext;
  const ts = ctx.getOutputTimestamp?.();
  if (ts?.contextTime !== undefined && ts.performanceTime !== undefined) return ts.performanceTime + (t - ts.contextTime) * 1000;
  return performance.now() + (t - ctx.currentTime) * 1000;
}

function agendar() {
  if (!est) return;
  const agora = Tone.now();
  const limite = batidaEm(agora + 0.15);
  const L = est.batidas;
  const spb = 60 / est.bpm;
  for (let ciclo = Math.floor(agendadoAte / L); ciclo * L < limite; ciclo++) {
    for (const f of est.faixas) {
      for (const n of f.notas) {
        const b = ciclo * L + n.start;
        if (b < agendadoAte || b >= limite) continue;
        const t = Math.max(agora, tempoDe(b));
        const d = Math.max(0.03, n.dur * spb);
        if (est.somInterno) instrumento(est.som, f.canal).tocar(n, t, d, spb);
        if (est.saidaMidi) enviarNotaMidi(est.saidaMidi, f.canal, n.pitch, n.velocity, msDe(t), msDe(t + d));
      }
    }
  }
  agendadoAte = limite;
}

/** Começa (ou continua, se já tocando) o loop com estas notas. */
export async function tocarLoop(e: Estado) {
  await iniciarAudio();
  const tocava = !!est;
  if (!tocava) pararEstudio();
  if (tocava && est) {
    // troca as notas sem perder o lugar; BPM novo vale a partir de agora
    const agora = Tone.now();
    ancoraB = batidaEm(agora);
    ancoraT = agora;
    if (est.saidaMidi && est.saidaMidi !== e.saidaMidi) silenciarMidi(est.saidaMidi);
    est = e;
    return;
  }
  est = e;
  ancoraT = Tone.now() + 0.08;
  ancoraB = 0;
  agendadoAte = 0;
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
  est = null;
  insts.forEach((i) => i.liberar());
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
  if (s.tocando && !ant.tocando && est) pararLoop();
});
