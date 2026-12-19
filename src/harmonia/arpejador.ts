/**
 * Arpejador: transforma acordes (um só ou a progressão inteira) em notas, conforme o padrão,
 * a divisão, as oitavas, o gate, o swing e a força.
 */
import { prng } from '../audio/dsp';
import { aplicarSwing } from '../midi/render';
import { notasDoAcorde, type Cifra } from './cifra';

export type Padrao = 'subindo' | 'descendo' | 'sobeDesce' | 'aleatorio' | '1357' | '1537' | 'repetidas';
export type Divisao = '1/4' | '1/8' | '1/16' | '1/8T' | '1/16T';

export const PADROES: [Padrao, string][] = [
  ['subindo', 'Subindo'],
  ['descendo', 'Descendo'],
  ['sobeDesce', 'Sobe-desce'],
  ['aleatorio', 'Aleatório'],
  ['1357', '1-3-5-7'],
  ['1537', '1-5-3-7'],
  ['repetidas', 'Notas repetidas'],
];

export const DIVISOES: [Divisao, string, number][] = [
  ['1/4', '1/4', 1],
  ['1/8', '1/8', 0.5],
  ['1/16', '1/16', 0.25],
  ['1/8T', '1/8 tercina', 1 / 3],
  ['1/16T', '1/16 tercina', 1 / 6],
];

export interface OpcoesArp {
  padrao: Padrao;
  divisao: Divisao;
  /** 1 a 4. */
  oitavas: number;
  /** Fração da divisão que a nota soa (0.1–1). */
  gate: number;
  /** Velocity base (1–127). */
  forca: number;
  /** 50 = reto … 75. */
  swing: number;
  semente?: number;
}

export interface NotaArp {
  pitch: number;
  /** Batidas. */
  start: number;
  dur: number;
  velocity: number;
}

export interface TrechoArp {
  cifra: Cifra;
  inicio: number;
  dur: number;
}

/** Raiz por volta do Dó central (55–66), para o arpejo soar na região média. */
const raizMedia = (pc: number) => 55 + ((((pc - 55) % 12) + 12) % 12);

/** Notas do arpejo em ordem crescente, nas oitavas pedidas. */
function escada(c: Cifra, oitavas: number): number[] {
  const r = raizMedia(c.raiz);
  const tons = notasDoAcorde(c).map((t) => t.semi % 12);
  const base = [...new Set(tons)].sort((a, b) => a - b).map((s) => r + s);
  const out: number[] = [];
  for (let o = 0; o < oitavas; o++) for (const n of base) out.push(n + 12 * o);
  return out;
}

/** 1-3-5-7 ou 1-5-3-7: cada nota acima da anterior, repetindo por oitava. */
function porGraus(c: Cifra, oitavas: number, ordem: number[]): number[] {
  const tons = notasDoAcorde(c);
  const pick = (alvos: string[]) => tons.find((t) => alvos.includes(t.grau));
  const graus = [
    pick(['1'])!,
    pick(['3', 'b3', '4', '2']) ?? pick(['1'])!,
    pick(['5', 'b5', '#5']) ?? pick(['1'])!,
    pick(['7', 'b7', 'bb7', '6']) ?? { semi: 12, grau: '8' },
  ];
  const r = raizMedia(c.raiz);
  const out: number[] = [];
  let ant = -Infinity;
  for (let o = 0; o < oitavas; o++) {
    for (const i of ordem) {
      let n = r + (graus[i].semi % 12) + 12 * o;
      while (n <= ant) n += 12;
      out.push(n);
      ant = n;
    }
  }
  return out;
}

/** Sequência de notas que se repete ao longo do acorde. */
export function sequencia(c: Cifra, op: Pick<OpcoesArp, 'padrao' | 'oitavas'>): number[] {
  const oit = Math.max(1, Math.min(4, Math.round(op.oitavas)));
  const sobe = escada(c, oit);
  switch (op.padrao) {
    case 'subindo':
    case 'aleatorio':
      return sobe;
    case 'descendo':
      return [...sobe].reverse();
    case 'sobeDesce':
      return sobe.length > 2 ? [...sobe, ...sobe.slice(1, -1).reverse()] : sobe;
    case '1357':
      return porGraus(c, oit, [0, 1, 2, 3]);
    case '1537':
      return porGraus(c, oit, [0, 2, 1, 3]);
    case 'repetidas':
      return sobe.flatMap((n) => [n, n]);
  }
}

export const passoDe = (d: Divisao) => DIVISOES.find((x) => x[0] === d)![2];

/** Arpeja os trechos. O padrão recomeça a cada acorde. Tempos em batidas. */
export function arpejar(trechos: TrechoArp[], op: OpcoesArp): NotaArp[] {
  const passo = passoDe(op.divisao);
  const tercina = op.divisao.endsWith('T');
  const grade: 8 | 16 = op.divisao === '1/16' ? 16 : 8;
  const rnd = prng(op.semente ?? 1);
  const out: NotaArp[] = [];
  for (const t of trechos) {
    const seq = sequencia(t.cifra, op);
    if (!seq.length) continue;
    const n = Math.max(1, Math.round(t.dur / passo));
    for (let i = 0; i < n; i++) {
      const pitch = op.padrao === 'aleatorio' ? seq[Math.floor(rnd() * seq.length)] : seq[i % seq.length];
      const ini = t.inicio + i * passo;
      const fim = ini + passo * Math.max(0.05, Math.min(1, op.gate));
      // swing só nas divisões retas (tercina já é "suingada")
      const a = tercina ? ini : aplicarSwing(ini, op.swing, grade);
      const b = tercina ? fim : aplicarSwing(fim, op.swing, grade);
      // acento leve no tempo forte
      const noTempo = Math.abs(ini - Math.round(ini)) < 1e-6;
      out.push({ pitch, start: a, dur: Math.max(0.02, b - a), velocity: Math.max(1, Math.min(127, Math.round(op.forca + (noTempo ? 8 : 0)))) });
    }
  }
  return out;
}
