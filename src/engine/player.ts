import * as Tone from 'tone';
import { FREQ_CLIQUE } from '../audio/dsp';
import { perfil } from '../profiles';
import { notasDaCamada } from '../midi/projeto';
import type { MidiNote } from '../midi/types';
import { get, set, store } from '../store/store';
import type { Projeto } from '../store/model';
import { lerAudio } from '../store/audios';
import { criarInstrumento, type Instrumento } from './instruments';

/**
 * Motor de reprodução. O Tone.Transport é o RELÓGIO ÚNICO: metrônomo, camadas,
 * gravação e loop são todos agendados nele.
 */
const transport = () => Tone.getTransport();

interface Voz {
  instrumentoId: string;
  inst: Instrumento;
  canal: Tone.Channel;
  /** Notas atuais da camada (lidas pelo agendador a cada passo: mudar não perde nota). */
  notas: MidiNote[];
  /** Voz original (áudio gravado) sincronizada ao transporte. */
  voz?: { audioId: string; player: Tone.Player };
}

const vozes = new Map<string, Voz>();
let metronomoId: number | null = null;
let clique: Tone.Synth | null = null;
/** Chamado a cada batida do metrônomo (para animação). */
export let aoBater: ((batida: number) => void) | null = null;
export const definirAoBater = (f: typeof aoBater) => (aoBater = f);

/** Precisa ser chamado dentro de um toque do usuário (política de autoplay / iOS). */
export async function iniciarAudio(): Promise<void> {
  if (Tone.getContext().state !== 'running') await Tone.start();
}

// Folga de 0,2 s entre agendar e tocar: no celular, a tela trava um instante ao trocar de
// aba ou de opção e, com a folga padrão (0,1 s), as notas chegavam atrasadas ou estalando.
Tone.getContext().lookAhead = 0.2;
// Limitador na saída: acorde + arpejo + várias camadas somados passavam de 0 dB e o
// alto-falante do celular distorcia (estalo/chiado).
Tone.getDestination().chain(new Tone.Compressor({ threshold: -14, ratio: 3, attack: 0.005, release: 0.15 }), new Tone.Limiter(-1));

export function somClique(): Tone.Synth {
  if (!clique) {
    // ataque de 3 ms: tom limpo (sem estalo de banda larga), fácil de filtrar da gravação
    clique = new Tone.Synth({ oscillator: { type: 'sine' }, envelope: { attack: 0.003, decay: 0.05, sustain: 0, release: 0.02 } }).toDestination();
    clique.volume.value = -6;
  }
  return clique;
}

/** Metrônomo silencioso: um clarão na tela a cada tempo (mais forte no tempo 1). */
export function piscarTela(forte: boolean) {
  let el = document.getElementById('pisca');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pisca';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  el.className = forte ? 'forte' : 'fraco';
  void el.offsetWidth; // reinicia a animação
  el.classList.add('on');
}

const cliques: number[] = [];
let ultimoClique = -Infinity;
/** Cliques que saíram pelo alto-falante entre a e b (tempo do AudioContext). */
export function cliquesEntre(a: number, b: number): number[] {
  return cliques.filter((t) => t >= a && t <= b);
}

/** Toca um clique de metrônomo no tempo absoluto `t` (forte = tempo 1). */
export function tocarClique(t: number, forte: boolean, vibrar = get().ajustes.vibrar) {
  // dois cliques no mesmo instante (contagem + loop já tocando): toca só um
  if (t <= ultimoClique + 0.02) return;
  ultimoClique = t;
  if (!get().ajustes.silencioso) {
    somClique().triggerAttackRelease(forte ? FREQ_CLIQUE.forte : FREQ_CLIQUE.fraco, 0.03, t, forte ? 1 : 0.6);
    cliques.push(t);
    if (cliques.length > 400) cliques.splice(0, cliques.length - 400);
  }
  else Tone.getDraw().schedule(() => piscarTela(forte), t);
  if (vibrar && 'vibrate' in navigator) Tone.getDraw().schedule(() => navigator.vibrate?.(forte ? 40 : 20), t);
}

