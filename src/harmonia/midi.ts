/**
 * MIDI das abas Progressões e Arpejador: notas dos acordes (com ritmo de acompanhamento),
 * exportação .mid (acordes no canal 1, arpejo no canal 2), conversão para uma ideia do
 * Estúdio (mesmo formato de camadas) e envio para instrumentos externos (Web MIDI).
 */
import { gerarMidi } from '../midi/export';
import { aplicarSwing } from '../midi/render';
import type { MidiNote, RawNote } from '../midi/types';
import { perfil } from '../profiles';
import { novoProjeto, type Camada, type Projeto } from '../store/model';
import { novoId } from '../audio/dsp';
import { nomeCifra, type Cifra } from './cifra';
import type { NotaArp } from './arpejador';
import { conduzir } from './voicing';

export type Ritmo = 'longo' | 'charleston' | 'bossa';

export const RITMOS: [Ritmo, string][] = [
  ['longo', 'Sustentado'],
  ['charleston', 'Swing (Charleston)'],
  ['bossa', 'Bossa'],
];

export interface TrechoAcorde {
  cifra: Cifra;
  inicio: number;
  dur: number;
}

/** Ataques do acompanhamento, em batidas, dentro de um compasso de 4 tempos: [início, duração]. */
const PADROES_RITMO: Record<Ritmo, [number, number][]> = {
  longo: [[0, 4]],
  charleston: [[0, 1.2], [1.5, 2.3]],
  bossa: [[0, 1.4], [1.5, 0.9], [2.5, 1.4], [3.5, 0.4]],
};

/** Ataques que cabem num trecho de `dur` batidas (trechos de 2 tempos usam a 1ª metade do padrão). */
function ataques(ritmo: Ritmo, dur: number): [number, number][] {
  if (ritmo === 'longo') return [[0, dur]];
  const out: [number, number][] = [];
  for (let base = 0; base < dur - 1e-6; base += 4) {
    for (const [a, d] of PADROES_RITMO[ritmo]) if (base + a < dur - 1e-6) out.push([base + a, Math.min(d, dur - base - a)]);
  }
  return out.length ? out : [[0, dur]];
}

export interface OpcoesAcordes {
  ritmo: Ritmo;
  inversao: number;
  swing: number;
  /** Força (velocity) dos acordes. */
  forca?: number;
  comBaixo?: boolean;
}

