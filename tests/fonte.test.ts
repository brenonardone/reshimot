import { describe, expect, it } from 'vitest';
import { agruparAcordes } from '../src/audio/detect';
import { notasDaCamada } from '../src/midi/projeto';
import { novoProjeto, type Camada } from '../src/store/model';

describe('Fonte: instrumento tocado', () => {
  it('acorde batido: cordas com poucos ms de diferença começam juntas; repetidas somem', () => {
    const r = agruparAcordes([
      { pitch: 48, inicio: 0.2, fim: 1.5, rms: 0.1 },
      { pitch: 52.1, inicio: 0.215, fim: 1.5, rms: 0.1 },
      { pitch: 55, inicio: 0.23, fim: 1.4, rms: 0.1 },
      { pitch: 48.2, inicio: 0.25, fim: 1.6, rms: 0.2 },
      { pitch: 60, inicio: 0.9, fim: 1.2, rms: 0.1 },
    ]);
    expect(r.map((n) => [Math.round(n.pitch), n.inicio])).toEqual([[48, 0.2], [52, 0.2], [55, 0.2], [60, 0.9]]);
    expect(r[0].fim).toBe(1.6);
  });

  const camada = (fonte?: 'voz' | 'instrumento'): Camada => ({
    id: 'c', nome: 'Baixo 1', instrumento: 'baixo', hits: [], volume: 0, mudo: false, solo: false, travada: false, bpmGravacao: 120, voz: false, fonte,
    notas: [{ id: 'a', pitch: 52, start: 0, dur: 2, rms: 0.2, expr: { vibCents: 60, vibHz: 5.5 } }],
  });

  it('voz: baixo desce 2 oitavas; tocado: fica na altura tocada (dentro da faixa)', () => {
    const p = novoProjeto();
    expect(notasDaCamada(camada('voz'), p)[0].pitch).toBe(28);
    expect(notasDaCamada(camada('instrumento'), p)[0].pitch).toBe(52);
  });

  it('tocado: sem técnicas automáticas da voz', () => {
    const p = novoProjeto({ groove: { ...novoProjeto().groove, realismo: 2 } });
    const c = { ...camada('voz'), instrumento: 'violino' };
    expect(notasDaCamada(c, p)[0].art).toContain('vibrato');
    expect(notasDaCamada({ ...c, fonte: 'instrumento' }, p)[0].art).toBeUndefined();
  });
});

import { limparHarmonicos } from '../src/audio/detect';
describe('Harmônicos da corda', () => {
  it('nota curta no harmônico de uma longa sai; nota tocada de verdade fica', () => {
    const r = limparHarmonicos([
      { pitch: 52, inicio: 1, fim: 4, rms: 0.07 }, // Mi3 longo
      { pitch: 80, inicio: 1, fim: 1.35, rms: 0.11 }, // Sol#5 = 5º harmônico do Mi3
      { pitch: 40, inicio: 1, fim: 1.2, rms: 0.02 }, // oitava abaixo, curta
      { pitch: 55, inicio: 1, fim: 3.5, rms: 0.07 }, // Sol3 tocado
      { pitch: 64, inicio: 2, fim: 3.6, rms: 0.07 }, // Mi4 tocado depois (longo)
    ]);
    expect(r.map((n) => n.pitch)).toEqual([52, 55, 64]);
  });
});

describe('Harmônicos: corda grave que soa menos que a oitava de cima continua', () => {
  it('Dó3 (2,3 s) com Dó4 (7 s) soando junto não é removido', () => {
    const r = limparHarmonicos([
      { pitch: 48, inicio: 1, fim: 3.3, rms: 0.07 },
      { pitch: 60, inicio: 1, fim: 8.1, rms: 0.07 },
      { pitch: 41, inicio: 5.7, fim: 8.1, rms: 0.07 },
      { pitch: 29, inicio: 6, fim: 6.2, rms: 0.08 }, // oitava abaixo do Fá2, curtinha: some
    ]);
    expect(r.map((n) => n.pitch)).toEqual([48, 60, 41]);
  });
});
