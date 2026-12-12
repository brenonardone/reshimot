import { describe, expect, it } from 'vitest';
import { apagarTomada, escolherCompasso, juntarTomada, tomadaDoCompasso, tomadasDe, audiosDaCamada } from '../src/midi/tomadas';
import type { Camada, Tomada } from '../src/store/model';
import type { RawNote } from '../src/midi/types';

const n = (id: string, start: number, pitch = 60): RawNote => ({ id, pitch, start, dur: 1, rms: 0.1 });
const tomada = (id: string, notas: RawNote[]): Tomada => ({ id, notas, hits: [], audioId: `a-${id}`, quando: 0 });
const camada = (antiga: Camada | undefined, t: Tomada): Camada => {
  const j = juntarTomada(antiga, t);
  return { id: 'c', nome: 'x', instrumento: 'piano', notas: t.notas, hits: [], volume: 0, mudo: false, solo: false, travada: false, audioId: t.audioId, bpmGravacao: 100, voz: false, tomadas: j.tomadas, escolha: j.escolha };
};

describe('tomadas por compasso', () => {
  // tomada 1: boa nos compassos 1 e 2; tomada 2: boa nos 3 e 4 (4 tempos por compasso)
  const t1 = tomada('t1', [n('a', 0, 60), n('b', 4, 62), n('c', 8, 63), n('d', 12, 63)]);
  const t2 = tomada('t2', [n('e', 0, 59), n('f', 4, 61), n('g', 8, 64), n('h', 12, 65)]);
  const c1 = camada(undefined, t1);
  const c2 = camada(c1, t2);

  it('regravar guarda a tomada anterior e a nova vale para tudo', () => {
    expect(tomadasDe(c2).map((t) => t.id)).toEqual(['t1', 't2']);
    expect(tomadaDoCompasso(c2, 0)).toBe('t2');
    expect(c2.notas.map((x) => x.pitch)).toEqual([59, 61, 64, 65]);
  });

  it('escolhe os compassos bons de cada tomada', () => {
    let c = c2;
    c = { ...c, ...escolherCompasso(c, 0, 't1', 4) };
    c = { ...c, ...escolherCompasso(c, 1, 't1', 4) };
    expect(c.notas.map((x) => x.pitch)).toEqual([60, 62, 64, 65]);
    expect(tomadaDoCompasso(c, 0)).toBe('t1');
    expect(tomadaDoCompasso(c, 3)).toBe('t2');
    // esvaziar um compasso
    c = { ...c, ...escolherCompasso(c, 2, null, 4) };
    expect(c.notas.map((x) => x.pitch)).toEqual([60, 62, 65]);
    // voltar a escolher não duplica
    c = { ...c, ...escolherCompasso(c, 0, 't1', 4) };
    expect(c.notas.length).toBe(3);
  });

  it('edição num compasso é mantida ao trocar outro compasso', () => {
    let c: Camada = { ...c2, notas: c2.notas.map((x) => (x.id === 'h' ? { ...x, pitch: 70 } : x)) };
    c = { ...c, ...escolherCompasso(c, 0, 't1', 4) };
    expect(c.notas.find((x) => x.id === 'h')!.pitch).toBe(70);
  });

  it('só apaga tomada sem uso; limite de tomadas descarta o áudio mais antigo', () => {
    expect(apagarTomada(c2, 't2', 4)).toBeNull(); // em uso
    const r = apagarTomada(c2, 't1', 4)!;
    expect(r.tomadas!.map((t) => t.id)).toEqual(['t2']);
    let c = c2;
    let desc: string[] = [];
    for (let i = 3; i <= 6; i++) {
      const j = juntarTomada(c, tomada(`t${i}`, [n(`n${i}`, 0)]));
      c = { ...c, tomadas: j.tomadas, escolha: j.escolha };
      desc = desc.concat(j.descartadas);
    }
    expect(c.tomadas!.length).toBe(5);
    expect(desc).toEqual(['a-t1']);
    expect(audiosDaCamada(c)).toContain('a-t6');
  });

  it('camada antiga (sem tomadas) vira uma tomada só', () => {
    const velha: Camada = { ...c1, tomadas: undefined, escolha: undefined };
    expect(tomadasDe(velha).length).toBe(1);
    expect(tomadaDoCompasso(velha, 2)).toBe(tomadasDe(velha)[0].id);
  });
});
