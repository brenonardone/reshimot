import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import { detectarMelodia } from '../src/audio/detect';
import { midiParaHz } from '../src/midi/theory';
import { renderizar } from '../src/midi/render';
import { gerarMidi } from '../src/midi/export';
import { perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import type { RawNote, RenderSettings } from '../src/midi/types';

const SR = 22050;

/** Voz sintética: altura (MIDI) e volume como funções do tempo. */
function voz(dur: number, altura: (t: number) => number, volume: (t: number) => number): Float32Array {
  const out = new Float32Array(Math.ceil(dur * SR));
  let fase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const a = volume(t);
    const p = altura(t);
    if (!a || !p) continue;
    fase += (2 * Math.PI * midiParaHz(p)) / SR;
    let s = 0;
    for (let h = 1; h <= 6; h++) s += Math.sin(h * fase) / h;
    out[i] = a * 0.3 * s;
  }
  return out;
}
const env = (ini: number, fim: number) => (t: number) => (t >= ini && t < fim ? Math.min(1, (t - ini) / 0.02, (fim - t) / 0.02) : 0);

const S = (realismo: 0 | 1 | 2 = 1): RenderSettings => ({ bpm: 120, key: 0, scale: 'maior', ...GROOVE_PADRAO, grade: 'off', forca: 0, realismo });

describe('Expressão medida na voz', () => {
  it('vibrato forte (60 cents, 5,5 Hz) é medido; o natural fraco não', async () => {
    const forte = voz(1.4, (t) => 64 + (t > 0.2 ? 0.6 * Math.sin(2 * Math.PI * 5.5 * t) : 0), env(0.1, 1.3));
    const det = await detectarMelodia(forte, SR, 'yin');
    expect(det.notas).toHaveLength(1);
    const e = det.notas[0].expr!;
    expect(e.vibHz).toBeGreaterThan(4.8);
    expect(e.vibHz).toBeLessThan(6.2);
    expect(e.vibCents).toBeGreaterThan(45);
    const fraco = voz(1.4, (t) => 64 + (t > 0.2 ? 0.12 * Math.sin(2 * Math.PI * 5.5 * t) : 0), env(0.1, 1.3));
    const d2 = await detectarMelodia(fraco, SR, 'yin');
    expect(d2.notas[0].expr?.vibCents ?? 0).toBeLessThan(22);
  });

  it('deslize "uuu↗i" vira UMA nota ligada (não vários pedacinhos)', async () => {
    // Sol3 → desliza em 200 ms → Ré4, sem queda de volume
    const alt = (t: number) => (t < 0.6 ? 55 : t < 0.8 ? 55 + 7 * ((t - 0.6) / 0.2) : 62);
    const det = await detectarMelodia(voz(1.4, alt, env(0.1, 1.3)), SR, 'yin');
    expect(det.notas.map((n) => Math.round(n.pitch))).toEqual([55, 62]);
    const b = det.notas[1];
    expect(b.expr?.ligada).toBe(true);
    expect(b.expr!.glideMs!).toBeGreaterThan(100);
  });

  it('scoop: começa 1,5 semitom abaixo e sobe em 120 ms', async () => {
    const alt = (t: number) => (t < 0.22 ? 62.5 - 1.5 * (1 - (t - 0.1) / 0.12) : 62.5) - 0.5;
    const det = await detectarMelodia(voz(1, alt, env(0.1, 0.9)), SR, 'yin');
    expect(det.notas).toHaveLength(1);
    expect(Math.round(det.notas[0].pitch)).toBe(62);
    expect(det.notas[0].expr!.ataque!).toBeLessThanOrEqual(-0.8);
  });

  it('notas separadas por sílaba ("la-la") não viram slide', async () => {
    const alt = (t: number) => (t < 0.55 ? 60 : 64);
    const vol = (t: number) => env(0.1, 0.5)(t) + env(0.6, 1.0)(t);
    const det = await detectarMelodia(voz(1.1, alt, vol), SR, 'yin');
    expect(det.notas).toHaveLength(2);
    expect(det.notas[1].expr?.ligada).toBeFalsy();
  });
});

const n = (id: string, pitch: number, start: number, dur: number, rms: number, expr?: RawNote['expr']): RawNote => ({ id, pitch, start, dur, rms, expr });