function configurarMetronomo(ligado: boolean) {
  const tr = transport();
  if (metronomoId !== null) tr.clear(metronomoId);
  metronomoId = null;
  if (!ligado) return;
  metronomoId = tr.scheduleRepeat((t) => {
    const batida = Math.round(tr.getTicksAtTime(t) / tr.PPQ);
    const p = get().projeto;
    tocarClique(t, batida % p.compasso === 0);
    Tone.getDraw().schedule(() => aoBater?.(batida), t);
  }, '4n', 0);
}

/** Abaixa o instrumento em `t` sem estalo e descarta (as notas já agendadas nele não soam mais). */
function aposentar(inst: Instrumento, t = Tone.immediate()) {
  const g = (inst.saida as Tone.Gain).gain;
  if (g) {
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.getValueAtTime(t), t);
    g.linearRampToValueAtTime(0, t + 0.04);
  }
  setTimeout(() => inst.dispose(), 1500);
}

/** Instrumento novo no lugar do atual (o atual some em 40 ms). */
function renovar(v: Voz, t = Tone.immediate()) {
  aposentar(v.inst, t);
  v.inst = criarInstrumento(perfil(v.instrumentoId));
  v.inst.saida.connect(v.canal);
}

/**
 * Agendador único das camadas: a cada semicolcheia do transporte toca as notas que começam
 * nela, lendo as notas ATUAIS de cada camada. Trocar swing, instrumento ou notas com o loop
 * tocando vale no próximo passo, sem recriar eventos (que perdia ou repetia notas).
 */
const PASSO = 0.25;
let agendadorId: number | null = null;
function garantirAgendador() {
  if (agendadorId !== null) return;
  const tr = transport();
  agendadorId = tr.scheduleRepeat((t) => {
    const b0 = Math.round(tr.getTicksAtTime(t)) / tr.PPQ;
    const b1 = b0 + PASSO - 1e-6;
    const spb = 60 / tr.bpm.value;
    for (const v of vozes.values()) {
      for (const n of v.notas) {
        if (n.start < b0 - 1e-6 || n.start >= b1) continue;
        v.inst.tocar(n, t + Math.max(0, n.start - b0) * spb, Math.max(0.03, n.dur * spb), spb);
      }
    }
  }, `${transport().PPQ * PASSO}i`, 0);
}

function sincronizarCamadas(p: Projeto) {
  garantirAgendador();
  const ids = new Set(p.camadas.map((c) => c.id));
  for (const [id, v] of vozes) {
    if (!ids.has(id)) {
      v.voz?.player.unsync().dispose();
      v.notas = [];
      aposentar(v.inst);
      setTimeout(() => v.canal.dispose(), 1600);
      vozes.delete(id);
    }
  }
  for (const c of p.camadas) {
    let v = vozes.get(c.id);
    if (v && v.instrumentoId !== c.instrumento) {
      v.instrumentoId = c.instrumento;
      renovar(v, Tone.now() + 0.03);
    }
    if (!v) {
      const canal = new Tone.Channel({ volume: c.volume, mute: c.mudo, solo: c.solo }).toDestination();
      const inst = criarInstrumento(perfil(c.instrumento));
      inst.saida.connect(canal);
      v = { instrumentoId: c.instrumento, inst, canal, notas: [] };
      vozes.set(c.id, v);
    }
    v.canal.volume.value = c.volume;
    v.canal.mute = c.mudo;
    v.canal.solo = c.solo;
    // voz original: liga/desliga sem mexer nas notas
    const audio = c.voz ? lerAudio(c.audioId) : undefined;
    if (v.voz && (!audio || v.voz.audioId !== c.audioId)) {
      v.voz.player.unsync().dispose();
      v.voz = undefined;
    }
    if (audio && c.audioId && !v.voz) {
      // respeita a taxa do áudio (o salvo no banco é 22 050 Hz)
      const ab = (Tone.getContext().rawContext as unknown as BaseAudioContext).createBuffer(1, audio.samples.length, audio.sampleRate);
      ab.copyToChannel(audio.samples as Float32Array<ArrayBuffer>, 0);
      const buf = new Tone.ToneAudioBuffer(ab);
      const player = new Tone.Player(buf).connect(v.canal);
      player.sync().start(0);
      v.voz = { audioId: c.audioId, player };
    }
    v.notas = notasDaCamada(c, p);
  }
}

