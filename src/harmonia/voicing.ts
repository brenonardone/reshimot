/**
 * Voicings: como as notas do acorde ficam no teclado. Baixo na região grave e
 * mão direita fechada; entre acordes, condução de vozes (cada voz anda o mínimo).
 */
import { notasDoAcorde, type Cifra } from './cifra';

export interface Voicing {
  baixo: number;
  mao: number[];
}

/** Notas da mão direita, por prioridade: 3ª/4ª, 7ª/6ª, tensões, 5ª, raiz. Até 4 notas. */
export function tonsDaMao(c: Cifra): number[] {
  const tons = notasDoAcorde(c);
  const prio = (g: string) => {
    if (/^(b?3|4|2)$/.test(g)) return 0;
    if (/^(b?b?7|6)$/.test(g)) return 1;
    if (/^(b5|#5)$/.test(g)) return 2;
    if (/9|11|13/.test(g)) return 3;
    if (g === '5') return 4;
    return 5; // raiz
  };
  const ord = [...tons].sort((a, b) => prio(a.grau) - prio(b.grau));
  const n = tons.length <= 3 ? 3 : 4;
  return ord.slice(0, n).map((t) => (c.raiz + t.semi) % 12);
}

const LO = 52;
const HI = 79;

/** Todas as posições fechadas (inversões) do conjunto de classes de altura dentro da região. */
function candidatos(pcs: number[]): number[][] {
  const ord = [...new Set(pcs)].sort((a, b) => a - b);
  const out: number[][] = [];
  for (let r = 0; r < ord.length; r++) {
    const rot = [...ord.slice(r), ...ord.slice(0, r)];
    for (let oit = 3; oit <= 6; oit++) {
      const v: number[] = [];
      let ant = -Infinity;
      for (const pc of rot) {
        let n = oit * 12 + pc;
        while (n <= ant) n += 12;
        v.push(n);
        ant = n;
      }
      if (v[0] >= LO && v[v.length - 1] <= HI) out.push(v);
    }
  }
  return out;
}

/** Quanto as vozes andam de um voicing para o outro. */
function distancia(a: number[], b: number[]): number {
  // cada nota de b vai para a nota mais próxima de a (e vice-versa), para tamanhos diferentes
  const d = (x: number[], y: number[]) => x.reduce((s, n) => s + Math.min(...y.map((m) => Math.abs(m - n))), 0);
  return d(a, b) + d(b, a) + Math.abs(a[0] - b[0]) * 0.5;
}

/** Baixo entre Mi1 e Ré#2 (MIDI 40–51). */
const baixoDe = (c: Cifra) => 40 + ((((c.baixo?.pc ?? c.raiz) - 40) % 12) + 12) % 12;

/**
 * Voicings de uma sequência de acordes. `inversao` escolhe a posição do 1º acorde
 * (0 = a mais grave); os seguintes seguem por condução de vozes suave.
 */
export function conduzir(acordes: Cifra[], inversao = 0): Voicing[] {
  const out: Voicing[] = [];
  let ant: number[] | null = null;
  for (const c of acordes) {
    const cand = candidatos(tonsDaMao(c));
    let v: number[];
    if (!cand.length) v = tonsDaMao(c).map((pc) => 60 + pc);
    else if (!ant) {
      const ord = cand.sort((a, b) => a[0] - b[0]).filter((x) => x[0] >= 55 && x[0] <= 72);
      const lista = ord.length ? ord : cand;
      v = lista[((inversao % lista.length) + lista.length) % lista.length];
    } else {
      const a: number[] = ant;
      v = cand.reduce((m, x) => (distancia(a, x) < distancia(a, m) ? x : m), cand[0]);
    }
    out.push({ baixo: baixoDe(c), mao: v });
    ant = v;
  }
  return out;
}

/** Quantas posições diferentes o 1º acorde tem (para o botão "trocar inversão"). */
export function numInversoes(c: Cifra): number {
  return Math.max(1, candidatos(tonsDaMao(c)).filter((x) => x[0] >= 55 && x[0] <= 72).length);
}
