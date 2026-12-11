import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as tf from '@tensorflow/tfjs';
import { carregarAmostras, compararNotas } from './helpers';
import { detectarNotasBasicPitch, usarModelo } from '../src/audio/basicpitch';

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
});
