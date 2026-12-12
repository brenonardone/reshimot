import { novoId } from './dsp';
import { detectarNotasYin, quadrosYin, segmentar, type NotaSeg } from './yin';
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
/** Intervalos da série harmônica (oitava, 12ª, 2 oitavas, 17ª, 19ª, 7ª harmônica, 3 oitavas). */
const HARMONICOS = [12, 19, 24, 28, 31, 34, 36];

/**
 * A IA às vezes devolve os harmônicos de uma corda como notas (curtas, no ataque) e,
 * raramente, uma oitava abaixo. Sai a nota curta que está num intervalo de harmônico
 * de outra nota bem mais longa soando no mesmo momento.
 */
export function limparHarmonicos(notas: NotaSeg[]): NotaSeg[] {
  return notas.filter((n) => {
    const dur = n.fim - n.inicio;
    if (dur > 0.6) return true; // harmônico falso é curto (só no ataque)
    return !notas.some((o) => {
      if (o === n || o.fim - o.inicio < dur * 2) return false;
      if (o.inicio > n.inicio + 0.05 || o.fim < n.inicio + 0.05) return false; // precisa estar soando no ataque
      const d = Math.round(n.pitch - o.pitch);
      return HARMONICOS.includes(d) || (d === -12 && dur < 0.35);
    });
  });
}

/**
 * Acorde batido (rasgueado): as cordas soam com alguns ms de diferença. Notas que começam
 * dentro da janela viram um bloco só, alinhado à primeira; a mesma nota repetida no bloco some.
 */
export function agruparAcordes(notas: NotaSeg[], janela = 0.06): NotaSeg[] {
  const ord = [...notas].sort((a, b) => a.inicio - b.inicio);
  const out: NotaSeg[] = [];
  let bloco: NotaSeg[] = [];
  const fechar = () => {
    if (!bloco.length) return;
    const ini = bloco[0].inicio;
    const porAltura = new Map<number, NotaSeg>();
    for (const n of bloco) {
      const k = Math.round(n.pitch);
      const v = porAltura.get(k);
      if (!v) porAltura.set(k, { ...n, inicio: ini });
      else {
        v.fim = Math.max(v.fim, n.fim);
        v.rms = Math.max(v.rms, n.rms);
      }
    }
    out.push(...[...porAltura.values()].sort((a, b) => a.pitch - b.pitch));
    bloco = [];
  };
  for (const n of ord) {
    if (bloco.length && n.inicio - bloco[0].inicio > janela) fechar();
    bloco.push(n);
  }
  fechar();
  return out;
}

export interface OpcoesDeteccao {
  /** Gravação de um instrumento tocado (violão, teclado…): IA sempre, acordes em bloco, sem medidas de voz. */
  instrumento?: boolean;
}

/** Detecta a melodia: basic-pitch (IA) com fallback automático para YIN. */
export async function detectarMelodia(
  audio: Float32Array,
  sampleRate: number,
  detector: Detector,
  progresso?: (p: number) => void,
  op: OpcoesDeteccao = {},
): Promise<ResultadoDeteccao> {
  if (op.instrumento) {
    try {
      const { detectarNotasBasicPitch, verificarIA } = await import('./basicpitch');
      if (!(await verificarIA())) throw new Error('a IA não funciona neste aparelho');
      return { notas: agruparAcordes(limparHarmonicos(await detectarNotasBasicPitch(audio, sampleRate, progresso))), usado: 'ia' };
    } catch (e) {
      console.warn('basic-pitch falhou, usando YIN', e);
      return {
        notas: detectarNotasYin(audio, sampleRate),
        usado: 'yin',
        aviso: 'A IA não carregou; usei o detector rápido, que pega uma nota por vez (acordes ficam incompletos).',
      };
    }
  }
  // a curva de altura (YIN) serve aos dois detectores: mede vibrato, scoop e deslizes
  const quadros = quadrosYin(audio, sampleRate);
  const comExpr = (notas: NotaSeg[]) => medirExpressao(notas, quadros);
  if (detector !== 'yin') {
    try {
      const { detectarNotasBasicPitch, verificarIA } = await import('./basicpitch');
      if (!(await verificarIA())) throw new Error('a IA não funciona neste aparelho');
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
