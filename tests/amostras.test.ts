import { describe, expect, it } from 'vitest';
import { carregarAmostras, compararNotas } from './helpers';
import { detectarNotasYin } from '../src/audio/yin';

describe('amostras: notas esperadas × detectadas (YIN, ±50 cents, ±80 ms)', () => {
  for (const a of carregarAmostras('melodia')) {
    it(a.nome, () => {
      const det = detectarNotasYin(a.samples, a.sampleRate);
      const r = compararNotas(a.meta.notas, det);
      if (r.erros.length) console.log(a.nome, r.erros);
      // todas as notas esperadas encontradas e nenhuma nota fantasma
      expect(r.acertos).toBe(r.esperadas);
      expect(r.detectadas).toBe(r.esperadas);
    });
  }
});
