/**
 * Síntese de "voz cantada" para gerar as amostras de teste:
 * fonte harmônica com vibrato, pequenos erros de afinação, "scoop" no ataque,
 * formantes aproximados, ruído de fundo e queda de volume entre sílabas ("la").
 */
import { midiParaHz } from '../src/midi/theory';
import { prng } from '../src/audio/dsp';

export interface NotaEsperada {
  pitch: number;
  inicio: number;
  fim: number;
}

export interface Opcoes {
  sampleRate?: number;
  ruido?: number;
  /** Desafinação máxima em cents (aleatória por nota). */
  desafinacao?: number;
  seed?: number;
}

export function cantar(notas: NotaEsperada[], dur: number, o: Opcoes = {}): Float32Array {
  const sr = o.sampleRate ?? 44100;
  const rnd = prng(o.seed ?? 1);
  const out = new Float32Array(Math.ceil(dur * sr));
  let fase = 0;
  for (const n of notas) {
    const cents = ((rnd() * 2 - 1) * (o.desafinacao ?? 15)) / 100;
    const f0 = midiParaHz(n.pitch + cents);
    const a = Math.floor(n.inicio * sr);
    const b = Math.min(out.length, Math.floor(n.fim * sr));
    const amp = 0.25 + rnd() * 0.25;
    const vibF = 5 + rnd();
    for (let i = a; i < b; i++) {
      const t = (i - a) / sr;
      const rest = (b - i) / sr;
      // scoop: começa 40 cents abaixo e chega em 40 ms
      const scoop = t < 0.04 ? -0.4 * (1 - t / 0.04) : 0;
      const vib = t > 0.15 ? 0.2 * Math.sin(2 * Math.PI * vibF * t) : 0;
      const f = f0 * Math.pow(2, (scoop + vib) / 12);
      fase += (2 * Math.PI * f) / sr;
      // envelope: "l" (consoante suave) nos primeiros 30 ms, decaimento no fim
      const env = Math.min(1, 0.15 + t / 0.03) * Math.min(1, rest / 0.04);
      let s = 0;
      // harmônicos com formantes aproximados de "a" (~700 Hz, ~1200 Hz)
      for (let h = 1; h <= 12; h++) {
        const fh = f * h;
        if (fh > sr / 2.2) break;
        const form = 1 / h + 0.6 * Math.exp(-(((fh - 700) / 250) ** 2)) + 0.4 * Math.exp(-(((fh - 1200) / 300) ** 2));
        s += form * Math.sin(h * fase);
      }
      out[i] += amp * env * s * 0.35;
    }
  }
  const ruido = o.ruido ?? 0.003;
  for (let i = 0; i < out.length; i++) out[i] += (rnd() * 2 - 1) * ruido;
  return out;
}

/** Sons de beatbox simples: bumbo (grave), caixa (médio), chimbal (agudo). */
export function beatbox(hits: { kind: 'kick' | 'snare' | 'hat' | 'crash'; t: number }[], dur: number, sr = 44100, seed = 3): Float32Array {
  const rnd = prng(seed);
  const out = new Float32Array(Math.ceil(dur * sr));
  let hp = 0, prev = 0, bp1 = 0, bp2 = 0;
  for (const h of hits) {
    const a = Math.floor(h.t * sr);
    const len = Math.floor((h.kind === 'kick' ? 0.18 : h.kind === 'snare' ? 0.15 : h.kind === 'crash' ? 0.9 : 0.07) * sr);
    let fase = 0;
    for (let i = 0; i < len && a + i < out.length; i++) {
      const t = i / sr;
      let s = 0;
      const n = rnd() * 2 - 1;
      if (h.kind === 'kick') {
        const f = 55 + 90 * Math.exp(-t * 30);
        fase += (2 * Math.PI * f) / sr;
        s = Math.sin(fase) * Math.exp(-t * 18) * 0.9;
      } else if (h.kind === 'snare') {
        // ruído passa-faixa ~1–3 kHz + corpo em 220 Hz
        bp1 += 0.35 * (n - bp1);
        bp2 += 0.35 * (bp1 - bp2);
        s = (bp1 - bp2) * 2.2 * Math.exp(-t * 22) + 0.25 * Math.sin(2 * Math.PI * 220 * t) * Math.exp(-t * 30);
      } else if (h.kind === 'crash') {
        // "tsssshhh" longo: ruído passa-alta com decaimento lento
        hp = 0.92 * (hp + n - prev);
        prev = n;
        s = hp * 0.5 * Math.exp(-t * 4.5);
      } else {
        // ruído passa-alta
        hp = 0.92 * (hp + n - prev);
        prev = n;
        s = hp * 0.6 * Math.exp(-t * 60);
      }
      out[a + i] += s;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] += (rnd() * 2 - 1) * 0.002;
  return out;
}
