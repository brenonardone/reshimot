import type { DrumKind } from '../midi/types';
import { fft, mediana, reamostrar } from './dsp';

/** Características do som logo após o ataque. */
export interface Timbre {
  /** Centróide espectral (Hz): onde está o "brilho" do som. */
  centroide: number;
  /** Fração da energia abaixo de 200 Hz. */
  grave: number;
  /** Tempo (s) até o som cair a 20% do pico. */
  decaimento: number;
}

export interface Ataque extends Timbre {
  t: number;
  kind: DrumKind;
  rms: number;
}

/** Exemplos gravados pelo usuário em "Ensinar meus sons". */
export type Treino = Partial<Record<DrumKind, Timbre[]>>;

const SR = 22050;
const N = 1024;
const HOP = 256;

/**
 * Beatbox → ataques. Detecta onsets por fluxo espectral (log-magnitude) com limiar
 * adaptativo e classifica pelo timbre logo após o ataque:
 * grave = bumbo, médio = caixa, agudo = chimbal.
 */
export function detectarAtaques(audio: Float32Array, sampleRate: number, treino?: Treino): Ataque[] {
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
    const f = { centroide: c.centroide, grave: c.grave, decaimento: decaimento(x, Math.floor(t * SR)) };
    return { t, ...f, kind: classificarComTreino(f, treino), rms: c.rms };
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

/** Regras padrão: grave = bumbo; agudo curto = chimbal; agudo longo = prato; o resto = caixa. */
export function classificar(f: Timbre): DrumKind {
  if (f.grave > 0.4 || f.centroide < 600) return 'kick';
  if (f.centroide > 4800) return f.decaimento > 0.25 ? 'crash' : 'hat';
  return 'snare';
}

const vetor = (f: Timbre) => [Math.log2(Math.max(50, f.centroide)), f.grave * 4, Math.log2(Math.max(0.01, f.decaimento))];

/** Com exemplos do usuário: vizinho mais próximo (médias por peça); sem exemplos, regras padrão. */
export function classificarComTreino(f: Timbre, treino?: Treino): DrumKind {
  const pecas = Object.entries(treino ?? {}).filter(([, v]) => v && v.length) as [DrumKind, Timbre[]][];
  if (pecas.length < 2) return classificar(f);
  const v = vetor(f);
  let melhor: DrumKind = classificar(f);
  let dist = Infinity;
  for (const [kind, exs] of pecas) {
    const m = [0, 1, 2].map((i) => exs.reduce((s, e) => s + vetor(e)[i], 0) / exs.length);
    const d = Math.hypot(v[0] - m[0], v[1] - m[1], (v[2] - m[2]) * 0.7);
    if (d < dist) {
      dist = d;
      melhor = kind;
    }
  }
  return melhor;
}

/** Quanto tempo o som leva para cair a 20% do pico (até 1 s). */
function decaimento(x: Float32Array, ini: number): number {
  const B = 220; // 10 ms
  let pico = 0;
  let iPico = ini;
  for (let i = ini; i < Math.min(x.length, ini + B * 6); i += B) {
    const r = Math.sqrt(x.subarray(i, i + B).reduce((s, v) => s + v * v, 0) / B);
    if (r > pico) {
      pico = r;
      iPico = i;
    }
  }
  for (let i = iPico; i < Math.min(x.length, ini + SR); i += B) {
    const r = Math.sqrt(x.subarray(i, i + B).reduce((s, v) => s + v * v, 0) / B);
    if (r < pico * 0.2) return (i - ini) / SR;
  }
  return 1;
}
