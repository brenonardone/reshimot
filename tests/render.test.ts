import { describe, expect, it } from 'vitest';
import { renderizar, dobrarNaFaixa, limitarPolifonia, velocityDoRms } from '../src/midi/render';
import { gerarMidi } from '../src/midi/export';
import { Midi } from '@tonejs/midi';
import { perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import type { RawNote, RenderSettings } from '../src/midi/types';
import { bpmDeToques } from '../src/ui/Bpm';

const S: RenderSettings = { bpm: 120, key: 0, scale: 'maior', ...GROOVE_PADRAO, grade: 'off', forca: 0 };
const n = (pitch: number, start: number, dur: number, rms = 0.2): RawNote => ({ id: `${pitch}-${start}`, pitch, start, dur, rms });

describe('perfis', () => {
  it('piano mantém a oitava e arredonda a altura', () => {
    const out = renderizar([n(60.3, 0, 1), n(63.7, 1, 1)], perfil('piano'), S);
    expect(out.map((x) => x.pitch)).toEqual([60, 64]);
  });
  it('baixo desce 2 oitavas e respeita a faixa 28–55', () => {
    const out = renderizar([n(60, 0, 1), n(84, 1, 1), n(40, 2, 1)], perfil('baixo'), S);
    expect(out.map((x) => x.pitch)).toEqual([36, 48, 28]);
    for (const x of out) expect(x.pitch).toBeGreaterThanOrEqual(28);
  });
  it('descarta notas menores que o mínimo do perfil', () => {
    // 120 BPM: 1 batida = 500 ms; piano mínimo 60 ms ≈ 0.12 batida
    const out = renderizar([n(60, 0, 0.05), n(62, 1, 0.5)], perfil('piano'), S);
    expect(out).toHaveLength(1);
  });
  it('baixo é monofônico: sobreposição é cortada', () => {
    const out = renderizar([n(60, 0, 2), n(64, 1, 1)], perfil('baixo'), S);
    expect(out).toHaveLength(2);
    expect(out[0].start + out[0].dur).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('utilidades', () => {
  it('dobrarNaFaixa', () => {
    expect(dobrarNaFaixa(20, [28, 55])).toBe(32);
    expect(dobrarNaFaixa(70, [28, 55])).toBe(46);
  });
  it('limitarPolifonia mantém a mais forte quando começam juntas', () => {
    const out = limitarPolifonia(
      [
        { id: 'a', pitch: 60, start: 0, dur: 1, velocity: 50 },
        { id: 'b', pitch: 72, start: 0, dur: 1, velocity: 90 },
      ],
      1,
    );
    expect(out.map((x) => x.id)).toEqual(['b']);
  });
  it('velocity cai com o volume', () => {
    expect(velocityDoRms(0.5, 0.5)).toBe(110);
    expect(velocityDoRms(0.05, 0.5)).toBe(60);
  });
  it('tap tempo', () => {
    expect(bpmDeToques([0, 500, 1000, 1500])).toBe(120);
    expect(bpmDeToques([0, 600])).toBeNull();
  });
});

describe('exportar .mid', () => {
  it('gera trilhas com program, tempo e notas', () => {
    const bytes = gerarMidi(
      [
        { nome: 'Piano', perfil: perfil('piano'), notas: [{ id: '1', pitch: 60, start: 0, dur: 1, velocity: 100 }] },
        { nome: 'Baixo', perfil: perfil('baixo'), notas: [{ id: '2', pitch: 36, start: 2, dur: 0.5, velocity: 64 }] },
      ],
      90,
    );
    const m = new Midi(bytes);
    expect(Math.round(m.header.tempos[0].bpm)).toBe(90);
    expect(m.tracks).toHaveLength(2);
    expect(m.tracks[1].instrument.number).toBe(33);
    expect(m.tracks[1].notes[0].ticks).toBe(960);
    expect(m.tracks[0].notes[0].velocity).toBeCloseTo(100 / 127, 2);
  });
});
