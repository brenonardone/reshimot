import { describe, expect, it } from 'vitest';
import { aplicarSwing, quantizar, renderizar, swingNotas } from '../src/midi/render';
import { ajustarAEscala } from '../src/midi/theory';
import { proximoPreset, PRESETS_GROOVE } from '../src/midi/groove';
import { perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import type { MidiNote, RenderSettings } from '../src/midi/types';

const m = (start: number, dur = 0.25): MidiNote => ({ id: String(start), pitch: 60, start, dur, velocity: 100 });

describe('swing', () => {
  it('50% não muda nada', () => {
    expect(aplicarSwing(0.5, 50, 8)).toBe(0.5);
  });
  it('colcheia do contratempo vai para o percentual', () => {
    expect(aplicarSwing(0.5, 66, 8)).toBeCloseTo(0.66);
    expect(aplicarSwing(1.5, 62, 8)).toBeCloseTo(1.62);
    // tempos fortes ficam no lugar
    expect(aplicarSwing(2, 66, 8)).toBeCloseTo(2);
  });
  it('Groove 16 atrasa as semicolcheias pares', () => {
    expect(aplicarSwing(0.25, 54, 16)).toBeCloseTo(0.27);
    expect(aplicarSwing(0.5, 54, 16)).toBeCloseTo(0.5);
  });
  it('durações acompanham o warp', () => {
    const [a, b] = swingNotas([m(0, 0.5), m(0.5, 0.5)], 66, 8);
    expect(a.dur).toBeCloseTo(0.66);
    expect(b.start).toBeCloseTo(0.66);
    expect(b.dur).toBeCloseTo(0.34);
  });
  it('SHUFFLE cicla pelos presets', () => {
    let s = { swing: 50, grade: 8 as 8 | 16 };
    const nomes: string[] = [];
    for (let i = 0; i < PRESETS_GROOVE.length; i++) {
      const p = proximoPreset(s.swing, s.grade);
      nomes.push(p.nome);
      s = { swing: p.swing, grade: p.grade };
    }
    expect(nomes).toEqual(['Swing leve', 'Swing', 'Shuffle', 'Groove 16', 'Reto']);
  });
});

describe('quantização', () => {
  it('força 100% vai para a grade', () => {
    const [n] = quantizar([m(0.27, 0.2)], 0.25, 1);
    expect(n.start).toBeCloseTo(0.25);
    expect(n.dur).toBeCloseTo(0.25);
  });
  it('força 50% vai metade do caminho', () => {
    const [n] = quantizar([m(0.3, 0.45)], 0.25, 0.5);
    expect(n.start).toBeCloseTo(0.275);
  });
  it('tercina', () => {
    const [n] = quantizar([m(0.3)], 1 / 3, 1);
    expect(n.start).toBeCloseTo(1 / 3);
  });
});

describe('ajustar à escala', () => {
  it('Dó maior: Dó♯ desafinado puxa para o vizinho mais próximo', () => {
    expect(ajustarAEscala(61.2, 0, 'maior')).toBe(62);
    expect(ajustarAEscala(60.8, 0, 'maior')).toBe(60);
    expect(ajustarAEscala(63.4, 0, 'maior')).toBe(64);
  });
  it('Lá menor pentatônica', () => {
    expect(ajustarAEscala(70.6, 9, 'pentaMenor')).toBe(72); // Dó (1,4 st) está mais perto que Lá (1,6 st)
    expect(ajustarAEscala(70.2, 9, 'pentaMenor')).toBe(69);
  });
  it('no render, só quando ligado', () => {
    const S: RenderSettings = { bpm: 100, key: 0, scale: 'maior', ...GROOVE_PADRAO, grade: 'off' };
    const notas = [{ id: 'a', pitch: 61.3, start: 0, dur: 1, rms: 0.1 }];
    expect(renderizar(notas, perfil('piano'), S)[0].pitch).toBe(61);
    expect(renderizar(notas, perfil('piano'), { ...S, ajustarEscala: true })[0].pitch).toBe(62);
  });
});