function configurarLoop(p: Projeto) {
  const tr = transport();
  tr.bpm.value = p.bpm;
  tr.timeSignature = p.compasso;
  const t = p.trecho && p.trecho[1] < p.compassos ? p.trecho : null;
  const inicio = t ? t[0] : 0;
  const fim = t ? t[1] + 1 : p.compassos;
  tr.setLoopPoints(`${inicio}m`, `${fim}m`);
  tr.loop = true;
}

/** Reconstrói tudo a partir do projeto (rápido: só reagenda eventos). */
export function atualizar(p = get().projeto) {
  configurarLoop(p);
  sincronizarCamadas(p);
}

export async function tocar() {
  await iniciarAudio();
  const p = get().projeto;
  atualizar(p);
  configurarMetronomo(false);
  const tr = transport();
  tr.stop();
  tr.position = p.trecho ? `${p.trecho[0]}m` : 0;
  tr.start('+0.05');
  set({ tocando: true });
}

export function parar() {
  const tr = transport();
  tr.stop();
  // corta também as notas já entregues ao áudio (senão soam depois do Parar)
  vozes.forEach((v) => renovar(v));
  configurarMetronomo(false);
  set({ tocando: false });
}

/** Começa o transporte em `quando` (tempo absoluto), com ou sem metrônomo. */
export function iniciarTransporteEm(quando: number, metronomo: boolean, comLoop: boolean) {
  const p = get().projeto;
  atualizar(p);
  const tr = transport();
  tr.stop();
  tr.loop = comLoop;
  if (comLoop) tr.setLoopPoints(0, `${p.compassos}m`);
  configurarMetronomo(metronomo);
  tr.position = 0;
  tr.start(quando);
}

export function pararTransporte() {
  transport().stop();
  configurarMetronomo(false);
  vozes.forEach((v) => renovar(v));
}

/** Posição atual em batidas (para o cursor do piano roll). */
export function posicaoBatidas(): number {
  const tr = transport();
  return tr.state === 'started' ? tr.ticks / tr.PPQ : -1;
}

/** Prévia: toca uma nota do instrumento. */
export async function previa(instrumentoId: string) {
  await iniciarAudio();
  const prof = perfil(instrumentoId);
  const inst = criarInstrumento(prof);
  inst.saida.toDestination();
  const t = Tone.now() + 0.05;
  const notas = prof.bateria ? [36, 42, 38, 42] : [60, 64, 67, 72].map((n) => Math.max(prof.faixa[0], Math.min(prof.faixa[1], n + prof.oitava * 12)));
  notas.forEach((pitch, i) => inst.tocar({ id: '', pitch, start: 0, dur: 0.25, velocity: 100 }, t + i * 0.18, 0.16));
  setTimeout(() => inst.dispose(), 2500);
}

// Mudanças no projeto refletem na hora (troca de swing, BPM, instrumento… sem reconverter).
let ultimo: Projeto | null = null;
store.subscribe((e) => {
  if (e.projeto === ultimo) return;
  const trechoMudou = ultimo?.trecho !== e.projeto.trecho;
  ultimo = e.projeto;
  if (e.tocando) {
    atualizar(e.projeto);
    // TRAVAR TRECHO: pula direto para o trecho escolhido
    if (trechoMudou && e.projeto.trecho) transport().position = `${e.projeto.trecho[0]}m`;
  }
  else transport().bpm.value = e.projeto.bpm;
});
