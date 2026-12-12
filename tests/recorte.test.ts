import { describe, expect, it } from 'vitest';
import { ficarComCompassos } from '../src/midi/recorte';
import { novoProjeto, type Camada } from '../src/store/model';
import type { RawNote } from '../src/midi/types';

const n = (start: number, pitch: number, dur = 1): RawNote => ({ id: `n${start}`, pitch, start, dur, rms: 0.1 });

describe('ficar só com os compassos bons', () => {
  const p = novoProjeto();
  p.compasso = 4;
  p.compassos = 5;
  const voz: Camada = {
    id: 'c', nome: 'Voz', instrumento: 'piano', hits: [], volume: 0, mudo: false, solo: false, travada: false, bpmGravacao: 100, voz: true,
    // uma nota por compasso: 60, 62, 64, 65, 67 (a do compasso 2 vaza 2 tempos para o 3)
    notas: [n(0, 60), n(4, 62, 6), n(8, 64), n(12, 65), n(16, 67)],
  };
  const baixo: Camada = { ...voz, id: 'b', notas: [n(4, 40), n(16, 43)] };
  p.camadas = [voz, baixo];

  it('compassos 2 e 5 viram 1 e 2, em todas as camadas', () => {
    const r = ficarComCompassos(p, [4, 1]); // ordem de toque não importa
    expect(r.compassos).toBe(2);
    const [v, b] = r.camadas!;
    expect(v.notas.map((x) => [x.pitch, x.start])).toEqual([[62, 0], [67, 4]]);
    expect(b.notas.map((x) => [x.pitch, x.start])).toEqual([[40, 0], [43, 4]]);
    // a nota que vazava para o compasso apagado termina no fim do compasso
    expect(v.notas[0].dur).toBe(4);
    // o áudio original não acompanha o recorte
    expect(v.voz).toBe(false);
  });

  it('compassos vizinhos mantêm a nota ligada', () => {
    const r = ficarComCompassos(p, [1, 2]);
    expect(r.camadas![0].notas[0].dur).toBe(6);
  });
});
