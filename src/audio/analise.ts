import type { ScaleId } from '../midi/types';

/** Perfis de Krumhansl-Kessler (peso de cada grau na tonalidade). */
const PERFIL_MAIOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const PERFIL_MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlacao(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export interface Tom {
  key: number;
  scale: Extract<ScaleId, 'maior' | 'menor'>;
  confianca: number;
}

/** Tom pela distribuição das classes de altura (ponderada pela duração). */
export function detectarTom(notas: { pitch: number; dur: number }[]): Tom | null {
  if (notas.length < 3) return null;
  const hist = new Array(12).fill(0);
  for (const n of notas) hist[((Math.round(n.pitch) % 12) + 12) % 12] += Math.max(0.05, n.dur);
  let melhor: Tom | null = null;
  for (let k = 0; k < 12; k++) {
    for (const [scale, perfil] of [['maior', PERFIL_MAIOR], ['menor', PERFIL_MENOR]] as const) {
      const rot = perfil.map((_, i) => perfil[(i - k + 12) % 12]);
      const r = correlacao(hist, rot);
      if (!melhor || r > melhor.confianca) melhor = { key: k, scale, confianca: r };
    }
  }
  return melhor;
}

export interface Andamento {
  bpm: number;
  /** Tempo (s) do primeiro tempo forte — vira a batida 0. */
  offset: number;
  confianca: number;
}

/**
 * BPM pelos ataques: procura o período cuja grade (tempos e colcheias) melhor
 * alinha os inícios das notas, com preferência suave por andamentos comuns (~105).
 */
export function detectarBpm(ataques: number[], pesos?: number[]): Andamento | null {
  if (ataques.length < 4) return null;
  const w = pesos ?? ataques.map(() => 1);
  const W = w.reduce((s, x) => s + x, 0);
  const fase = (periodo: number) => {
    let re = 0, im = 0;
    ataques.forEach((t, i) => {
      const a = (2 * Math.PI * t) / periodo;
      re += w[i] * Math.cos(a);
      im += w[i] * Math.sin(a);
    });
    return { mag: Math.hypot(re, im) / W, ang: Math.atan2(im, re) };
  };
  let melhor: { bpm: number; score: number } | null = null;
  for (let bpm = 60; bpm <= 180; bpm += 0.25) {
    const T = 60 / bpm;
    const z4 = fase(T).mag;
    const z8 = fase(T / 2).mag;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 105) / 0.5) ** 2);
    const score = (0.55 * z4 + 0.45 * z8) * (0.4 + 0.6 * prior);
    if (!melhor || score > melhor.score) melhor = { bpm, score };
  }
  if (!melhor) return null;
  const bpm = Math.round(melhor.bpm);
  const T = 60 / bpm;
  const { ang } = fase(T);
  let tb = ((ang / (2 * Math.PI)) * T + T) % T;
  // tempo 1 = ponto da grade mais próximo do primeiro ataque (sem passar dele por muito)
  const primeiro = Math.min(...ataques);
  while (tb + T <= primeiro + T * 0.3) tb += T;
  while (tb > primeiro + T * 0.3) tb -= T;
  return { bpm, offset: Math.max(0, tb), confianca: melhor.score };
}
