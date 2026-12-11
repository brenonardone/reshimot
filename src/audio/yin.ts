import { hzParaMidi } from '../midi/theory';
import { mediana, reamostrar } from './dsp';

/** Nota detectada em SEGUNDOS, relativa ao início do áudio. */
export interface NotaSeg {
  pitch: number;
  inicio: number;
  fim: number;
  rms: number;
}

export interface Quadro {
  t: number;
  /** Altura MIDI fracionária, ou 0 se sem voz. */
  midi: number;
  conf: number;
  rms: number;
}

const SR = 16000;
const HOP = 160; // 10 ms
const JANELA = 512; // 32 ms de integração
const F_MIN = 65;
const F_MAX = 1200;

/** Detector YIN (de Cheveigné & Kawahara) quadro a quadro. Monofônico. */
export function quadrosYin(audio: Float32Array, sampleRate: number): Quadro[] {
  const x = reamostrar(audio, sampleRate, SR);
  const tauMax = Math.ceil(SR / F_MIN);
  const tauMin = Math.floor(SR / F_MAX);
  const d = new Float32Array(tauMax + 1);
  const quadros: Quadro[] = [];
  for (let pos = 0; pos + JANELA + tauMax < x.length; pos += HOP) {
    let e = 0;
    for (let j = 0; j < JANELA; j++) e += x[pos + j] * x[pos + j];
    const r = Math.sqrt(e / JANELA);
    const t = (pos + JANELA / 2) / SR;
    if (r < 1e-4) {
      quadros.push({ t, midi: 0, conf: 0, rms: r });
      continue;
    }
    // função diferença
    for (let tau = 1; tau <= tauMax; tau++) {
      let s = 0;
      for (let j = 0; j < JANELA; j++) {
        const v = x[pos + j] - x[pos + j + tau];
        s += v * v;
      }
      d[tau] = s;
    }
    // diferença média normalizada cumulativa
    d[0] = 1;
    let soma = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      soma += d[tau];
      d[tau] = soma > 0 ? (d[tau] * tau) / soma : 1;
    }
    let tauEst = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < 0.15) {
        while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++;
        tauEst = tau;
        break;
      }
    }
    if (tauEst < 0) {
      // sem mínimo abaixo do limiar: usa o mínimo global, com confiança baixa
      let min = Infinity;
      for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau] < min) { min = d[tau]; tauEst = tau; }
    }
    const conf = 1 - d[tauEst];
    // interpolação parabólica
    let tauFino = tauEst;
    if (tauEst > 1 && tauEst < tauMax) {
      const a = d[tauEst - 1], b = d[tauEst], c = d[tauEst + 1];
      const den = a + c - 2 * b;
      if (den !== 0) tauFino = tauEst + (a - c) / (2 * den);
    }
    quadros.push({ t, midi: hzParaMidi(SR / tauFino), conf, rms: r });
  }
  return quadros;
}

const db = (r: number) => 20 * Math.log10(Math.max(r, 1e-9));

/**
 * Segmenta os quadros em notas. Uma nota nova começa quando:
 *  - há silêncio/ruído entre trechos com voz;
 *  - a altura muda mais de ~0,8 semitom de forma sustentada;
 *  - o volume cai e volta (rearticulação: "la-la-la" na mesma altura).
 */
