import { describe, expect, it } from 'vitest';
import { renderizar } from '../src/midi/render';
import { PERFIS, perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import type { RawNote, RenderSettings } from '../src/midi/types';

const S: RenderSettings = { bpm: 120, key: 0, scale: 'maior', ...GROOVE_PADRAO, grade: 'off' };
const n = (pitch: number, start: number, dur: number): RawNote => ({ id: `${pitch}-${start}`, pitch, start, dur, rms: 0.2 });

describe('perfis JSON', () => {
  it('todos têm os campos obrigatórios', () => {
    for (const p of PERFIS) {
      expect(p.program).toBeGreaterThanOrEqual(0);
      expect(p.faixa[0]).toBeLessThan(p.faixa[1]);
      expect(p.polifonia).toBeGreaterThanOrEqual(1);
      expect(typeof p.legato).toBe('boolean');
      expect(p.notaMinimaMs).toBeGreaterThanOrEqual(0);
    }
  });
  it('Pad: legato e junta notas próximas de mesma altura', () => {
    const out = renderizar([n(60, 0, 0.9), n(60, 1, 0.9), n(64, 2.5, 0.5)], perfil('pad'), S);
    expect(out).toHaveLength(2);
    expect(out[0].start + out[0].dur).toBeCloseTo(2.5); // legato até a próxima
  });
  it('Guitarra: faixa 40–88', () => {
    const out = renderizar([n(30, 0, 1), n(100, 1, 1)], perfil('guitarra'), S);
    out.forEach((x) => {
      expect(x.pitch).toBeGreaterThanOrEqual(40);
      expect(x.pitch).toBeLessThanOrEqual(88);
    });
  });
  it('Guitarra aceita acorde; Sopros é 1 nota', () => {
    const acorde = [n(60, 0, 1), n(64, 0, 1), n(67, 0, 1)];
    expect(renderizar(acorde, perfil('guitarra'), S)).toHaveLength(3);
    expect(renderizar(acorde, perfil('sopros'), S)).toHaveLength(1);
  });
  it('Sopros: ajusta à faixa e liga as notas (legato)', () => {
    const out = renderizar([n(40, 0, 0.5), n(43, 1, 0.5)], perfil('sopros'), S);
    expect(out[0].pitch).toBeGreaterThanOrEqual(49);
    expect(out[0].start + out[0].dur).toBeCloseTo(1);
  });
});
