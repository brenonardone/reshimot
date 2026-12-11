import { novoId } from './dsp';
import { quadrosYin, segmentar, type NotaSeg } from './yin';
import { medirExpressao, type NotaComExpressao } from './expressao';
import type { DrumHit, RawNote } from '../midi/types';
import type { Ataque } from './onsets';

export type Detector = 'auto' | 'ia' | 'yin';

export interface ResultadoDeteccao {
  notas: NotaComExpressao[];
  usado: 'ia' | 'yin';
  aviso?: string;
}

/** Detecta a melodia: basic-pitch (IA) com fallback automático para YIN. */
export async function detectarMelodia(
  audio: Float32Array,
  sampleRate: number,
  detector: Detector,
  progresso?: (p: number) => void,
): Promise<ResultadoDeteccao> {
  // a curva de altura (YIN) serve aos dois detectores: mede vibrato, scoop e deslizes
  const quadros = quadrosYin(audio, sampleRate);
  const comExpr = (notas: NotaSeg[]) => medirExpressao(notas, quadros);
  if (detector !== 'yin') {
    try {
      const { detectarNotasBasicPitch } = await import('./basicpitch');
      const notas = await detectarNotasBasicPitch(audio, sampleRate, progresso);
      if (notas.length || detector === 'ia') return { notas: comExpr(notas), usado: 'ia' };
    } catch (e) {
      console.warn('basic-pitch falhou, usando YIN', e);
      if (detector === 'ia') {
        return { notas: comExpr(segmentar(quadros)), usado: 'yin', aviso: 'A IA não carregou; usei o detector rápido (YIN).' };
      }
    }
  }
  return { notas: comExpr(segmentar(quadros)), usado: 'yin' };
}

/** Segundos → batidas, a partir de um BPM e de um deslocamento (em segundos) do tempo 1. */
export function paraBatidas(notas: NotaComExpressao[], bpm: number, offsetSeg = 0): RawNote[] {
  const k = bpm / 60;
  return notas.map((n) => ({
    id: novoId(),
    pitch: n.pitch,
    start: Math.max(0, (n.inicio - offsetSeg) * k),
    dur: (n.fim - n.inicio) * k,
    rms: n.rms,
    ...(n.expr ? { expr: n.expr } : {}),
  }));
}

export function ataquesParaBatidas(ataques: Ataque[], bpm: number, offsetSeg = 0): DrumHit[] {
  const k = bpm / 60;
  return ataques.map((a) => ({
    id: novoId('h'),
    kind: a.kind,
    start: Math.max(0, (a.t - offsetSeg) * k),
    dur: 0.25,
    rms: a.rms,
    centroide: a.centroide,
    grave: a.grave,
    decaimento: a.decaimento,
  }));
}