export function segmentar(quadros: Quadro[]): NotaSeg[] {
  if (!quadros.length) return [];
  const hop = quadros.length > 1 ? quadros[1].t - quadros[0].t : HOP / SR;
  const dbs = quadros.map((q) => db(q.rms));
  const maxDb = Math.max(...dbs);
  const piso = Math.max(maxDb - 30, -50);
  const voz = quadros.map((q, i) => q.conf > 0.75 && dbs[i] > piso && q.midi > 30 && q.midi < 100);

  // altura suavizada por mediana de 5 quadros (só quadros com voz)
  const alt = quadros.map((_, i) => {
    if (!voz[i]) return 0;
    const viz: number[] = [];
    for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < quadros.length && voz[k]) viz.push(quadros[k].midi);
    return mediana(viz);
  });
  // envelope de volume suavizado (dB)
  const env = dbs.map((_, i) => {
    let s = 0, c = 0;
    for (let k = i - 1; k <= i + 1; k++) if (k >= 0 && k < dbs.length) { s += dbs[k]; c++; }
    return s / c;
  });

  // 1) trechos contínuos com voz (tolerando 1 quadro de falha)
  const trechos: [number, number][] = [];
  let ini = -1, falhas = 0;
  for (let i = 0; i <= quadros.length; i++) {
    const v = i < quadros.length && voz[i];
    if (v) {
      if (ini < 0) ini = i;
      falhas = 0;
    } else if (ini >= 0) {
      falhas++;
      if (falhas > 1 || i === quadros.length) {
        trechos.push([ini, i - falhas]);
        ini = -1;
        falhas = 0;
      }
    }
  }

  const cortes: [number, number][] = [];
  for (const [a, b] of trechos) {
    const pontos = new Set<number>([a]);
    // 2) mudança de altura sustentada (3 quadros)
    let ref = alt[a];
    let refAcc: number[] = [alt[a]];
    for (let i = a + 1; i <= b; i++) {
      if (!alt[i]) continue;
      if (Math.abs(alt[i] - ref) > 0.8) {
        let ok = true;
        for (let k = i; k < Math.min(i + 3, b + 1); k++) if (alt[k] && Math.abs(alt[k] - ref) <= 0.8) ok = false;
        if (ok && i + 2 <= b) {
          pontos.add(i);
          refAcc = [alt[i]];
          ref = alt[i];
          continue;
        }
      }
      refAcc.push(alt[i]);
      if (refAcc.length > 25) refAcc.shift(); // ~250 ms: mais que um ciclo de vibrato
      ref = mediana(refAcc);
    }
    // 3) rearticulação: vale no volume ≥ 5 dB abaixo dos picos vizinhos (até 150 ms)
    const w = Math.round(0.15 / hop);
    for (let i = a + 3; i <= b - 3; i++) {
      if (!(env[i] <= env[i - 1] && env[i] <= env[i + 1])) continue;
      let pa = -Infinity, pd = -Infinity;
      for (let k = Math.max(a, i - w); k < i; k++) pa = Math.max(pa, env[k]);
      for (let k = i + 1; k <= Math.min(b, i + w); k++) pd = Math.max(pd, env[k]);
      if (pa - env[i] >= 5 && pd - env[i] >= 5) pontos.add(i);
    }
    const ord = [...pontos].sort((x, y) => x - y);
    // remove cortes muito próximos (< 50 ms)
    const filtrados: number[] = [];
    for (const p of ord) if (!filtrados.length || p - filtrados[filtrados.length - 1] >= Math.round(0.05 / hop)) filtrados.push(p);
    for (let k = 0; k < filtrados.length; k++) cortes.push([filtrados[k], k + 1 < filtrados.length ? filtrados[k + 1] - 1 : b]);
  }

  const notas: NotaSeg[] = [];
  for (const [a, b] of cortes) {
    const vals: number[] = [];
    let somaR = 0, n = 0;
    for (let i = a; i <= b; i++) {
      if (alt[i]) vals.push(alt[i]);
      somaR += quadros[i].rms;
      n++;
    }
    if (vals.length < 3) continue;
    // ignora 20% do começo (portamento/"scoop") e 10% do fim
    const meio = vals.slice(Math.floor(vals.length * 0.2), Math.max(Math.floor(vals.length * 0.2) + 1, Math.ceil(vals.length * 0.9)));
    const inicio = quadros[a].t - hop / 2;
    const fim = quadros[b].t + hop / 2;
    if (fim - inicio < 0.05) continue;
    notas.push({ pitch: mediana(meio), inicio: Math.max(0, inicio), fim, rms: somaR / n });
  }
  return notas;
}

/** Atalho: áudio → notas (monofônico). */
export function detectarNotasYin(audio: Float32Array, sampleRate: number): NotaSeg[] {
  return segmentar(quadrosYin(audio, sampleRate));
}
