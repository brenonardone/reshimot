/**
 * Progressões de 4 compassos no estilo de artistas de jazz, bossa e smooth jazz. Dado um acorde, acha os lugares das
 * progressões-modelo onde ele cabe (como ii, V, I, vi…) e calcula o tom.
 */
import { prng } from '../audio/dsp';
import { familia, grafar, lerCifra, lerNota, nomeCifra, BEMOIS, SUSTENIDOS, type Cifra } from './cifra';

export type Genero = 'Jazz' | 'Bossa' | 'Smooth jazz';

export interface Estilo {
  id: string;
  nome: string;
  genero: Genero;
  /** Características, em uma linha. */
  descricao: string;
  /** Jeito de tocar: aplicado ao escolher o artista (dá para mudar depois). */
  feel: { bpm: number; swing: number; ritmo: 'longo' | 'charleston' | 'bossa'; som: 'piano' | 'piano-eletrico' };
}

export const ESTILOS: Estilo[] = [
  { id: 'coltrane', nome: 'John Coltrane', genero: 'Jazz', descricao: 'Ciclos de terças maiores (Giant Steps), ii–V em cadeia e vamps modais.', feel: { bpm: 200, swing: 62, ritmo: 'charleston', som: 'piano' } },
  { id: 'evans', nome: 'Bill Evans', genero: 'Jazz', descricao: 'Lírico: dominantes secundárias, iv menor emprestado e linhas cromáticas.', feel: { bpm: 76, swing: 58, ritmo: 'longo', som: 'piano' } },
  { id: 'miles', nome: 'Miles Davis', genero: 'Jazz', descricao: 'Modal (So What), ii–V descendo em tons (Tune Up) e cor espanhola.', feel: { bpm: 132, swing: 62, ritmo: 'longo', som: 'piano' } },
  { id: 'monk', nome: 'Thelonious Monk', genero: 'Jazz', descricao: 'Dominantes cromáticas e trítonos por toda parte; ângulos inesperados.', feel: { bpm: 112, swing: 64, ritmo: 'charleston', som: 'piano' } },
  { id: 'parker', nome: 'Charlie Parker', genero: 'Jazz', descricao: 'Bebop: ii–V rápidos, turnarounds e cadências descendentes.', feel: { bpm: 210, swing: 64, ritmo: 'charleston', som: 'piano' } },
  { id: 'ellington', nome: 'Duke Ellington', genero: 'Jazz', descricao: 'Swing clássico: ii–V subindo, II7(#11) e passagens com diminutos.', feel: { bpm: 140, swing: 64, ritmo: 'charleston', som: 'piano' } },
  { id: 'chet', nome: 'Chet Baker', genero: 'Jazz', descricao: 'Baladas em menor: clichê descendente e ii–V menor.', feel: { bpm: 68, swing: 58, ritmo: 'longo', som: 'piano' } },
  { id: 'herbie', nome: 'Herbie Hancock', genero: 'Jazz', descricao: 'Acordes sus (Maiden Voyage), vamps dóricos e funk-jazz.', feel: { bpm: 112, swing: 54, ritmo: 'longo', som: 'piano-eletrico' } },
  { id: 'jobim', nome: 'Tom Jobim', genero: 'Bossa', descricao: 'Bossa nova: II7 de passagem, diminutos e iv menor que voltam ao maior.', feel: { bpm: 128, swing: 50, ritmo: 'bossa', som: 'piano' } },
  { id: 'benson', nome: 'George Benson', genero: 'Smooth jazz', descricao: 'Groove suave: IVmaj7–iii–ii com V sus, sem tensão forte.', feel: { bpm: 96, swing: 54, ritmo: 'longo', som: 'piano-eletrico' } },
  { id: 'grover', nome: 'Grover Washington Jr.', genero: 'Smooth jazz', descricao: 'Menor com bVImaj7 e V7(#9) (Just the Two of Us).', feel: { bpm: 92, swing: 54, ritmo: 'longo', som: 'piano-eletrico' } },
  { id: 'bobjames', nome: 'Bob James', genero: 'Smooth jazz', descricao: 'Empréstimos (bVI–bVII–I) e cadências abertas com sus.', feel: { bpm: 98, swing: 52, ritmo: 'longo', som: 'piano-eletrico' } },
];
export const GENEROS: Genero[] = ['Jazz', 'Bossa', 'Smooth jazz'];
export const estiloDe = (id: string) => ESTILOS.find((x) => x.id === id) ?? ESTILOS[0];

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
  /** Artistas em cujo estilo a progressão é típica (o 1º é o principal). */
  estilos: string[];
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
  // ── Charlie Parker / bebop
  { nome: 'ii–V–I', modo: 'maior', estilos: ['parker', 'evans'], compassos: [[S('ii7', 'm7')], [S('V7', '7')], [S('Imaj7', 'maj7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Turnaround I–vi–ii–V (rhythm changes)', modo: 'maior', estilos: ['parker', 'ellington'], compassos: [[S('Imaj7', 'maj7')], [S('vi7', 'm7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  {
    nome: 'Cadência descendente (ciclo de quintas)',
    modo: 'maior',
    estilos: ['parker', 'evans'],
    compassos: [[S('Imaj7', 'maj7')], [S('viiø7', 'm7b5'), S('III7', '7')], [S('vi7', 'm7'), S('II7', '7')], [S('ii7', 'm7'), S('V7', '7')]],
  },
  { nome: 'Blues for Alice (ii–V em cadeia)', modo: 'maior', estilos: ['parker'], compassos: [[S('Imaj7', 'maj7')], [S('viiø7', 'm7b5'), S('III7', '7(b9)')], [S('vi7', 'm7'), S('II7', '7')], [S('v7', 'm7'), S('I7', '7')]] },
  // ── John Coltrane
  { nome: 'Giant Steps (ciclo de terças)', modo: 'maior', estilos: ['coltrane'], compassos: [[S('Imaj7', 'maj7'), S('bIII7', '7')], [S('bVImaj7', 'maj7'), S('VII7', '7')], [S('IIImaj7', 'maj7')], [S('bvii7', 'm7'), S('bIII7', '7')]] },
  { nome: 'Coltrane changes (ii–V–I por terças)', modo: 'maior', estilos: ['coltrane'], compassos: [[S('ii7', 'm7'), S('bIII7', '7')], [S('bVImaj7', 'maj7'), S('VII7', '7')], [S('IIImaj7', 'maj7'), S('V7', '7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Impressions (dórico, meio tom acima)', modo: 'menor', estilos: ['coltrane', 'miles'], compassos: [[S('i7', 'm7')], [S('i7', 'm7')], [S('bii7', 'm7')], [S('bii7', 'm7')]] },
  // ── Miles Davis
  { nome: 'So What (modal)', modo: 'menor', estilos: ['miles'], compassos: [[S('i7', 'm7')], [S('i7', 'm7')], [S('i7', 'm7')], [S('bii7', 'm7')]] },
  { nome: 'Tune Up (ii–V–I descendo em tons)', modo: 'maior', estilos: ['miles'], compassos: [[S('iii7', 'm7'), S('VI7', '7')], [S('IImaj7', 'maj7')], [S('ii7', 'm7'), S('V7', '7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Cadência andaluza (Sketches of Spain)', modo: 'menor', estilos: ['miles'], compassos: [[S('i7', 'm7')], [S('bVII7', '7')], [S('bVImaj7', 'maj7')], [S('V7', '7alt')]] },
  { nome: 'Solar (menor que vira maior)', modo: 'menor', estilos: ['miles'], compassos: [[S('i(maj7)', 'm(maj7)')], [S('v7', 'm7'), S('I7', '7')], [S('IVmaj7', 'maj7')], [S('iv7', 'm7'), S('bVII7', '7')]] },
  // ── Thelonious Monk
  { nome: 'Well You Needn\'t (dominante cromática)', modo: 'maior', estilos: ['monk'], compassos: [[S('I7', '7'), S('bII7', '7')], [S('I7', '7'), S('bII7', '7')], [S('ii7', 'm7'), S('subV7', '7')], [S('I6', '6')]] },
  { nome: '\'Round Midnight (menor)', modo: 'menor', estilos: ['monk'], compassos: [[S('i', 'm'), S('viø7', 'm7b5')], [S('iiø7', 'm7b5'), S('V7', '7(b9)')], [S('i7', 'm7'), S('IV7', '7')], [S('v7', 'm7'), S('I7', '7')]] },
  { nome: 'Substituição de trítono', modo: 'maior', estilos: ['monk', 'parker'], compassos: [[S('ii7', 'm7')], [S('subV7', '7')], [S('Imaj7', 'maj7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Turnaround com trítonos', modo: 'maior', estilos: ['monk', 'coltrane'], compassos: [[S('I6', '6')], [S('bIII7', '7')], [S('ii7', 'm7')], [S('subV7', '7')]] },
  { nome: 'Trítono no menor', modo: 'menor', estilos: ['monk'], compassos: [[S('iiø7', 'm7b5')], [S('subV7', '7')], [S('i7', 'm7')], [S('i7', 'm7')]] },
  // ── Duke Ellington
  { nome: 'Satin Doll (ii–V subindo)', modo: 'maior', estilos: ['ellington'], compassos: [[S('ii7', 'm7'), S('V7', '7')], [S('iii7', 'm7'), S('VI7', '7')], [S('vi7', 'm7'), S('II7', '7')], [S('bvi7', 'm7'), S('subV7', '7')]] },
  { nome: 'A Train (II7 com #11)', modo: 'maior', estilos: ['ellington'], compassos: [[S('I6', '6')], [S('II7', '7(#11)')], [S('ii7', 'm7'), S('V7', '7')], [S('I6', '6')]] },
  { nome: 'I–#i°–ii–V (cromático)', modo: 'maior', estilos: ['ellington', 'parker'], compassos: [[S('Imaj7', 'maj7')], [S('#io7', 'dim7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  // ── Bill Evans
  { nome: 'iii–VI7–ii–V (dominantes secundárias)', modo: 'maior', estilos: ['evans', 'parker'], compassos: [[S('iii7', 'm7')], [S('VI7', '7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  { nome: 'Waltz for Debby (I–VI7–ii–V)', modo: 'maior', estilos: ['evans'], compassos: [[S('Imaj7', 'maj7'), S('VI7', '7(b9)')], [S('ii7', 'm7'), S('V7', '7(b9)')], [S('iii7', 'm7'), S('VI7', '7')], [S('ii7', 'm7'), S('V7', '7')]] },
  { nome: 'Blue in Green (menor)', modo: 'menor', estilos: ['evans', 'miles'], compassos: [[S('iv6', 'm6')], [S('V7', '7(#9)')], [S('i7', 'm7')], [S('V7', '7alt')]] },
  { nome: 'Empréstimo modal (iv menor)', modo: 'maior', estilos: ['evans', 'bobjames'], compassos: [[S('Imaj7', 'maj7')], [S('IVmaj7', 'maj7')], [S('iv6', 'm6')], [S('Imaj7', 'maj7')]] },
  { nome: 'Backdoor (iv7–bVII7–I)', modo: 'maior', estilos: ['evans', 'benson'], compassos: [[S('Imaj7', 'maj7')], [S('iv7', 'm7')], [S('bVII7', '7')], [S('Imaj7', 'maj7')]] },
  { nome: 'iii–biii°–ii–V (cromático descendente)', modo: 'maior', estilos: ['evans'], compassos: [[S('iii7', 'm7')], [S('biiio7', 'dim7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  // ── Chet Baker
  { nome: 'My Funny Valentine (clichê menor)', modo: 'menor', estilos: ['chet'], compassos: [[S('i', 'm')], [S('i(maj7)', 'm(maj7)')], [S('i7', 'm7')], [S('i6', 'm6')]] },
  { nome: 'ii–V menor', modo: 'menor', estilos: ['chet', 'monk'], compassos: [[S('iiø7', 'm7b5')], [S('V7', '7(b9)')], [S('i7', 'm7')], [S('i6', 'm6')]] },
  { nome: 'i–iv–iiø–V menor', modo: 'menor', estilos: ['chet'], compassos: [[S('i7', 'm7')], [S('iv7', 'm7')], [S('iiø7', 'm7b5')], [S('V7', '7(b9)')]] },
  { nome: 'i–bVI–iiø–V', modo: 'menor', estilos: ['chet', 'evans'], compassos: [[S('i7', 'm7')], [S('bVImaj7', 'maj7')], [S('iiø7', 'm7b5'), S('V7', '7(#5)')], [S('i7', 'm7')]] },
  // ── Herbie Hancock
  { nome: 'Maiden Voyage (acordes sus)', modo: 'maior', estilos: ['herbie'], compassos: [[S('I7sus4', '7sus4')], [S('I7sus4', '7sus4')], [S('bIII7sus4', '7sus4')], [S('bIII7sus4', '7sus4')]] },
  { nome: 'Cantaloupe Island (vamp)', modo: 'menor', estilos: ['herbie'], compassos: [[S('i7', 'm7')], [S('bVI7', '7')], [S('vi7', 'm7')], [S('i7', 'm7')]] },
  { nome: 'Vamp dórico (i7–IV7)', modo: 'menor', estilos: ['herbie', 'grover'], compassos: [[S('i7', 'm7')], [S('IV7', '7')], [S('i7', 'm7')], [S('IV7', '7')]] },
  // ── Tom Jobim
  { nome: 'Garota de Ipanema (I–II7–ii–subV)', modo: 'maior', estilos: ['jobim'], compassos: [[S('Imaj7', 'maj7')], [S('II7', '7')], [S('ii7', 'm7')], [S('subV7', '7')]] },
  { nome: 'Wave (diminuto e iv menor)', modo: 'maior', estilos: ['jobim'], compassos: [[S('Imaj7', 'maj7'), S('bVIo7', 'dim7')], [S('v7', 'm7'), S('I7', '7(b9)')], [S('IVmaj7', 'maj7'), S('iv6', 'm6')], [S('III7', '7'), S('VI7', '7(b9)')]] },
  { nome: 'Corcovado (II7–bIII°)', modo: 'maior', estilos: ['jobim'], compassos: [[S('II7', '7')], [S('biiio7', 'dim7')], [S('ii7', 'm7')], [S('V7', '7')]] },
  { nome: 'Menor que resolve no maior', modo: 'menor', estilos: ['jobim'], compassos: [[S('i7', 'm7')], [S('iv7', 'm7')], [S('V7', '7')], [S('Imaj7', 'maj7')]] },
  // ── Smooth jazz
  { nome: 'Breezin\' (IVmaj7–iii–ii–V sus)', modo: 'maior', estilos: ['benson'], compassos: [[S('IVmaj7', 'maj7')], [S('iii7', 'm7')], [S('ii7', 'm7'), S('V7sus4', '7sus4')], [S('Imaj7', 'maj7')]] },
  { nome: 'I–IV–iii–vi (suave)', modo: 'maior', estilos: ['benson', 'bobjames'], compassos: [[S('Imaj7', 'maj7')], [S('IVmaj7', 'maj7')], [S('iii7', 'm7')], [S('vi7', 'm7')]] },
  { nome: 'Just the Two of Us (bVImaj7–V7#9–i)', modo: 'menor', estilos: ['grover'], compassos: [[S('bVImaj7', 'maj7')], [S('V7', '7(#9)')], [S('i7', 'm7')], [S('bvii7', 'm7'), S('bIII7', '7')]] },
  { nome: 'Winelight (ii–iii–IV–V sus)', modo: 'maior', estilos: ['grover', 'benson'], compassos: [[S('ii7', 'm7')], [S('iii7', 'm7')], [S('IVmaj7', 'maj7')], [S('V7sus4', '7sus4')]] },
  { nome: 'bVI–bVII–I (empréstimo)', modo: 'maior', estilos: ['bobjames', 'grover'], compassos: [[S('Imaj7', 'maj7')], [S('bVImaj7', 'maj7')], [S('bVII7', '7')], [S('Imaj7', 'maj7')]] },
  { nome: 'Turnaround suave (I–vi–IV–V sus)', modo: 'maior', estilos: ['bobjames'], compassos: [[S('Imaj7', 'maj7')], [S('vi7', 'm7')], [S('IVmaj7', 'maj7')], [S('V7sus4', '7sus4')]] },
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
  /** Artista (id em ESTILOS). */
  estilo: string;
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
    estilo: m.estilos[0],
    modo: m.modo,
    tom,
    tomNome: `${tonica} ${m.modo}`,
    acordes,
    batidas: 16,
  };
}

/**
 * Gera de 6 a 8 progressões de 4 compassos em que o acorde aparece.
 * `estilo` (artista) vem primeiro; se ele não tiver progressões para esse tipo de acorde,
 * completa com as de outros artistas. `semente` > 0 traz variações.
 */
export function gerarProgressoes(c: Cifra, estilo: string | null = null, semente = 0, max = 8, min = 6): Progressao[] {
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
      const combina = estilo && m.estilos.includes(estilo) ? 2 : 0;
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
    if (estilo && x.m.estilos.includes(estilo)) p.estilo = estilo;
    const k = chave(p);
    if (vistos.has(k)) return false;
    vistos.add(k);
    out.push(p);
    usados.add(x.m);
    return true;
  };
  // 1º: as do artista escolhido; depois um modelo de cada artista (variedade); depois o resto
  const artistas = new Set<string>();
  const passos: ((x: (typeof cands)[number]) => boolean)[] = [
    (x) => !!estilo && x.m.estilos.includes(estilo),
    (x) => !artistas.has(x.m.estilos[0]),
    () => true,
  ];
  for (const ok of passos) {
    for (const x of cands) {
      if (out.length >= max) break;
      if (usados.has(x.m) || !ok(x)) continue;
      if (tentar(x, semente)) artistas.add(x.m.estilos[0]);
    }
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
