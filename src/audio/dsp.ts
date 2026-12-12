/** Utilidades de DSP puras (sem Web Audio) — rodam no navegador e nos testes. */

export function rms(x: Float32Array, from = 0, to = x.length): number {
  let s = 0;
  const a = Math.max(0, from);
  const b = Math.min(x.length, to);
  if (b <= a) return 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / (b - a));
}

/** Reamostragem linear com passa-baixa simples (média móvel) ao reduzir a taxa. */
export function reamostrar(x: Float32Array, de: number, para: number): Float32Array {
  if (de === para) return x;
  let src = x;
  const k = para < de ? Math.max(1, Math.round(de / para)) : 1;
  if (k > 1) {
    const pre = new Float64Array(x.length + 1);
    for (let i = 0; i < x.length; i++) pre[i + 1] = pre[i] + x[i];
    src = new Float32Array(x.length);
    const h = Math.floor(k / 2);
    for (let i = 0; i < x.length; i++) {
      const a = Math.max(0, i - h);
      const b = Math.min(x.length, i - h + k);
      src[i] = (pre[b] - pre[a]) / (b - a);
    }
  }
  const n = Math.floor((x.length * para) / de);
  const out = new Float32Array(n);
  const r = de / para;
  for (let i = 0; i < n; i++) {
    const p = i * r;
    const i0 = Math.floor(p);
    const f = p - i0;
    const a = src[i0] ?? 0;
    const b = src[i0 + 1] ?? a;
    out[i] = a + (b - a) * f;
  }
  return out;
}

export function mediana(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** FFT radix-2 in-place (re, im de tamanho potência de 2). */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let contador = 0;
export const novoId = (pref = 'n') => `${pref}${Date.now().toString(36)}${(contador++).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/** Frequências do clique do metrônomo: tons puros, acima da voz, fáceis de filtrar. */
export const FREQ_CLIQUE = { forte: 3520, fraco: 2637 } as const;

function notch(x: Float32Array, sr: number, f: number, q: number): void {
  if (f >= sr / 2 - 100) return;
  const w = (2 * Math.PI * f) / sr;
  const al = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  const a0 = 1 + al;
  const b0 = 1 / a0, b1 = (-2 * c) / a0, b2 = 1 / a0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
  // ida e volta: sem atraso de fase
  for (const dir of [1, -1]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let k = 0; k < x.length; k++) {
      const i = dir > 0 ? k : x.length - 1 - k;
      const v = x[i];
      const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y;
      x[i] = y;
    }
  }
}

/**
 * Tira da gravação o clique do metrônomo que vazou do alto-falante para o microfone.
 * `tempos` = quando cada clique chega na gravação (s, desde o início do trecho). Só mexe numa
 * janela curta em volta de cada clique, filtrando as frequências do clique (e a 2ª harmônica);
 * fora dali o áudio fica intacto.
 */
export function removerCliques(audio: Float32Array, sr: number, tempos: number[]): Float32Array {
  if (!tempos.length) return audio;
  const out = audio.slice();
  const ANTES = 0.06, DEPOIS = 0.2, BORDA = 0.01, MARGEM = 0.15;
  for (const t of tempos) {
    const a = Math.max(0, Math.floor((t - ANTES - MARGEM) * sr));
    const b = Math.min(audio.length, Math.ceil((t + DEPOIS + MARGEM) * sr));
    if (b - a < 16) continue;
    const seg = audio.slice(a, b);
    for (const f of [FREQ_CLIQUE.forte, FREQ_CLIQUE.fraco]) {
      notch(seg, sr, f, 8);
      notch(seg, sr, 2 * f, 8);
    }
    const i0 = Math.floor((t - ANTES) * sr) - a;
    const i1 = Math.ceil((t + DEPOIS) * sr) - a;
    const bd = Math.max(1, Math.round(BORDA * sr));
    for (let i = Math.max(0, i0 - bd); i < Math.min(seg.length, i1 + bd); i++) {
      // mistura suave nas bordas da janela
      const m = i < i0 ? (i - (i0 - bd)) / bd : i > i1 ? 1 - (i - i1) / bd : 1;
      out[a + i] = m * seg[i] + (1 - m) * out[a + i];
    }
  }
  return out;
}
