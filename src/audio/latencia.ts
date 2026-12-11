import { mediana } from './dsp';

export interface ResultadoLatencia {
  ms: number;
  detectados: number;
  dispersaoMs: number;
}

/**
 * Mede a latência de ida e volta: cliques tocados em tempos conhecidos (relativos
 * ao início do áudio gravado) e captados pelo microfone. Para cada clique, procura
 * o primeiro ponto em que o sinal passa claramente do ruído.
 */
export function medirLatencia(audio: Float32Array, sr: number, cliques: number[], janelaMax = 0.45): ResultadoLatencia | null {
  const atrasos: number[] = [];
  for (const t of cliques) {
    const a = Math.floor(t * sr);
    const b = Math.min(audio.length, Math.floor((t + janelaMax) * sr));
    if (b - a < sr * 0.05) continue;
    // ruído: 20 ms antes do clique
    let ruido = 0;
    for (let i = Math.max(0, a - Math.floor(sr * 0.02)); i < a; i++) ruido = Math.max(ruido, Math.abs(audio[i]));
    let pico = 0;
    for (let i = a; i < b; i++) pico = Math.max(pico, Math.abs(audio[i]));
    if (pico < Math.max(0.01, ruido * 4)) continue;
    const limiar = Math.max(ruido * 3, pico * 0.3);
    for (let i = a; i < b; i++) {
      if (Math.abs(audio[i]) >= limiar) {
        atrasos.push((i - a) / sr);
        break;
      }
    }
  }
  if (atrasos.length < Math.max(3, Math.ceil(cliques.length * 0.6))) return null;
  const med = mediana(atrasos);
  const disp = mediana(atrasos.map((x) => Math.abs(x - med)));
  if (disp > 0.015) return null;
  return { ms: Math.round(med * 1000), detectados: atrasos.length, dispersaoMs: Math.round(disp * 1000) };
}
