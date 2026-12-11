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
