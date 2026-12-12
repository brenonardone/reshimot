/**
 * Tomadas: cada regravação de uma camada vira uma tomada nova e as antigas ficam guardadas.
 * Por compasso, escolhe-se de qual tomada vêm as notas (ou nenhuma). As notas da camada
 * (`notas`/`hits`) são o resultado montado, então o resto do app não muda.
 */
import type { Camada, Tomada } from '../store/model';

export const MAX_TOMADAS = 5;

const noCompasso = (start: number, compasso: number, bpc: number) => Math.floor(start / bpc + 1e-6) === compasso;

/** Tomadas da camada (camadas antigas, sem tomadas, contam como uma tomada só). */
export function tomadasDe(c: Camada): Tomada[] {
  return c.tomadas?.length ? c.tomadas : [{ id: `${c.id}-t1`, notas: c.notas, hits: c.hits, audioId: c.audioId, quando: 0 }];
}

/** Id da tomada usada num compasso (null = compasso vazio). Sem escolha: a última tomada. */
export function tomadaDoCompasso(c: Camada, compasso: number): string | null {
  const e = c.escolha?.[compasso];
  if (e === undefined) return tomadasDe(c).at(-1)!.id;
  return e;
}

/** Troca a tomada de um compasso, mantendo os outros compassos (e as edições feitas neles). */
export function escolherCompasso(c: Camada, compasso: number, tomadaId: string | null, bpc: number): Partial<Camada> {
  const tomadas = tomadasDe(c);
  const t = tomadaId ? tomadas.find((x) => x.id === tomadaId) : undefined;
  const notas = [...c.notas.filter((n) => !noCompasso(n.start, compasso, bpc)), ...(t?.notas.filter((n) => noCompasso(n.start, compasso, bpc)) ?? [])].sort(
    (a, b) => a.start - b.start,
  );
  const hits = [...c.hits.filter((h) => !noCompasso(h.start, compasso, bpc)), ...(t?.hits.filter((h) => noCompasso(h.start, compasso, bpc)) ?? [])].sort(
    (a, b) => a.start - b.start,
  );
  const escolha = [...(c.escolha ?? [])];
  escolha[compasso] = tomadaId;
  return { notas, hits, escolha, tomadas };
}

/**
 * Regravou: a tomada nova entra no fim e vale para todos os compassos.
 * Devolve também os áudios das tomadas que saíram (passaram do limite).
 */
export function juntarTomada(antiga: Camada | undefined, nova: Tomada): { tomadas: Tomada[]; escolha: (string | null)[]; descartadas: string[] } {
  const todas = [...(antiga ? tomadasDe(antiga) : []), nova];
  const sobra = todas.slice(0, Math.max(0, todas.length - MAX_TOMADAS));
  return {
    tomadas: todas.slice(-MAX_TOMADAS),
    escolha: [],
    descartadas: sobra.map((t) => t.audioId).filter((x): x is string => !!x),
  };
}

/** Apaga uma tomada que não está em uso em nenhum compasso. */
export function apagarTomada(c: Camada, id: string, compassos: number): Partial<Camada> | null {
  const tomadas = tomadasDe(c);
  if (tomadas.length < 2) return null;
  for (let k = 0; k < compassos; k++) if (tomadaDoCompasso(c, k) === id) return null;
  const restantes = tomadas.filter((t) => t.id !== id);
  // compassos "sem escolha" apontavam para a última: fixa a escolha antes de tirar a última
  const ultima = tomadas.at(-1)!.id;
  const escolha = [...(c.escolha ?? [])];
  if (ultima === id) for (let k = 0; k < compassos; k++) if (escolha[k] === undefined) escolha[k] = ultima;
  return { tomadas: restantes, escolha };
}

/** Todos os áudios de uma camada (tomadas incluídas). */
export function audiosDaCamada(c: Camada): string[] {
  return [...new Set([c.audioId, ...(c.tomadas ?? []).map((t) => t.audioId)].filter((x): x is string => !!x))];
}
