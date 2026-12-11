import { describe, expect, it } from 'vitest';
import { aplicarExpressao, humanizar, renderizar } from '../src/midi/render';
import { perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import type { MidiNote, RenderSettings } from '../src/midi/types';

const v = (id: string, velocity: number, start = 0): MidiNote => ({ id, pitch: 60, start, dur: 1, velocity });

describe('dinâmica', () => {
  it('velocity segue o volume (RMS) da voz', () => {
    const S: RenderSettings = { bpm: 100, key: 0, scale: 'maior', ...GROOVE_PADRAO, grade: 'off' };
    const out = renderizar(
      [
        { id: 'forte', pitch: 60, start: 0, dur: 1, rms: 0.4 },
        { id: 'fraca', pitch: 62, start: 1, dur: 1, rms: 0.04 },
      ],
      perfil('piano'),
      S,
    );
    expect(out[0].velocity).toBeGreaterThan(out[1].velocity + 20);
  });
  it('expressão 0% iguala, 100% amplia', () => {
    const notas = [v('a', 40), v('b', 80), v('c', 120)];
    expect(new Set(aplicarExpressao(notas, 0).map((n) => n.velocity)).size).toBe(1);
    const amp = aplicarExpressao(notas, 100);
    expect(amp[0].velocity).toBe(1);
    expect(amp[2].velocity).toBe(127);
    expect(aplicarExpressao(notas, 50)).toEqual(notas);
  });
  it('humanizar respeita os limites e é determinístico', () => {
    const notas = Array.from({ length: 50 }, (_, i) => v(`n${i}`, 80, i));
    const a = humanizar(notas, 10, 8, 7, 120);
    const b = humanizar(notas, 10, 8, 7, 120);
    expect(a).toEqual(b);
    const lim = (10 / 1000) * 2; // 10 ms em batidas a 120 BPM
    a.forEach((n, i) => {
      expect(Math.abs(n.start - notas[i].start)).toBeLessThanOrEqual(lim + 1e-9);
      expect(Math.abs(n.velocity - 80)).toBeLessThanOrEqual(8);
    });
    expect(a.some((n, i) => n.start !== notas[i].start)).toBe(true);
    expect(humanizar(notas, 10, 8, 8, 120)).not.toEqual(a);
  });
});
