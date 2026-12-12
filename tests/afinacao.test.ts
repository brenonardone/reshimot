import { describe, expect, it } from 'vitest';
import { corrigirAfinacao, desvioAfinacao } from '../src/midi/theory';
import { renderizar } from '../src/midi/render';
import { perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import type { RawNote, RenderSettings } from '../src/midi/types';

const S: RenderSettings = { bpm: 120, key: 0, scale: 'maior', ...GROOVE_PADRAO, grade: 'off', forca: 0, ajustarEscala: false };
const melodia = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 72];
const cantar = (desvio: (i: number) => number, ruido = 0.12): RawNote[] =>
  melodia.map((p, i) => ({ id: `n${i}`, pitch: p + desvio(i) + Math.sin(i * 7.3) * ruido, start: i * 0.5, dur: 0.45, rms: 0.2 }));

describe('Afinação de quem canta', () => {
  it('mede o desvio geral mesmo com notas diferentes', () => {
    expect(desvioAfinacao(cantar(() => 0.42, 0).map((n) => ({ pitch: n.pitch, dur: n.dur }))).desvio).toBeCloseTo(0.42, 5);
    expect(desvioAfinacao(cantar(() => -0.3, 0).map((n) => ({ pitch: n.pitch, dur: n.dur }))).desvio).toBeCloseTo(-0.3, 5);
  });

  it('cantando tudo 45 cents acima: sem correção metade erra, com correção acerta tudo', () => {
    const notas = cantar(() => 0.45);
    const semCorrecao = notas.map((n) => Math.round(n.pitch));
    expect(semCorrecao.filter((p, i) => p !== melodia[i]).length).toBeGreaterThan(3);
    expect(renderizar(notas, perfil('piano'), S).map((n) => n.pitch)).toEqual(melodia);
  });

  it('voz que vai subindo aos poucos (0 → +55 cents na frase) também acerta', () => {
    const notas = cantar((i) => (0.55 * i) / (melodia.length - 1));
    expect(corrigirAfinacao(notas).map(Math.round)).toEqual(melodia);
  });

  it('poucas notas ou desvios espalhados: não mexe', () => {
    expect(corrigirAfinacao([{ pitch: 60.3, dur: 1, start: 0 }, { pitch: 63.7, dur: 1, start: 1 }])).toEqual([60.3, 63.7]);
    const espalhadas = [60.3, 62.7, 64.1, 65.9, 67.4].map((pitch, i) => ({ pitch, dur: 0.5, start: i }));
    expect(corrigirAfinacao(espalhadas).map(Math.round)).toEqual([60, 63, 64, 66, 67]);
  });

  it('nota feita à mão no piano roll não é mexida', () => {
    const notas = [...cantar(() => 0.45), { id: 'm', pitch: 70, start: 6, dur: 0.5, rms: 0.2, manual: true }];
    expect(renderizar(notas, perfil('piano'), S).at(-1)!.pitch).toBe(70);
  });
});
