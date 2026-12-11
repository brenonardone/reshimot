import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as tf from '@tensorflow/tfjs';
import { carregarAmostras, compararNotas } from './helpers';
import { detectarNotasBasicPitch, usarModelo } from '../src/audio/basicpitch';
import { detectarMelodia } from '../src/audio/detect';
import { midiParaHz } from '../src/midi/theory';

// basic-pitch (IA) rodando no backend CPU do tfjs. Lento (~1 min): rode com `npm run test:ia`.
const dir = resolve(__dirname, '../node_modules/@spotify/basic-pitch/model');
const pular = !process.env.COM_IA;

describe.skipIf(pular)('amostras com basic-pitch (±50 cents, ±80 ms)', () => {
  it('carrega o modelo', async () => {
    await tf.setBackend('cpu');
    const json = JSON.parse(readFileSync(resolve(dir, 'model.json'), 'utf8'));
    const pesos = readFileSync(resolve(dir, 'group1-shard1of1.bin'));
    const m = tf.loadGraphModel(
      tf.io.fromMemory({
        modelTopology: json.modelTopology,
        weightSpecs: json.weightsManifest[0].weights,
        weightData: pesos.buffer.slice(pesos.byteOffset, pesos.byteOffset + pesos.byteLength),
        format: json.format,
        generatedBy: json.generatedBy,
        convertedBy: json.convertedBy,
      }),
    );
    usarModelo(m);
    await m;
  });
  for (const a of carregarAmostras('melodia')) {
    it(a.nome, async () => {
      const det = await detectarNotasBasicPitch(a.samples, a.sampleRate);
      const r = compararNotas(a.meta.notas, det);
      if (r.erros.length || r.detectadas !== r.esperadas) console.log(a.nome, r, det.map((d) => `${d.pitch.toFixed(2)}@${d.inicio.toFixed(3)}`).join(' '));
      // a IA é polifônica e pode achar notas extras (harmônicos); exigimos ≥ 90% das esperadas
      expect(r.acertos / r.esperadas).toBeGreaterThanOrEqual(0.9);
    });
  }
  it('violão: acorde batido (Dó maior) vira um bloco só', async () => {
    // corda dedilhada sintética: harmônicos com decaimento, cordas com 15 ms de diferença
    const sr = 22050;
    const audio = new Float32Array(sr * 2);
    const acorde = [48, 52, 55, 60, 64];
    acorde.forEach((m, k) => {
      const ini = Math.round((0.2 + k * 0.015) * sr);
      const f = midiParaHz(m);
      for (let i = ini; i < audio.length; i++) {
        const t = (i - ini) / sr;
        let v = 0;
        for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f * h * t) * Math.exp(-t * (2 + h)) / h;
        audio[i] += 0.12 * v * Math.min(1, t / 0.002);
      }
    });
    const det = await detectarMelodia(audio, sr, 'ia', undefined, { instrumento: true });
    const inicios = new Set(det.notas.map((n) => n.inicio.toFixed(3)));
    const alturas = det.notas.map((n) => Math.round(n.pitch));
    console.log('acorde:', alturas, [...inicios]);
    expect(inicios.size).toBe(1);
    for (const m of [48, 52, 55]) expect(alturas).toContain(m);
  });
});
