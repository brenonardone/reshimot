import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodificarWav } from '../src/audio/wav';

export const DIR_AMOSTRAS = resolve(__dirname, '../amostras');

export interface Amostra {
  nome: string;
  samples: Float32Array;
  sampleRate: number;
  meta: any;
}

export function carregarAmostras(tipo?: string): Amostra[] {
  return readdirSync(DIR_AMOSTRAS)
    .filter((f) => f.endsWith('.wav'))
    .map((f) => {
      const nome = f.replace(/\.wav$/, '');
      const { samples, sampleRate } = decodificarWav(new Uint8Array(readFileSync(resolve(DIR_AMOSTRAS, f))));
      const meta = JSON.parse(readFileSync(resolve(DIR_AMOSTRAS, `${nome}.json`), 'utf8'));
      return { nome, samples, sampleRate, meta };
    })
    .filter((a) => !tipo || a.meta.tipo === tipo);
}

export interface Casamento {
  acertos: number;
  esperadas: number;
  detectadas: number;
  erros: string[];
}

/** Casa notas esperadas × detectadas com tolerância de ±50 cents e ±80 ms no início. */
export function compararNotas(
  esperadas: { pitch: number; inicio: number }[],
  detectadas: { pitch: number; inicio: number }[],
  tolCents = 50,
  tolMs = 80,
): Casamento {
  const usadas = new Set<number>();
  const erros: string[] = [];
  let acertos = 0;
  for (const e of esperadas) {
    let melhor = -1;
    let melhorDt = Infinity;
    detectadas.forEach((d, i) => {
      if (usadas.has(i)) return;
      const dt = Math.abs(d.inicio - e.inicio) * 1000;
      const dc = Math.abs(d.pitch - e.pitch) * 100;
      if (dt <= tolMs && dc <= tolCents && dt < melhorDt) {
        melhor = i;
        melhorDt = dt;
      }
    });
    if (melhor >= 0) {
      usadas.add(melhor);
      acertos++;
    } else {
      const perto = detectadas.reduce<{ d: any; dt: number } | null>((acc, d) => {
        const dt = Math.abs(d.inicio - e.inicio);
        return !acc || dt < acc.dt ? { d, dt } : acc;
      }, null);
      erros.push(
        `esperada ${e.pitch} @${e.inicio.toFixed(3)}s — mais próxima: ${perto ? `${perto.d.pitch.toFixed(2)} @${perto.d.inicio.toFixed(3)}s` : 'nenhuma'}`,
      );
    }
  }
  return { acertos, esperadas: esperadas.length, detectadas: detectadas.length, erros };
}
