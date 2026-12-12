/**
 * "Ficar só com estes compassos": junta os compassos marcados, na ordem, e joga fora o resto.
 * Vale para todas as camadas (e tomadas), para nada sair do lugar entre elas.
 */
import type { Camada, Projeto, Tomada } from '../store/model';

type ComTempo = { start: number; dur: number };

function recortar<T extends ComTempo>(itens: T[], manter: number[], bpc: number): T[] {
  const novo = new Map(manter.map((k, j) => [k, j]));
  const out: T[] = [];
  for (const n of itens) {
    const k = Math.floor(n.start / bpc + 1e-6);
    const j = novo.get(k);
    if (j === undefined) continue;
    const start = n.start - (k - j) * bpc;
    // a nota que vazava para um compasso apagado termina no fim do seu compasso
    const continua = novo.get(k + 1) === j + 1;
    const limite = (j + 1) * bpc - start;
    const dur = continua ? n.dur : Math.min(n.dur, limite);
    out.push({ ...n, start, dur: Math.max(0.05, dur) });
  }
  return out;
}

function recortarTomada(t: Tomada, manter: number[], bpc: number): Tomada {
  return { ...t, notas: recortar(t.notas, manter, bpc), hits: recortar(t.hits, manter, bpc) };
}

export function recortarCamada(c: Camada, manter: number[], bpc: number): Camada {
  return {
    ...c,
    notas: recortar(c.notas, manter, bpc),
    hits: recortar(c.hits, manter, bpc),
    ...(c.tomadas ? { tomadas: c.tomadas.map((t) => recortarTomada(t, manter, bpc)) } : {}),
    ...(c.escolha ? { escolha: manter.map((k) => c.escolha![k]) } : {}),
    // o áudio original não acompanha o recorte
    voz: false,
  };
}

/** Novo projeto só com os compassos `manter` (índices a partir de 0). */
export function ficarComCompassos(p: Projeto, manter: number[]): Partial<Projeto> {
  const ks = [...new Set(manter)].sort((a, b) => a - b);
  if (!ks.length) return {};
  return {
    camadas: p.camadas.map((c) => recortarCamada(c, ks, p.compasso)),
    compassos: ks.length,
    trecho: null,
  };
}
