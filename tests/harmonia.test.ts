import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import { lerCifra, nomesDasNotas, normalizar, familia } from '../src/harmonia/cifra';
import { gerarProgressoes, transporProgressao, ESTILOS } from '../src/harmonia/progressoes';
import { arpejar, sequencia } from '../src/harmonia/arpejador';
import { conduzir } from '../src/harmonia/voicing';
import { comoMidiNote, midiHarmonia, notasDosAcordes, projetoDaHarmonia } from '../src/harmonia/midi';
import { notasDaCamada } from '../src/midi/projeto';

describe('normalização de cifras', () => {
  it.each([
    ['Eb7m 5+', 'Ebm7(#5)'],
    ['Ebm7#5', 'Ebm7(#5)'],
    ['Ebm7(#5)', 'Ebm7(#5)'],
    ['Eb-7(#5)', 'Ebm7(#5)'],
    ['Ebmi7 #5', 'Ebm7(#5)'],
    ['C7M', 'Cmaj7'],
    ['CΔ', 'Cmaj7'],
    ['C7+', 'Cmaj7'],
    ['C7+5', 'C7(#5)'],
    ['G7 9-', 'G7(b9)'],
    ['G7(9+)', 'G7(#9)'],
    ['Bø', 'Bm7b5'],
    ['Bm7(b5)', 'Bm7b5'],
    ['B°7', 'Bdim7'],
    ['C69', 'C6/9'],
    ['F7M(9)', 'Fmaj9'],
    ['Dm7(11)', 'Dm11'],
    ['G7alt', 'G7alt'],
    ['Csus', 'Csus4'],
    ['Bbmaj7/D', 'Bbmaj7/D'],
    ['F#m7b5', 'F#m7b5'],
  ])('%s → %s', (entrada, saida) => {
    expect(normalizar(entrada)).toBe(saida);
  });

  it('recusa o que não é cifra', () => {
    expect(normalizar('xyz')).toBeNull();
    expect(normalizar('H7')).toBeNull();
    expect(normalizar('')).toBeNull();
  });

  it('notas grafadas pelo grau', () => {
    expect(nomesDasNotas(lerCifra('Eb7m 5+')!)).toEqual(['Eb', 'Gb', 'B', 'Db']);
    expect(nomesDasNotas(lerCifra('G7(b9)')!)).toEqual(['G', 'B', 'D', 'F', 'Ab']);
    expect(nomesDasNotas(lerCifra('Bdim7')!)).toEqual(['B', 'D', 'F', 'Ab']);
  });
});

describe('progressões', () => {
  it('6 a 8 progressões de 4 compassos com o acorde, em tom coerente', () => {
    for (const t of ['Ebm7#5', 'G7', 'Cmaj7', 'Bm7b5', 'C#dim7', 'F#7alt', 'Am6']) {
      const c = lerCifra(t)!;
      const ps = gerarProgressoes(c);
      expect(ps.length, t).toBeGreaterThanOrEqual(6);
      expect(ps.length, t).toBeLessThanOrEqual(8);
      for (const p of ps) {
        expect(p.batidas).toBe(16);
        const d = p.acordes.filter((a) => a.destaque);
        expect(d.length).toBe(1);
        expect(d[0].cifra).toBe(c);
        // o grau do acorde escolhido bate com o tom calculado
        expect((p.tom + d[0].semi) % 12).toBe(c.raiz);
        expect(p.acordes.reduce((s, a) => s + a.dur, 0)).toBe(16);
      }
    }
  });

  it('ii–V–I de Dm7 é em Dó maior; subV de G7 em C é Db7', () => {
    const ps = gerarProgressoes(lerCifra('Dm7')!);
    const iiVI = ps.find((p) => p.titulo === 'ii–V–I')!;
    expect(iiVI.tomNome).toBe('C maior');
    expect(iiVI.acordes.map((a) => a.nome)).toEqual(['Dm7', 'G7', 'Cmaj7', 'Cmaj7']);
    const tri = gerarProgressoes(lerCifra('Cmaj7')!, 'monk').find((p) => p.titulo === 'Substituição de trítono')!;
    expect(tri.acordes.map((a) => a.nome)).toEqual(['Dm7', 'Db7', 'Cmaj7', 'Cmaj7']);
  });

  it('o artista escolhido vem primeiro; "gerar outra" muda', () => {
    // todo artista tem progressão típica para algum tipo de acorde comum
    for (const e of ESTILOS) {
      const achou = ['Cmaj7', 'Dm7', 'G7', 'Bm7b5'].some((x) => {
        const ps = gerarProgressoes(lerCifra(x)!, e.id);
        return ps.length >= 6 && ps[0].estilo === e.id;
      });
      expect(achou, e.nome).toBe(true);
    }
    const c = lerCifra('Cmaj7')!;
    expect(gerarProgressoes(c, 'coltrane')[0].titulo).toMatch(/Giant Steps|Coltrane/);
    const a = gerarProgressoes(c, null, 0).map((p) => p.acordes.map((x) => x.nome).join(' '));
    const b = gerarProgressoes(c, null, 5).map((p) => p.acordes.map((x) => x.nome).join(' '));
    expect(a).not.toEqual(b);
  });

  it('Coltrane: ciclo de terças a partir de Cmaj7', () => {
    const p = gerarProgressoes(lerCifra('Cmaj7')!, 'coltrane').find((x) => x.titulo.startsWith('Giant Steps') && x.acordes[0].destaque)!;
    expect(p.acordes.map((a) => a.nome)).toEqual(['Cmaj7', 'Eb7', 'Abmaj7', 'B7', 'Emaj7', 'Bbm7', 'Eb7']);
  });

  it('Jobim: Garota de Ipanema com Fmaj7 = Fmaj7 G7 Gm7 Gb7', () => {
    const p = gerarProgressoes(lerCifra('Fmaj7')!, 'jobim').find((x) => x.titulo.startsWith('Garota'))!;
    expect(p.acordes.map((a) => a.nome)).toEqual(['Fmaj7', 'G7', 'Gm7', 'Gb7']);
  });

  it('trocar o tom leva tudo junto', () => {
    const p = gerarProgressoes(lerCifra('Dm7')!).find((x) => x.titulo === 'ii–V–I')!;
    const t = transporProgressao(p, 3);
    expect(t.tomNome).toBe('Eb maior');
    expect(t.acordes.map((a) => a.nome)).toEqual(['Fm7', 'Bb7', 'Ebmaj7', 'Ebmaj7']);
  });
});

