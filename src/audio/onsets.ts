import type { DrumKind } from '../midi/types';
import { fft, mediana, reamostrar } from './dsp';

export interface Ataque {
  t: number;
  kind: DrumKind;
  rms: number;
  /** Centróide espectral (Hz) — útil para depurar a classificação. */
  centroide: number;
}

const SR = 22050;
const N = 1024;
const HOP = 256;

/**
 * Beatbox → ataques. Detecta onsets por fluxo espectral (log-magnitude) com limiar
 * adaptativo e classifica pelo timbre logo após o ataque:
 * grave = bumbo, médio = caixa, agudo = chimbal.
 */
export function detectarAtaques(audio: Float32Array, sampleRate: number): Ataque[] {
  const x = reamostrar(audio, sampleRate, SR);
  const nq = Math.floor((x.length - N) / HOP) + 1;
  if (nq < 3) return [];
  const jan = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  let ant = new Float32Array(N / 2);
  const fluxo = new Float32Array(nq);
  const energia = new Float32Array(nq);
  for (let q = 0; q < nq; q++) {
    const o = q * HOP;
    let e = 0;
    for (let i = 0; i < N; i++) {
      re[i] = x[o + i] * jan[i];
      im[i] = 0;
      e += x[o + i] * x[o + i];
    }
    energia[q] = Math.sqrt(e / N);
    fft(re, im);
    const mag = new Float32Array(N / 2);
    let f = 0;
    for (let k = 1; k < N / 2; k++) {
      mag[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = mag[k] - ant[k];
      if (d > 0) f += d;
    }
    fluxo[q] = f;
    ant = mag;
  }
  const maxF = Math.max(...fluxo);
  const maxE = Math.max(...energia);
  if (maxF <= 0 || maxE < 1e-4) return [];
  const minDist = Math.round((0.06 * SR) / HOP);
  const picos: number[] = [];
  for (let q = 1; q < nq - 1; q++) {
    const viz: number[] = [];
    for (let k = Math.max(0, q - 8); k <= Math.min(nq - 1, q + 8); k++) viz.push(fluxo[k]);
    const limiar = mediana(viz) + 0.12 * maxF;
    let maxLocal = true;
    for (let k = Math.max(0, q - 3); k <= Math.min(nq - 1, q + 3); k++) if (fluxo[k] > fluxo[q]) maxLocal = false;
    const eDepois = Math.max(energia[q], energia[Math.min(nq - 1, q + 1)], energia[Math.min(nq - 1, q + 2)]);
    if (maxLocal && fluxo[q] > limiar && eDepois > maxE * 0.03) {
      if (picos.length && q - picos[picos.length - 1] < minDist) {
        if (fluxo[q] > fluxo[picos[picos.length - 1]]) picos[picos.length - 1] = q;
      } else picos.push(q);
    }
  }
  return picos.map((q) => {
    const t = refinar(x, q * HOP);
    const c = timbre(x, Math.floor(t * SR));
    return { t, kind: classificar(c.centroide, c.grave), rms: c.rms, centroide: c.centroide };
  });
}

/** Acha o início real do ataque dentro do quadro (1º bloco > 25% do pico). */
function refinar(x: Float32Array, o: number): number {
  const B = 44; // ~2 ms
  const a = Math.max(0, o - HOP);
  const b = Math.min(x.length, o + N);
  const blocos: number[] = [];
  for (let i = a; i < b; i += B) {
    let m = 0;
    for (let k = i; k < Math.min(b, i + B); k++) m = Math.max(m, Math.abs(x[k]));
    blocos.push(m);
  }
  let iMax = 0;
  blocos.forEach((m, i) => m > blocos[iMax] && (iMax = i));
  let i0 = iMax;
  while (i0 > 0 && blocos[i0 - 1] > blocos[iMax] * 0.25) i0--;
  return (a + i0 * B) / SR;
}

/** Centróide espectral e fração de energia grave (< 200 Hz) nos ~60 ms após o ataque. */
function timbre(x: Float32Array, ini: number) {
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  let e = 0;
  for (let i = 0; i < N; i++) {
    const v = x[ini + i] ?? 0;
    re[i] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    e += v * v;
  }
  fft(re, im);
  let soma = 0, pond = 0, grave = 0;
  for (let k = 1; k < N / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    const hz = (k * SR) / N;
    soma += p;
    pond += p * hz;
    if (hz < 200) grave += p;
  }
  return { centroide: soma ? pond / soma : 0, grave: soma ? grave / soma : 0, rms: Math.sqrt(e / N) };
}

export function classificar(centroide: number, fracGrave: number): DrumKind {
  if (fracGrave > 0.4 || centroide < 600) return 'kick';
  if (centroide > 4800) return 'hat';
  return 'snare';
}
