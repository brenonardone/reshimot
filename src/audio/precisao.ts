/**
 * Teste de precisão: compara as notas cantadas com a frase de referência.
 * Mede o atraso real do aparelho + pessoa (o que a gravação precisa descontar),
 * a afinação de quem canta e quantas notas o app acertou.
 */
import { corrigirAfinacao } from '../midi/theory';
import { mediana } from './dsp';
import type { NotaSeg } from './yin';

export interface NotaEsperada {
  pitch: number;
  /** Segundos desde o início do trecho gravado. */
  inicio: number;
}

export interface Avaliacao {
  acertos: number;
  total: number;
  /** Atraso médio das notas cantadas em relação ao programado (ms). */
  atrasoMs: number;
  /** Afinação média de quem cantou (cents; + = acima). */
  afinacaoCents: number;
  /** Oitavas de diferença (voz grave cantando a referência aguda, etc.). */
  oitavas: number;
  /** Notas detectadas que não correspondem a nenhuma esperada. */
  extras: number;
  /** Por nota esperada: o que o app entendeu. */
  notas: { esperada: number; entendida?: number; ok: boolean; desvioMs?: number; cents?: number }[];
}

/** Casa cada nota esperada com a detectada mais próxima no tempo (com um atraso comum a todas). */
function casar(esp: NotaEsperada[], det: NotaSeg[], atraso: number, tol: number) {
  const usadas = new Set<number>();
  return esp.map((e) => {
    let melhor = -1, dist = Infinity;
    det.forEach((d, j) => {
      if (usadas.has(j)) return;
      const x = Math.abs(d.inicio - (e.inicio + atraso));
      if (x > tol) return;
      // ruído/pedacinho curto perde para a nota cantada de verdade
      const custo = x + (d.fim - d.inicio < tol * 0.6 ? tol : 0);
      if (custo < dist) [melhor, dist] = [j, custo];
    });
    if (melhor >= 0) usadas.add(melhor);
    return melhor;
  });
}

export function avaliar(esperadas: NotaEsperada[], detectadas: NotaSeg[], batidaSeg: number): Avaliacao {
  const total = esperadas.length;
  const vazio: Avaliacao = { acertos: 0, total, atrasoMs: 0, afinacaoCents: 0, oitavas: 0, extras: detectadas.length, notas: esperadas.map((e) => ({ esperada: e.pitch, ok: false })) };
  if (!detectadas.length) return vazio;
  const tol = batidaSeg * 0.4;
  // 1) atraso comum: o que casa mais notas (−150 a +600 ms)
  let melhor = { atraso: 0, n: -1, erro: Infinity };
  for (let a = -0.15; a <= 0.6 + 1e-9; a += 0.01) {
    const par = casar(esperadas, detectadas, a, tol);
    const ok = par.map((j, i) => (j >= 0 ? Math.abs(detectadas[j].inicio - esperadas[i].inicio - a) : NaN)).filter((x) => !Number.isNaN(x));
    const erro = ok.reduce((s, x) => s + x, 0);
    if (ok.length > melhor.n || (ok.length === melhor.n && erro < melhor.erro)) melhor = { atraso: a, n: ok.length, erro };
  }
  const par = casar(esperadas, detectadas, melhor.atraso, tol);
  const pares = par.map((j, i) => ({ e: esperadas[i], d: j >= 0 ? detectadas[j] : undefined }));
  const casados = pares.filter((p) => p.d) as { e: NotaEsperada; d: NotaSeg }[];
  if (!casados.length) return vazio;
  const atraso = mediana(casados.map((p) => p.d.inicio - p.e.inicio));
  // 2) oitava e afinação
  const dif = casados.map((p) => p.d.pitch - p.e.pitch);
  const oitavas = Math.round(mediana(dif) / 12);
  const afinacao = mediana(dif.map((x) => x - 12 * oitavas - Math.round(x - 12 * oitavas)));
  // 3) o que o app entende: afinação corrigida como no render, arredondada
  const corr = corrigirAfinacao(detectadas.map((d) => ({ pitch: d.pitch, dur: d.fim - d.inicio, start: d.inicio })));
  const notas = pares.map(({ e, d }) => {
    if (!d) return { esperada: e.pitch, ok: false };
    const alt = corr[detectadas.indexOf(d)] - 12 * oitavas;
    const entendida = Math.round(alt);
    return {
      esperada: e.pitch,
      entendida,
      ok: entendida === e.pitch,
      desvioMs: Math.round((d.inicio - e.inicio - atraso) * 1000),
      cents: Math.round((alt - e.pitch) * 100),
    };
  });
  return {
    acertos: notas.filter((n) => n.ok).length,
    total,
    atrasoMs: Math.round(atraso * 1000),
    afinacaoCents: Math.round(afinacao * 100),
    oitavas,
    extras: detectadas.length - casados.length,
    notas,
  };
}

/** Frase de referência: Dó Ré Mi Fá Sol Fá Mi Ré, em semínimas. */
export const FRASE = [0, 2, 4, 5, 7, 5, 4, 2];