describe('voicings', () => {
  it('condução de vozes: cada voz anda pouco no ii–V–I', () => {
    const vs = conduzir(['Dm7', 'G7', 'Cmaj7'].map((x) => lerCifra(x)!));
    for (let i = 1; i < vs.length; i++) {
      const salto = Math.abs(vs[i].mao[0] - vs[i - 1].mao[0]);
      expect(salto).toBeLessThanOrEqual(5);
    }
    // inversões diferentes no 1º acorde
    expect(conduzir([lerCifra('Dm7')!], 1)[0].mao).not.toEqual(conduzir([lerCifra('Dm7')!], 0)[0].mao);
  });
});

describe('arpejador', () => {
  const c = lerCifra('Cmaj7')!;
  it('padrões', () => {
    expect(sequencia(c, { padrao: 'subindo', oitavas: 1 })).toEqual([60, 64, 67, 71]);
    expect(sequencia(c, { padrao: 'descendo', oitavas: 1 })).toEqual([71, 67, 64, 60]);
    expect(sequencia(c, { padrao: 'sobeDesce', oitavas: 1 })).toEqual([60, 64, 67, 71, 67, 64]);
    expect(sequencia(c, { padrao: '1537', oitavas: 1 })).toEqual([60, 67, 76, 83]);
    expect(sequencia(c, { padrao: 'repetidas', oitavas: 1 }).slice(0, 4)).toEqual([60, 60, 64, 64]);
    expect(sequencia(c, { padrao: 'subindo', oitavas: 2 }).length).toBe(8);
  });

  it('divisão, gate e swing', () => {
    const base = { padrao: 'subindo' as const, oitavas: 1, gate: 0.5, forca: 90, swing: 50 };
    const t = [{ cifra: c, inicio: 0, dur: 4 }];
    expect(arpejar(t, { ...base, divisao: '1/8' }).length).toBe(8);
    expect(arpejar(t, { ...base, divisao: '1/16' }).length).toBe(16);
    expect(arpejar(t, { ...base, divisao: '1/8T' }).length).toBe(12);
    const n = arpejar(t, { ...base, divisao: '1/8' });
    expect(n[0].dur).toBeCloseTo(0.25);
    const sw = arpejar(t, { ...base, divisao: '1/8', swing: 66 });
    expect(sw[1].start).toBeCloseTo(0.66, 2); // a colcheia de contratempo atrasa
    expect(sw[2].start).toBeCloseTo(1);
  });
});

describe('MIDI', () => {
  it('.mid: acordes no canal 1, arpejo no canal 2, com BPM e cifras', () => {
    const p = gerarProgressoes(lerCifra('Dm7')!).find((x) => x.titulo === 'ii–V–I')!;
    const trechos = p.acordes.map((a) => ({ cifra: a.cifra, inicio: a.inicio, dur: a.dur }));
    const acordes = notasDosAcordes(trechos, { ritmo: 'longo', inversao: 0, swing: 50 });
    const arpejo = arpejar(trechos, { padrao: 'subindo', divisao: '1/8', oitavas: 1, gate: 0.8, forca: 90, swing: 50 }).map(comoMidiNote);
    const midi = new Midi(midiHarmonia({ acordes, arpejo, bpm: 132, nome: 'teste', som: 'piano-eletrico', cifras: trechos }));
    expect(Math.round(midi.header.tempos[0].bpm)).toBe(132);
    expect(midi.tracks.map((t) => t.channel)).toEqual([0, 1]);
    expect(midi.tracks[1].notes.length).toBe(32);
    expect(midi.header.meta.filter((m) => m.type === 'marker').map((m) => m.text)).toEqual(['Dm7', 'G7', 'Cmaj7', 'Cmaj7']);
  });

  it('vira uma ideia do Estúdio com as mesmas notas', () => {
    const trechos = [{ cifra: lerCifra('Cmaj7')!, inicio: 0, dur: 4 }];
    const arpejo = arpejar(trechos, { padrao: 'subindo', divisao: '1/8', oitavas: 1, gate: 0.8, forca: 90, swing: 50 }).map(comoMidiNote);
    const proj = projetoDaHarmonia({ acordes: [], arpejo, bpm: 100, swing: 62, swingGrade: 8, som: 'piano', tom: 0, modo: 'maior', compassos: 1, nome: 'x' });
    expect(proj.camadas.length).toBe(1);
    const render = notasDaCamada(proj.camadas[0], { ...proj, groove: { ...proj.groove, swing: 50 } });
    expect(render.map((n) => n.pitch)).toEqual(arpejo.map((n) => n.pitch));
    expect(render.map((n) => n.start)).toEqual(arpejo.map((n) => n.start));
    expect(proj.groove.swing).toBe(62);
  });

  it('família do acorde', () => {
    expect(familia(lerCifra('Ebm7#5')!)).toBe('menor');
    expect(familia(lerCifra('G7alt')!)).toBe('dominante');
  });
});
