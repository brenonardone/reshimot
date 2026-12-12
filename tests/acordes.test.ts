import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import { detectarAcordes, grafia, nomearAcorde, temAcordes } from '../src/midi/acordes';
import { acordesDoProjeto, midiDoProjeto } from '../src/midi/projeto';
import { novoProjeto, type Camada } from '../src/store/model';
import type { MidiNote } from '../src/midi/types';

/** Nome do acorde formado por estas alturas MIDI (todas com o mesmo peso; baixo = a mais grave). */
const nome = (alturas: number[], nomes?: string[]) => {
  const pesos = new Map<number, number>();
  for (const a of alturas) pesos.set(a % 12, 1);
  return nomearAcorde(pesos, Math.min(...alturas) % 12, nomes)?.nome;
};

describe('Nome do acorde', () => {
  it.each([
    [[48, 52, 55], 'C'],
    [[57, 60, 64], 'Am'],
    [[55, 59, 62, 65], 'G7'],
    [[48, 52, 55, 59], 'C7M'],
    [[50, 53, 57, 60], 'Dm7'],
    [[59, 62, 65, 69], 'Bm7(♭5)'],
    [[52, 55, 60], 'C/E'],
    [[40, 47, 52], 'E5'],
    [[50, 55, 57], 'Dsus4'],
    [[45, 52, 60, 64, 67], 'Am7'], // A E C E G
    [[43, 50, 59], 'G'], // sem a quinta? tem: G D B → G
    [[48, 52], 'C'], // só fundamental e terça
    [[48, 51], 'Cm'],
    [[48, 52, 56], 'C+'],
    [[47, 50, 53], 'B°'],
    [[48, 52, 55, 57], 'C6'],
    [[45, 48, 52, 55], 'Am7'], // mesmas notas de C6, mas o baixo é Lá
  ])('%j → %s', (alturas, esperado) => {
    expect(nome(alturas)).toBe(esperado);
  });

  it('grafia conforme o tom: Fá maior usa Bb; Mi maior usa G#', () => {
    expect(nome([46, 50, 53], grafia(5, 'maior'))).toBe('Bb');
    expect(nome([44, 48, 51], grafia(4, 'maior'))).toBe('G#');
    expect(nome([46, 50, 53], grafia(2, 'menor'))).toBe('Bb'); // Ré menor (relativa de Fá)
  });

  it('uma nota só não é acorde', () => {
    expect(nome([60])).toBeUndefined();
  });
});

const N = (pitch: number, start: number, dur: number, velocity = 90): MidiNote => ({ id: `${pitch}@${start}`, pitch, start, dur, velocity });
const bloco = (alturas: number[], start: number, dur: number) => alturas.map((p) => N(p, start, dur));

describe('Acordes no tempo', () => {
  it('progressão batida C – Am – F – G (1 compasso cada)', () => {
    const notas = [...bloco([48, 52, 55, 60], 0, 4), ...bloco([45, 52, 57, 60], 4, 4), ...bloco([41, 53, 57, 60], 8, 4), ...bloco([43, 50, 55, 59], 12, 4)];
    expect(detectarAcordes(notas, 16).map((a) => [a.nome, a.inicio, a.fim])).toEqual([
      ['C', 0, 4],
      ['Am', 4, 8],
      ['F', 8, 12],
      ['G', 12, 16],
    ]);
  });

  it('arpejo (notas uma a uma, sem soar juntas) ainda vira acorde', () => {
    const arp = [48, 52, 55, 60, 45, 52, 57, 60].map((p, i) => N(p, i * 0.5, 0.45));
    expect(detectarAcordes(arp, 4).map((a) => a.nome)).toEqual(['C', 'Am']);
  });

  it('nota de passagem rápida não troca o acorde', () => {
    const notas = [...bloco([48, 52, 55], 0, 4), N(62, 1.5, 0.5, 40)];
    expect(detectarAcordes(notas, 4).map((a) => a.nome)).toEqual(['C']);
  });

  it('camada harmônica × melodia', () => {
    expect(temAcordes([...bloco([48, 52, 55], 0, 2), ...bloco([45, 48, 52], 2, 2)])).toBe(true);
    expect(temAcordes([N(60, 0, 1), N(62, 1, 1), N(64, 2, 1)])).toBe(false);
  });
});

describe('Projeto', () => {
  const camada = (id: string, instrumento: string, notas: { pitch: number; start: number; dur: number }[]): Camada => ({
    id, nome: id, instrumento, hits: [], volume: 0, mudo: false, solo: false, travada: false, bpmGravacao: 120, voz: false, fonte: 'instrumento',
    notas: notas.map((n, i) => ({ id: `${id}${i}`, rms: 0.2, ...n })),
  });

  it('violão + baixo: o baixo vira inversão; a melodia cantada não atrapalha; cifras vão para o .mid', () => {
    const p = novoProjeto({
      compassos: 2,
      groove: { ...novoProjeto().groove, forca: 0 },
      camadas: [
        camada('violão', 'violao', [55, 60, 64, 67].map((pitch) => ({ pitch, start: 0, dur: 8 }))),
        camada('baixo', 'baixo', [{ pitch: 40, start: 0, dur: 4 }, { pitch: 36, start: 4, dur: 4 }]),
        { ...camada('voz', 'sopros', [{ pitch: 74, start: 0, dur: 1 }, { pitch: 71, start: 1, dur: 1 }]), fonte: 'voz' },
      ],
    });
    expect(acordesDoProjeto(p).map((a) => a.nome)).toEqual(['C/E', 'C']);
    const marcadores = new Midi(midiDoProjeto(p)).header.meta.filter((m) => m.type === 'marker');
    expect(marcadores.map((m) => [m.text, m.ticks])).toEqual([
      ['C/E', 0],
      ['C', 4 * 480],
    ]);
  });
});
