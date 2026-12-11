import { describe, expect, it } from 'vitest';
import { medirLatencia } from '../src/audio/latencia';
import { prng } from '../src/audio/dsp';

describe('calibração de latência', () => {
  it('acha o atraso dos cliques captados', () => {
    const sr = 48000;
    const rnd = prng(5);
    const audio = new Float32Array(sr * 5);
    for (let i = 0; i < audio.length; i++) audio[i] = (rnd() * 2 - 1) * 0.002;
    const cliques = Array.from({ length: 8 }, (_, i) => 0.3 + i * 0.5);
    const latReal = 0.137;
    for (const t of cliques) {
      const a = Math.floor((t + latReal + (rnd() - 0.5) * 0.002) * sr);
      for (let k = 0; k < 400; k++) audio[a + k] += Math.sin(k * 0.3) * 0.5 * Math.exp(-k / 120);
    }
    const r = medirLatencia(audio, sr, cliques);
    expect(r).not.toBeNull();
    expect(Math.abs(r!.ms - 137)).toBeLessThanOrEqual(3);
  });
  it('sem cliques audíveis devolve null', () => {
    const audio = new Float32Array(48000 * 5);
    expect(medirLatencia(audio, 48000, [0.3, 0.8, 1.3, 1.8])).toBeNull();
  });
});
