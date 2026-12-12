import { describe, expect, it } from 'vitest';
import { avaliar, FRASE } from '../src/audio/precisao';
import type { NotaSeg } from '../src/audio/yin';

const BAT = 60 / 90;
const esperadas = FRASE.map((g, i) => ({ pitch: 60 + g, inicio: 0.3 + i * BAT }));
/** O que "a pessoa" cantou: atraso, oitava, afinação e um tremor de tempo. */
const cantado = (atraso: number, oitavas: number, afinacao: number, notas = FRASE): NotaSeg[] =>
  notas.map((g, i) => {
    const inicio = 0.3 + i * BAT + atraso + Math.sin(i * 5.1) * 0.03;
    return { pitch: 60 + g + 12 * oitavas + afinacao + Math.sin(i * 3.7) * 0.1, inicio, fim: inicio + BAT * 0.85, rms: 0.1 };
  });

describe('Teste de precisão', () => {
  it('mede atraso de 180 ms, voz uma oitava abaixo e 35 cents acima; acerta as 8', () => {
    const r = avaliar(esperadas, cantado(0.18, -1, 0.35), BAT);
    expect(r.acertos).toBe(8);
    expect(r.oitavas).toBe(-1);
    expect(Math.abs(r.atrasoMs - 180)).toBeLessThanOrEqual(15);
    expect(Math.abs(r.afinacaoCents - 35)).toBeLessThanOrEqual(8);
  });

  it('nota errada é apontada, e nota a mais conta como extra', () => {
    const notas = cantado(0.1, 0, 0);
    notas[3] = { ...notas[3], pitch: notas[3].pitch + 2 }; // Fá → Sol
    notas.push({ pitch: 80, inicio: 3.0, fim: 3.1, rms: 0.05 });
    const r = avaliar(esperadas, notas, BAT);
    expect(r.acertos).toBe(7);
    expect(r.notas[3]).toMatchObject({ esperada: 65, entendida: 67, ok: false });
    expect(r.extras).toBe(1);
  });

  it('sem nada cantado: zero, sem quebrar', () => {
    expect(avaliar(esperadas, [], BAT)).toMatchObject({ acertos: 0, total: 8 });
  });
});
