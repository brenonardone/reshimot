/**
 * Progressões de 4 compassos (jazz) por clima. Dado um acorde, acha os lugares das
 * progressões-modelo onde ele cabe (como ii, V, I, vi…) e calcula o tom.
 */
import { prng } from '../audio/dsp';
import { familia, grafar, lerCifra, lerNota, nomeCifra, BEMOIS, SUSTENIDOS, type Cifra } from './cifra';

export type Clima = 'alegre' | 'triste' | 'melancolico' | 'tenso' | 'suave' | 'resolvido';

export const CLIMAS: [Clima, string][] = [
  ['alegre', 'Alegre'],
  ['triste', 'Triste'],
  ['melancolico', 'Melancólico'],
  ['tenso', 'Tenso'],
  ['suave', 'Suave/bossa'],
  ['resolvido', 'Resolvido'],
];
export const nomeClima = (c: Clima) => CLIMAS.find((x) => x[0] === c)![1];

interface Slot {
  /** Grau como aparece na tela (ii7, V7, subV7, iiø7…). */
  grau: string;
  /** Número do grau (1–7), para grafar a raiz. */
  num: number;
  /** Semitons acima da tônica. */
  semi: number;
  /** Qualidade (texto lido por lerCifra). */
  q: string;
}

interface Modelo {
  nome: string;
  modo: 'maior' | 'menor';
  climas: Clima[];
  /** 4 compassos; cada um com 1 ou 2 acordes. */
  compassos: Slot[][];
}

const ESCALA_MAIOR = [0, 2, 4, 5, 7, 9, 11];
const ROMANOS = ['VII', 'VI', 'IV', 'V', 'III', 'II', 'I'];
const NUM: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };

