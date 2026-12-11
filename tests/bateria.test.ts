import { describe, expect, it } from 'vitest';
import { carregarAmostras } from './helpers';
import { detectarAtaques } from '../src/audio/onsets';

describe('beatbox → bateria (±80 ms, classe pelo timbre)', () => {
  for (const a of carregarAmostras('bateria')) {
    it(a.nome, () => {
      const det = detectarAtaques(a.samples, a.sampleRate);
      const esperados: { kind: string; t: number }[] = a.meta.hits;
      const usados = new Set<number>();
      let ok = 0;
      const erros: string[] = [];
      for (const e of esperados) {
        const i = det.findIndex((d, k) => !usados.has(k) && Math.abs(d.t - e.t) <= 0.08);
        if (i < 0) erros.push(`faltou ${e.kind}@${e.t}`);
        else {
          usados.add(i);
          if (det[i].kind === e.kind) ok++;
          else erros.push(`${e.kind}@${e.t} virou ${det[i].kind} (centróide ${Math.round(det[i].centroide)} Hz)`);
        }
      }
      if (erros.length) console.log(erros, det.map((d) => `${d.kind}@${d.t.toFixed(3)}`).join(' '));
      expect(det.length).toBe(esperados.length);
      expect(ok).toBe(esperados.length);
    });
  }
});

import { renderizarBateria } from '../src/midi/render';
import { gerarMidi } from '../src/midi/export';
import { perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import { Midi } from '@tonejs/midi';

describe('render da bateria', () => {
  const S = { bpm: 100, key: 0, scale: 'maior' as const, ...GROOVE_PADRAO, grade: '1/8' as const, forca: 1 };
  const hits = [
    { id: 'a', kind: 'kick' as const, start: 0.04, dur: 0.25, rms: 0.5 },
    { id: 'b', kind: 'hat' as const, start: 0.52, dur: 0.25, rms: 0.1 },
    { id: 'c', kind: 'snare' as const, start: 0.97, dur: 0.25, rms: 0.3 },
  ];
  it('mapeia bumbo/caixa/chimbal e quantiza', () => {
    const out = renderizarBateria(hits, perfil('bateria'), S);
    expect(out.map((n) => [n.pitch, n.start])).toEqual([
      [36, 0],
      [42, 0.5],
      [38, 1],
    ]);
  });
  it('swing também vale para a bateria', () => {
    const out = renderizarBateria(hits, perfil('bateria'), { ...S, swing: 66 });
    expect(out[1].start).toBeCloseTo(0.66);
  });
  it('exporta no canal 10', () => {
    const m = new Midi(gerarMidi([{ nome: 'Bateria', perfil: perfil('bateria'), notas: renderizarBateria(hits, perfil('bateria'), S) }], 100));
    expect(m.tracks[0].channel).toBe(9);
    expect(m.tracks[0].instrument.percussion).toBe(true);
  });
});

import { classificarComTreino } from '../src/audio/onsets';

describe('Ensinar meus sons', () => {
  it('usa os exemplos do usuário quando o som dele foge das regras padrão', () => {
    // este usuário faz a caixa bem aguda e curta (pelas regras viraria chimbal)
    const treino = {
      kick: [{ centroide: 150, grave: 0.7, decaimento: 0.15 }],
      snare: [{ centroide: 5200, grave: 0.02, decaimento: 0.09 }],
      hat: [{ centroide: 9000, grave: 0.0, decaimento: 0.04 }],
    };
    const som = { centroide: 5400, grave: 0.03, decaimento: 0.1 };
    expect(classificarComTreino(som)).toBe('hat');
    expect(classificarComTreino(som, treino)).toBe('snare');
  });
});
