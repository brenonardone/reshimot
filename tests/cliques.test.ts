import { describe, expect, it } from 'vitest';
import { carregarAmostras, compararNotas } from './helpers';
import { detectarNotasYin } from '../src/audio/yin';
import { detectarAtaques } from '../src/audio/onsets';
import { FREQ_CLIQUE, removerCliques } from '../src/audio/dsp';

/** Clique do metrônomo como chega no microfone: tom puro + 2ª harmônica (alto-falante) + um eco. */
function comCliques(x: Float32Array, sr: number, bpm: number, freqs: { forte: number; fraco: number }, ganho = 0.5) {
  const y = x.slice();
  const tempos: number[] = [];
  const bat = 60 / bpm;
  for (let b = 0; b * bat < x.length / sr - 0.1; b++) {
    const t = b * bat;
    tempos.push(t);
    const f = b % 4 === 0 ? freqs.forte : freqs.fraco;
    for (const [atraso, g] of [[0, 1], [0.012, 0.35]] as const) {
      const i0 = Math.round((t + atraso) * sr);
      for (let i = 0; i < Math.round(0.07 * sr) && i0 + i < y.length; i++) {
        const s = i / sr;
        const env = Math.min(1, s / 0.003) * Math.exp(-s / 0.025);
        y[i0 + i] += ganho * g * env * (Math.sin(2 * Math.PI * f * s) + 0.2 * Math.sin(4 * Math.PI * f * s));
      }
    }
  }
  return { y, tempos };
}

export { comCliques };
describe('metrônomo não entra na gravação', () => {
  const [voz] = carregarAmostras('melodia');
  const [bb] = carregarAmostras('bateria');

  it('clique antigo (1100/1760 Hz) atrapalhava a voz; o novo é removido', () => {
    const sr = voz.sampleRate;
    const antigo = comCliques(voz.samples, sr, voz.meta.bpm, { forte: 1760, fraco: 1100 });
    const rAntigo = compararNotas(voz.meta.notas, detectarNotasYin(antigo.y, sr));
    expect(rAntigo.detectadas).toBeGreaterThan(rAntigo.esperadas); // vira nota fantasma

    const novo = comCliques(voz.samples, sr, voz.meta.bpm, FREQ_CLIQUE);
    const limpo = removerCliques(novo.y, sr, novo.tempos.map((t) => t + 0.03)); // latência estimada com erro de 30 ms
    const r = compararNotas(voz.meta.notas, detectarNotasYin(limpo, sr));
    expect(r.acertos).toBe(r.esperadas);
    expect(r.detectadas).toBe(r.esperadas);
  });

  it('beatbox: os cliques não viram chimbal', () => {
    const sr = bb.sampleRate;
    const antes = detectarAtaques(bb.samples, sr);
    // cliques no contratempo (onde não há batida) para ver se viram ataques
    const { y, tempos } = comCliques(bb.samples, sr, bb.meta.bpm * 2, FREQ_CLIQUE);
    const limpo = removerCliques(y, sr, tempos);
    const depois = detectarAtaques(limpo, sr);
    expect(depois.length).toBe(antes.length);
    expect(depois.map((a) => a.kind)).toEqual(antes.map((a) => a.kind));
  });

  it('fora das janelas dos cliques o áudio fica intacto', () => {
    const sr = voz.sampleRate;
    const limpo = removerCliques(voz.samples, sr, [1]);
    expect(limpo[Math.round(0.5 * sr)]).toBe(voz.samples[Math.round(0.5 * sr)]);
    expect(limpo[Math.round(2 * sr)]).toBe(voz.samples[Math.round(2 * sr)]);
  });
});