/** S('bII7', '7') → grau bII (Ré♭ em Dó), qualidade 7. */
function S(grau: string, q: string): Slot {
  // subV7 = dominante substituta (trítono): bII7
  if (grau.startsWith('subV')) return { grau, num: 2, semi: 1, q };
  const m = /^([b#]?)([ivIV]+)/.exec(grau)!;
  const rom = ROMANOS.find((r) => m[2].toUpperCase() === r)!;
  const num = NUM[rom];
  const acc = m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0;
  return { grau, num, semi: (ESCALA_MAIOR[num - 1] + acc + 12) % 12, q };
}

/** Modelos (modo maior usa a escala maior como referência dos graus; no menor: i, iiø, bIII, iv, V, bVI, bVII). */
export const MODELOS: Modelo[] = [
  { nome: 'ii–V–I', modo: 'maior', climas: ['resolvido', 'alegre'], compassos: [[S('ii7', 'm7')], [S('V7', '7')], [S('Imaj7', 'maj7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Turnaround I–vi–ii–V', modo: 'maior', climas: ['alegre', 'resolvido'], compassos: [[S('Imaj7', 'maj7')], [S('vi7', 'm7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  { nome: 'iii–VI7–ii–V (dominantes secundárias)', modo: 'maior', climas: ['alegre', 'tenso'], compassos: [[S('iii7', 'm7')], [S('VI7', '7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  { nome: 'Substituição de trítono', modo: 'maior', climas: ['tenso', 'resolvido'], compassos: [[S('ii7', 'm7')], [S('subV7', '7')], [S('Imaj7', 'maj7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Empréstimo modal (iv menor)', modo: 'maior', climas: ['melancolico', 'suave'], compassos: [[S('Imaj7', 'maj7')], [S('IVmaj7', 'maj7')], [S('iv6', 'm6')], [S('Imaj7', 'maj7')]] },
  { nome: 'Backdoor (iv7–bVII7–I)', modo: 'maior', climas: ['melancolico', 'resolvido'], compassos: [[S('Imaj7', 'maj7')], [S('iv7', 'm7')], [S('bVII7', '7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Bossa (I–II7–ii–subV)', modo: 'maior', climas: ['suave', 'alegre'], compassos: [[S('Imaj7', 'maj7')], [S('II7', '7')], [S('ii7', 'm7')], [S('subV7', '7')]] },
  {
    nome: 'Cadência descendente (ciclo de quintas)',
    modo: 'maior',
    climas: ['melancolico', 'resolvido'],
    compassos: [[S('Imaj7', 'maj7')], [S('viiø7', 'm7b5'), S('III7', '7')], [S('vi7', 'm7'), S('II7', '7')], [S('ii7', 'm7'), S('V7', '7')]],
  },
  { nome: 'I–#i°–ii–V (cromático)', modo: 'maior', climas: ['alegre', 'tenso'], compassos: [[S('Imaj7', 'maj7')], [S('#io7', 'dim7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  { nome: 'iii–biii°–ii–V (cromático descendente)', modo: 'maior', climas: ['melancolico', 'tenso'], compassos: [[S('iii7', 'm7')], [S('biiio7', 'dim7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  { nome: 'Turnaround com trítonos', modo: 'maior', climas: ['tenso', 'alegre'], compassos: [[S('I6', '6')], [S('bIII7', '7')], [S('ii7', 'm7')], [S('subV7', '7')]] },
  { nome: 'I–IV–iii–vi (suave)', modo: 'maior', climas: ['suave', 'melancolico'], compassos: [[S('Imaj7', 'maj7')], [S('IVmaj7', 'maj7')], [S('iii7', 'm7')], [S('vi7', 'm7')]] },
  { nome: 'bVI–bVII–I (empréstimo)', modo: 'maior', climas: ['alegre', 'resolvido'], compassos: [[S('Imaj7', 'maj7')], [S('bVImaj7', 'maj7')], [S('bVII7', '7')], [S('Imaj7', 'maj7')]] },
  { nome: 'ii–V menor', modo: 'menor', climas: ['triste', 'tenso'], compassos: [[S('iiø7', 'm7b5')], [S('V7', '7(b9)')], [S('i7', 'm7')], [S('i6', 'm6')]] },
  { nome: 'i–iv–iiø–V menor', modo: 'menor', climas: ['triste', 'resolvido'], compassos: [[S('i7', 'm7')], [S('iv7', 'm7')], [S('iiø7', 'm7b5')], [S('V7', '7(b9)')]] },
  { nome: 'Clichê menor (linha descendente)', modo: 'menor', climas: ['melancolico', 'triste'], compassos: [[S('i', 'm')], [S('i(maj7)', 'm(maj7)')], [S('i7', 'm7')], [S('i6', 'm6')]] },
  { nome: 'Cadência andaluza (jazz)', modo: 'menor', climas: ['tenso', 'melancolico'], compassos: [[S('i7', 'm7')], [S('bVII7', '7')], [S('bVImaj7', 'maj7')], [S('V7', '7alt')]] },
  { nome: 'Trítono no menor', modo: 'menor', climas: ['tenso', 'triste'], compassos: [[S('iiø7', 'm7b5')], [S('subV7', '7')], [S('i7', 'm7')], [S('i7', 'm7')]] },
  { nome: 'Vamp dórico (i7–IV7)', modo: 'menor', climas: ['suave', 'melancolico'], compassos: [[S('i7', 'm7')], [S('IV7', '7')], [S('i7', 'm7')], [S('IV7', '7')]] },
  { nome: 'Menor que resolve no maior', modo: 'menor', climas: ['resolvido', 'alegre'], compassos: [[S('i7', 'm7')], [S('iv7', 'm7')], [S('V7', '7')], [S('Imaj7', 'maj7')]] },
  { nome: 'i–bVI–iiø–V', modo: 'menor', climas: ['triste', 'melancolico'], compassos: [[S('i7', 'm7')], [S('bVImaj7', 'maj7')], [S('iiø7', 'm7b5'), S('V7', '7(#5)')], [S('i7', 'm7')]] },
];

export interface AcordeProg {
  cifra: Cifra;
  nome: string;
  grau: string;
  /** Grau (1–7) e semitons acima da tônica, para trocar o tom. */
  num: number;
  semi: number;
  /** Em batidas, desde o início da progressão. */
  inicio: number;
  dur: number;
  /** O acorde escolhido pela pessoa. */
  destaque: boolean;
}

export interface Progressao {
  id: string;
  titulo: string;
  clima: Clima;
  modo: 'maior' | 'menor';
  tom: number;
  tomNome: string;
  acordes: AcordeProg[];
  /** Total em batidas (4 compassos de 4/4 = 16). */
  batidas: number;
}

const TONICA_MAIOR = BEMOIS.map((n, i) => (i === 6 ? 'Gb' : n));
const TONICA_MENOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

const simples = (nome: string) => !/##|bb|^(Cb|Fb|E#|B#)$/.test(nome);

function nomeTonica(pc: number, modo: 'maior' | 'menor', sugerida?: string): string {
  const padrao = (modo === 'maior' ? TONICA_MAIOR : TONICA_MENOR)[pc];
  if (sugerida && simples(sugerida) && sugerida.length <= 2) {
    const permitidas = modo === 'maior' ? ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'Gb'] : ['A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'Bb', 'F', 'C', 'G', 'D', 'Eb'];
    if (permitidas.includes(sugerida)) return sugerida;
  }
  return padrao;
}

/** Grafa a raiz pelo grau (bII de Dó = Db, não C#); se ficar estranha, usa a grafia comum do tom. */
function raizDoGrau(tonica: string, num: number, pc: number, bemois: boolean): string {
  const t = lerNota(tonica)!;
  const n = grafar(t.letra + num - 1, pc);
  return simples(n) ? n : (bemois ? BEMOIS : SUSTENIDOS)[pc];
}

const usaBemois = (tonica: string, modo: 'maior' | 'menor') =>
  tonica.includes('b') || (modo === 'maior' ? tonica === 'F' : ['C', 'D', 'G', 'F'].includes(tonica));

function montarAcorde(slot: Slot, tonica: string, tom: number, bemois: boolean, q = slot.q): Cifra {
  const pc = (tom + slot.semi) % 12;
  return lerCifra(raizDoGrau(tonica, slot.num, pc, bemois) + q)!;
}

/** Variações para "gerar outra": tensões e substituições (nunca no acorde escolhido). */
function variar(acs: { slot: Slot; q: string; destaque: boolean }[], rnd: () => number) {
  for (let i = 0; i < acs.length; i++) {
    const a = acs[i];
    if (a.destaque) continue;
    const prox = acs[i + 1] ?? acs[0];
    const vaiParaMenor = /^m|m7b5/.test(prox.q);
    if (a.q === '7') {
      const r = rnd();
      if (vaiParaMenor && r < 0.5) a.q = '7(b9)';
      else if (!vaiParaMenor && r < 0.25) a.q = '13';
      else if (!vaiParaMenor && r < 0.45) a.q = '9';
    } else if (a.q === 'maj7') {
      const r = rnd();
      if (r < 0.25) a.q = 'maj9';
      else if (r < 0.4) a.q = '6/9';
    } else if (a.q === 'm7' && rnd() < 0.3) a.q = 'm9';
  }
}

let contador = 0;

function construir(m: Modelo, iDestaque: number, c: Cifra, semente: number): Progressao {
  const slots = m.compassos.flatMap((comp, k) => comp.map((s, j) => ({ s, k, j, n: comp.length })));
  const alvo = slots[iDestaque];
  const tom = (((c.raiz - alvo.s.semi) % 12) + 12) % 12;
  // tônica grafada a partir da grafia do acorde escolhido (Eb como V → Ab maior)
  const sugerida = grafar(lerNota(c.raizNome)!.letra - (alvo.s.num - 1) + 7, tom);
  const tonica = nomeTonica(tom, m.modo, sugerida);
  const bemois = usaBemois(tonica, m.modo);
  const acs = slots.map((x, i) => ({ slot: x.s, q: x.s.q, destaque: i === iDestaque }));
  if (semente) variar(acs, prng(semente * 977 + iDestaque * 31 + m.nome.length));
  const acordes: AcordeProg[] = slots.map((x, i) => {
    const cifra = acs[i].destaque ? c : montarAcorde(x.s, tonica, tom, bemois, acs[i].q);
    const dur = 4 / x.n;
    return { cifra, nome: nomeCifra(cifra), grau: x.s.grau, num: x.s.num, semi: x.s.semi, inicio: x.k * 4 + x.j * dur, dur, destaque: acs[i].destaque };
  });
  return {
    id: `pr${++contador}`,
    titulo: m.nome,
    clima: m.climas[0],
    modo: m.modo,
    tom,
    tomNome: `${tonica} ${m.modo}`,
    acordes,
    batidas: 16,
  };
}

/**
 * Gera de 6 a 8 progressões de 4 compassos em que o acorde aparece.
 * `clima` filtra (com prioridade; se faltar, completa com outros climas). `semente` > 0 traz variações.
 */
export function gerarProgressoes(c: Cifra, clima: Clima | null = null, semente = 0, max = 8, min = 6): Progressao[] {
  const fam = familia(c);
  const rnd = prng(semente * 7919 + 17);
  const cands: { m: Modelo; i: number; nota: number }[] = [];
  for (const m of MODELOS) {
    const slots = m.compassos.flat();
    slots.forEach((s, i) => {
      const sq = lerCifra('C' + s.q)!;
      if (familia(sq) !== fam) return;
      // lugares que pedem uma qualidade exata (linha do clichê menor)
      if (sq.base === 'm(maj7)' && c.base !== 'm(maj7)') return;
      const combina = clima && m.climas.includes(clima) ? 2 : 0;
      cands.push({ m, i, nota: combina + (semente ? rnd() : 1 - MODELOS.indexOf(m) / 100) });
    });
  }
  cands.sort((a, b) => b.nota - a.nota);
  const out: Progressao[] = [];
  const vistos = new Set<string>();
  const usados = new Set<Modelo>();
  const chave = (p: Progressao) => p.acordes.map((a) => a.nome).join(' ');
  const tentar = (x: (typeof cands)[number], s: number) => {
    const p = construir(x.m, x.i, c, s);
    if (clima && x.m.climas.includes(clima)) p.clima = clima;
    const k = chave(p);
    if (vistos.has(k)) return false;
    vistos.add(k);
    out.push(p);
    usados.add(x.m);
    return true;
  };
  // 1º: um por modelo
  for (const x of cands) {
    if (out.length >= max) break;
    if (usados.has(x.m)) continue;
    tentar(x, semente);
  }
  // poucos modelos para esse tipo de acorde: completa com variações
  for (let extra = 1; out.length < min && extra <= 6; extra++) for (const x of cands) if (out.length < min) tentar(x, semente * 13 + extra);
  return out;
}

/** Troca o tom da progressão (o acorde escolhido vai junto). */
export function transporProgressao(p: Progressao, semitons: number): Progressao {
  if (!semitons) return p;
  const tom = (((p.tom + semitons) % 12) + 12) % 12;
  const tonica = nomeTonica(tom, p.modo);
  const bemois = usaBemois(tonica, p.modo);
  const acordes = p.acordes.map((a) => {
    const pc = (tom + a.semi) % 12;
    const raizNome = raizDoGrau(tonica, a.num, pc, bemois);
    const cifra: Cifra = { ...a.cifra, raiz: pc, raizNome };
    if (a.cifra.baixo) {
      const b = (((a.cifra.baixo.pc + semitons) % 12) + 12) % 12;
      cifra.baixo = { pc: b, nome: (bemois ? BEMOIS : SUSTENIDOS)[b] };
    }
    return { ...a, cifra, nome: nomeCifra(cifra) };
  });
  return { ...p, tom, tomNome: `${tonica} ${p.modo}`, acordes };
}