describe('Articulações por instrumento', () => {
  const vib = n('v', 64, 0, 2, 0.2, { vibCents: 50, vibHz: 5.5 });
  const slide = [n('a', 40, 0, 1, 0.2), n('b', 45, 1, 1, 0.2, { ligada: true, glideMs: 150 })];
  const fraca = [n('1', 40, 0, 0.5, 0.2), n('2', 40, 0.5, 0.25, 0.04), n('3', 40, 1, 0.5, 0.2), n('4', 40, 1.5, 0.5, 0.21)];

  it('vibrato vira curva de pitch bend no violino, mas não no piano', () => {
    const v = renderizar([vib], perfil('violino'), S())[0];
    expect(v.art).toContain('vibrato');
    const amp = Math.max(...v.bends!.map((b) => Math.abs(b[1])));
    expect(amp).toBeGreaterThan(0.4);
    expect(amp).toBeLessThan(0.6);
    expect(v.bends!.at(-1)![1]).toBe(0);
    const p = renderizar([vib], perfil('piano'), S())[0];
    expect(p.art).toBeUndefined();
    expect(p.bends).toBeUndefined();
  });

  it('slide no baixo sai da nota anterior e chega na nova', () => {
    const r = renderizar(slide, perfil('baixo'), S());
    const b = r.find((x) => x.id === 'b')!;
    expect(b.art).toContain('slide');
    expect(b.bends![0][1]).toBeCloseTo(-5, 5); // começa 5 semitons abaixo (na nota anterior)
    expect(b.bends!.at(-1)![1]).toBe(0);
  });

  it('ghost note: bem mais fraca → velocity baixa e curta; Realismo desligado não mexe', () => {
    const r = renderizar(fraca, perfil('baixo'), S());
    const g = r.find((x) => x.id === '2')!;
    expect(g.art).toEqual(['ghost']);
    expect(g.velocity).toBeLessThanOrEqual(30);
    const off = renderizar(fraca, perfil('baixo'), S(0));
    expect(off.every((x) => !x.art)).toBe(true);
  });

  it('marcação manual vence o automático', () => {
    const forcada = [{ ...vib, expr: undefined, art: { vibrato: true } }];
    expect(renderizar(forcada, perfil('violino'), S(0))[0].art).toContain('vibrato');
    const desligada = [{ ...vib, art: { vibrato: false } }];
    expect(renderizar(desligada, perfil('violino'), S())[0].art).toBeUndefined();
  });

  it('o .mid leva faixa de bend (RPN) e os pitch bends', () => {
    const notas = renderizar(slide, perfil('baixo'), S());
    const midi = new Midi(gerarMidi([{ nome: 'Baixo', perfil: perfil('baixo'), notas }], 120));
    const t = midi.tracks[0];
    expect(t.controlChanges[6]?.[0].value).toBeCloseTo(12 / 127, 2);
    expect(t.pitchBends.length).toBeGreaterThan(3);
    expect(Math.min(...t.pitchBends.map((p) => p.value))).toBeLessThan(-0.3);
    expect(t.pitchBends.at(-1)!.value).toBe(0);
  });
});

describe('Etapa 2: staccato, legato, fall e crescendo', () => {
  it('"ta . ta . ta": notas curtas, secas e soltas', async () => {
    const vol = (t: number) => [0.1, 0.45, 0.8].reduce((s, a) => s + (t >= a && t < a + 0.15 ? Math.min(1, (t - a) / 0.005, (a + 0.15 - t) / 0.01) : 0), 0);
    const det = await detectarMelodia(voz(1.1, () => 60, vol), SR, 'yin');
    expect(det.notas).toHaveLength(3);
    for (const n of det.notas) {
      expect(n.expr?.curta).toBe(true);
      expect(n.expr?.seco).toBe(true);
    }
  });

  it('crescendo: o volume sobe ao longo da nota', async () => {
    const vol = (t: number) => (t >= 0.1 && t < 1.3 ? Math.min(1, (t - 0.1) / 0.02, (1.3 - t) / 0.02) * (0.15 + 0.85 * ((t - 0.1) / 1.2)) : 0);
    const det = await detectarMelodia(voz(1.4, () => 62, vol), SR, 'yin');
    expect(det.notas).toHaveLength(1);
    expect(det.notas[0].expr!.cresDb!).toBeGreaterThan(8);
  });

  it('fall: a nota cai 4 semitons no fim e continua UMA nota', async () => {
    const alt = (t: number) => (t < 0.9 ? 65 : 65 - 4 * ((t - 0.9) / 0.25) ** 2);
    const det = await detectarMelodia(voz(1.3, alt, env(0.1, 1.15)), SR, 'yin');
    expect(det.notas).toHaveLength(1);
    expect(Math.round(det.notas[0].pitch)).toBe(65);
    expect(det.notas[0].expr!.queda!).toBeLessThanOrEqual(-1.5);
  });

  it('legato na guitarra (hammer-on): a anterior emenda e o ataque fica mais suave', () => {
    const cruas = [n('a', 60, 0, 0.8, 0.2), n('b', 62, 1, 1, 0.2, { ligada: true, glideMs: 10 })];
    const r = renderizar(cruas, perfil('guitarra'), S());
    const [a, b] = r;
    expect(b.art).toEqual(['legato']);
    expect(a.start + a.dur).toBeCloseTo(1, 5);
    expect(b.velocity).toBeLessThan(a.velocity);
  });

  it('staccato encurta; fall termina com bend para baixo; crescendo gera CC11', () => {
    const st = renderizar([n('s', 60, 0, 0.5, 0.2, { curta: true, seco: true })], perfil('piano'), S())[0];
    expect(st.art).toEqual(['staccato']);
    expect(st.dur).toBeLessThanOrEqual(0.25);
    const fl = renderizar([n('f', 65, 0, 2, 0.2, { queda: -4, quedaMs: 250 })], perfil('sopros'), S())[0];
    expect(fl.art).toEqual(['fall']);
    expect(fl.bends!.at(-1)![1]).toBe(-4);
    expect(renderizar([n('f', 65, 0, 2, 0.2, { queda: -4, quedaMs: 250 })], perfil('piano'), S())[0].art).toBeUndefined();
    const cr = renderizar([n('c', 62, 0, 2, 0.2, { cresDb: 10 })], perfil('violino'), S())[0];
    expect(cr.art).toEqual(['crescendo']);
    expect(cr.cc11![0][1]).toBeLessThan(0.5);
    expect(cr.cc11!.at(-1)![1]).toBe(1);
    const midi = new Midi(gerarMidi([{ nome: 'V', perfil: perfil('violino'), notas: [cr] }, { nome: 'S', perfil: perfil('sopros'), notas: [fl] }], 120));
    expect(midi.tracks[0].controlChanges[11].length).toBeGreaterThan(5);
    expect(midi.tracks[0].controlChanges[11].at(-1)!.value).toBe(1);
    const pb = midi.tracks[1].pitchBends;
    expect(pb.at(-2)!.value).toBeLessThan(-0.3);
    expect(pb.at(-1)!.value).toBe(0);
    expect(pb.at(-1)!.ticks).toBeGreaterThan(2 * 480);
  });
});
