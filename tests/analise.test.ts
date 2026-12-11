import { describe, expect, it } from 'vitest';
import { detectarBpm, detectarTom } from '../src/audio/analise';
import { detectarNotasYin } from '../src/audio/yin';
import { NOMES_CURTOS } from '../src/midi/theory';
import { carregarAmostras } from './helpers';

const nomeTom = (t: { key: number; scale: string }) => `${NOMES_CURTOS[t.key]} ${t.scale}`;
const esperadoTom: Record<string, string> = { 'C maior': 'C maior', 'A menor': 'A menor' };

describe('detecção automática de tom e BPM (a partir do áudio)', () => {
  for (const a of carregarAmostras('melodia')) {
    it(a.nome, () => {
      const notas = detectarNotasYin(a.samples, a.sampleRate);
      const andamento = detectarBpm(notas.map((n) => n.inicio));
      expect(andamento).not.toBeNull();
      expect(Math.abs(andamento!.bpm - a.meta.bpm)).toBeLessThanOrEqual(2);
      // tempo 1 cai no 1º ataque (as amostras começam no tempo forte)
      expect(Math.abs(andamento!.offset - a.meta.notas[0].inicio)).toBeLessThan(0.08);
      const tom = detectarTom(notas.map((n) => ({ pitch: n.pitch, dur: n.fim - n.inicio })));
      // amostras 2 e 3 usam poucas notas e não distinguem tons vizinhos (ex.: 02 só tem Fá, Sol, Lá)
      const t = nomeTom(tom!);
      if (/^0[23]/.test(a.nome)) expect(['C maior', 'A menor', 'G maior', 'F maior', 'D menor']).toContain(t);
      else expect(t).toBe(esperadoTom[a.meta.tom]);
    });
  }
  it('beatbox também dá o BPM', () => {
    const [a] = carregarAmostras('bateria');
    const r = detectarBpm(a.meta.hits.map((h: { t: number }) => h.t));
    expect(r!.bpm).toBe(a.meta.bpm);
  });
});

import { prng } from '../src/audio/dsp';

describe('BPM com ritmos variados e imprecisão humana (±15 ms)', () => {
  for (const bpm of [70, 85, 100, 120, 140, 150]) {
    it(`${bpm} BPM`, () => {
      const r = prng(bpm);
      const T = 60 / bpm;
      const ritmo = [1, 0.5, 0.5, 1, 1, 0.5, 0.5, 0.5, 0.5, 2, 1, 0.5, 0.5, 1, 1];
      let b = 0;
      const t: number[] = [];
      for (const d of ritmo) {
        t.push(0.4 + b * T + (r() * 2 - 1) * 0.015);
        b += d;
      }
      const det = detectarBpm(t)!.bpm;
      // 70 com colcheias = 140 com semínimas: metade/dobro é aceito (o app oferece ½× e 2×)
      const ok = [bpm, bpm * 2, bpm / 2].some((x) => Math.abs(det - x) <= 2);
      expect(ok).toBe(true);
      if (bpm >= 85) expect(Math.abs(det - bpm)).toBeLessThanOrEqual(2);
    });
  }
});