/** Notas dos acordes (baixo + mão direita), com condução de vozes. Tempos em batidas, já com swing. */
export function notasDosAcordes(trechos: TrechoAcorde[], op: OpcoesAcordes): MidiNote[] {
  const vs = conduzir(
    trechos.map((t) => t.cifra),
    op.inversao,
  );
  const vel = op.forca ?? 78;
  const sw = (b: number) => aplicarSwing(b, op.swing, 8);
  const out: MidiNote[] = [];
  trechos.forEach((t, i) => {
    const v = vs[i];
    if (op.comBaixo !== false) out.push({ id: novoId('n'), pitch: v.baixo, start: t.inicio, dur: t.dur * 0.95, velocity: vel + 6 });
    for (const [a, d] of ataques(op.ritmo, t.dur)) {
      const ini = sw(t.inicio + a);
      const fim = sw(t.inicio + a + d * 0.92);
      for (const p of v.mao) out.push({ id: novoId('n'), pitch: p, start: ini, dur: Math.max(0.05, fim - ini), velocity: a === 0 ? vel : vel - 8 });
    }
  });
  return out.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

export const comoMidiNote = (n: NotaArp): MidiNote => ({ id: novoId('n'), ...n });

export type Som = 'piano' | 'piano-eletrico';
export const SONS: [Som, string][] = [
  ['piano-eletrico', 'Rhodes'],
  ['piano', 'Piano'],
];

/** Arquivo .mid: trilha "Acordes" (canal 1) e "Arpejo" (canal 2), com as cifras como marcadores. */
export function midiHarmonia(o: { acordes: MidiNote[]; arpejo: MidiNote[]; bpm: number; nome: string; som: Som; cifras: TrechoAcorde[] }): Uint8Array {
  const trilhas = [];
  if (o.acordes.length) trilhas.push({ nome: 'Acordes', perfil: perfil(o.som), notas: o.acordes });
  if (o.arpejo.length) trilhas.push({ nome: 'Arpejo', perfil: perfil(o.som), notas: o.arpejo });
  // a 1ª trilha vai no canal 1; se só houver arpejo, ele vai no canal 2 mesmo assim
  if (!o.acordes.length && o.arpejo.length) trilhas.unshift({ nome: 'Acordes', perfil: perfil(o.som), notas: [] });
  return gerarMidi(
    trilhas,
    o.bpm,
    o.nome,
    4,
    o.cifras.map((c) => ({ batida: c.inicio, texto: nomeCifra(c.cifra) })),
  );
}

/** RMS que faz o Estúdio chegar de volta na mesma velocity (velocity = 110 + dB·2,5 em relação à nota mais forte). */
const REF = 0.1;
const rmsDaVelocity = (v: number) => REF * Math.pow(10, (Math.min(110, v) - 110) / 50);

function paraRaw(notas: MidiNote[]): RawNote[] {
  const max = Math.max(...notas.map((n) => n.velocity), 1);
  return notas.map((n) => ({
    id: novoId('n'),
    pitch: n.pitch,
    start: n.start,
    dur: n.dur,
    // a mais forte vira 110 no Estúdio; as outras guardam a diferença
    rms: rmsDaVelocity(110 - (max - n.velocity)),
    manual: true,
  }));
}

/**
 * Nova ideia do Estúdio com as camadas "Acordes" e "Arpejo" (notas sem swing: o swing vai
 * no groove do projeto, como nas gravações). Quantização desligada: as notas já estão na grade.
 */
export function projetoDaHarmonia(o: {
  acordes: MidiNote[];
  arpejo: MidiNote[];
  bpm: number;
  swing: number;
  swingGrade: 8 | 16;
  som: Som;
  tom: number;
  modo: 'maior' | 'menor';
  compassos: number;
  nome: string;
}): Projeto {
  const camada = (nome: string, notas: MidiNote[]): Camada => ({
    id: novoId('c'),
    nome,
    instrumento: o.som,
    notas: paraRaw(notas),
    hits: [],
    volume: nome === 'Arpejo' ? -3 : 0,
    mudo: false,
    solo: false,
    travada: false,
    bpmGravacao: o.bpm,
    voz: false,
  });
  const camadas: Camada[] = [];
  if (o.acordes.length) camadas.push(camada('Acordes', o.acordes));
  if (o.arpejo.length) camadas.push(camada('Arpejo', o.arpejo));
  const p = novoProjeto({ bpm: o.bpm, key: o.tom, scale: o.modo === 'menor' ? 'menor' : 'maior', compassos: o.compassos, nome: o.nome, tags: ['progressão'] });
  p.groove = { ...p.groove, forca: 0, ajustarEscala: false, swing: o.swing, swingGrade: o.swingGrade };
  p.camadas = camadas;
  return p;
}

/* ───────── Web MIDI ───────── */

type SaidaMidi = { id: string; name?: string | null; send(dados: number[], quando?: number): void };
let acesso: { outputs: Map<string, SaidaMidi> } | null = null;

export const temWebMidi = () => typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;

/** Lista as saídas MIDI (pede permissão na 1ª vez). */
export async function saidasMidi(): Promise<{ id: string; nome: string }[]> {
  if (!temWebMidi()) return [];
  if (!acesso) acesso = await (navigator as unknown as { requestMIDIAccess(): Promise<typeof acesso> }).requestMIDIAccess();
  return [...acesso!.outputs.values()].map((o) => ({ id: o.id, nome: o.name || o.id }));
}

/** Envia uma nota (canal 0–15) nos tempos de performance.now() (ms). */
export function enviarNotaMidi(saidaId: string, canal: number, pitch: number, velocity: number, inicioMs: number, fimMs: number) {
  const o = acesso?.outputs.get(saidaId);
  if (!o) return;
  o.send([0x90 | canal, pitch, Math.max(1, Math.min(127, velocity))], inicioMs);
  o.send([0x80 | canal, pitch, 0], fimMs);
}

/** Silencia tudo (All Notes Off nos dois canais). */
export function silenciarMidi(saidaId: string) {
  const o = acesso?.outputs.get(saidaId);
  if (!o) return;
  for (const c of [0, 1]) o.send([0xb0 | c, 123, 0]);
}
