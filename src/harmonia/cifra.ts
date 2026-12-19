/**
 * Teoria de acordes: lê cifras escritas de vários jeitos ("Eb7m 5+", "Ebm7#5", "Ebm7(#5)", "Eb-7(#5)")
 * e normaliza para um formato único: RAIZ + QUALIDADE + (ALTERAÇÕES) [/BAIXO], ex.: "Ebm7(#5)".
 */

export type Base =
  | '' | 'm' | 'dim' | 'aug' | 'sus2' | 'sus4' | '5'
  | '6' | 'm6' | 'maj7' | '7' | 'm7' | 'm7b5' | 'dim7' | 'm(maj7)' | '7sus4' | '7alt';

/** Tensões e alterações, na ordem em que aparecem no nome. */
export const TENSOES = ['b5', '#5', 'b9', '9', '#9', '11', '#11', 'b13', '13'] as const;
export type Tensao = (typeof TENSOES)[number];

export interface Cifra {
  /** Classe de altura da raiz (0 = Dó). */
  raiz: number;
  /** Raiz como foi escrita/grafada (C, Eb, F#…). */
  raizNome: string;
  base: Base;
  tensoes: Tensao[];
  baixo?: { pc: number; nome: string };
}

const LETRAS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const PC_LETRA = [0, 2, 4, 5, 7, 9, 11];

/** Lê "Eb", "F#", "Bbb", "C♯" → classe de altura e grafia. */
export function lerNota(s: string): { pc: number; nome: string; letra: number; resto: string } | null {
  const m = /^([A-Ga-g])([#♯b♭]*)/.exec(s);
  if (!m) return null;
  const letra = LETRAS.indexOf(m[1].toUpperCase());
  const acc = m[2].replace(/♯/g, '#').replace(/♭/g, 'b');
  const desvio = [...acc].reduce((a, c) => a + (c === '#' ? 1 : -1), 0);
  return { pc: (((PC_LETRA[letra] + desvio) % 12) + 12) % 12, nome: LETRAS[letra] + acc, letra, resto: s.slice(m[0].length) };
}

/** Escreve a nota de classe `pc` com a letra `letra` (0 = C): C, C#, Cb, C##… */
export function grafar(letra: number, pc: number): string {
  let d = (((pc - PC_LETRA[letra % 7]) % 12) + 12) % 12;
  if (d > 6) d -= 12;
  return LETRAS[letra % 7] + (d > 0 ? '#'.repeat(d) : 'b'.repeat(-d));
}

interface Marcas {
  menor: boolean;
  maior7: boolean;
  setima: boolean;
  sexta: boolean;
  dim: boolean;
  meioDim: boolean;
  aum: boolean;
  sus?: 2 | 4;
  alt: boolean;
  quinta: boolean;
  add: Set<Tensao>;
  t: Set<Tensao>;
}

/**
 * Lê uma cifra em texto livre. Devolve null se não entender.
 * Convenções aceitas: m/min/mi/- (menor), 7M/M7/maj7/Δ/7+ (sétima maior), 7m (= m7),
 * °/dim, ø (meio-diminuto), +/aug, 5+/#5, 5-/b5, 9-/b9, 9+/#9, 11+/#11, 13-/b13, sus, alt, add9, /baixo.
 */
export function lerCifra(texto: string): Cifra | null {
  let s = texto.trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[–—−]/g, '-');
  if (!s) return null;
  // baixo: a última "/X" com X sendo uma nota (não confundir com 6/9)
  let baixo: Cifra['baixo'];
  const mb = /\/\s*([A-Ga-g][#b]*)\s*$/.exec(s);
  if (mb) {
    const n = lerNota(mb[1]);
    if (n) {
      baixo = { pc: n.pc, nome: n.nome };
      s = s.slice(0, mb.index);
    }
  }
  const raiz = lerNota(s);
  if (!raiz) return null;
  let r = raiz.resto;
  const k: Marcas = { menor: false, maior7: false, setima: false, sexta: false, dim: false, meioDim: false, aum: false, alt: false, quinta: false, add: new Set(), t: new Set() };
  let inicio = true; // ainda no começo da qualidade ("-7" = menor; "7-9" = b9)
  const sinal = (c: string) => (c === '#' || c === '+' ? '#' : c === 'b' || c === '-' ? 'b' : '');
  const tensao = (num: string, sn: string) => {
    if (num === '5') {
      if (sn) k.t.add(`${sn}5` as Tensao);
      else k.quinta = true;
    } else if (num === '6') {
      k.sexta = true;
      if (sn === 'b') k.t.add('b13');
    } else if (num === '7') {
      if (sn === '#') k.maior7 = true;
      k.setima = true;
    } else {
      const v = `${sn}${num}` as Tensao;
      if ((TENSOES as readonly string[]).includes(v)) k.t.add(v);
    }
  };
  while (r.length) {
    let m: RegExpExecArray | null;
    if (/^[\s(),.]/.test(r)) {
      r = r.slice(1);
      continue;
    }
    if ((m = /^(maj|Maj|MAJ|ma|Ma|M|Δ|∆)(?![a-z])/.exec(r)) || (m = /^(maj|Maj|ma)/.exec(r))) {
      k.maior7 = true;
      r = r.slice(m[0].length);
      if (/^7/.test(r)) {
        k.setima = true;
        r = r.slice(1);
      }
      inicio = false;
      continue;
    }
    if ((m = /^7\s*\+(?!\s*\d)/.exec(r)) || (m = /^7M/.exec(r))) {
      // "7+" e "7M" (cifra brasileira) = sétima maior
      k.setima = true;
      k.maior7 = true;
      r = r.slice(m[0].length);
      inicio = false;
      continue;
    }
    if ((m = /^(ø|Ø|m7b5|m7\(b5\)|-7b5)/.exec(r))) {
      k.meioDim = true;
      r = r.slice(m[0].length);
      if (/^7/.test(r)) r = r.slice(1);
      inicio = false;
      continue;
    }
    if ((m = /^(dim|°|º|o(?=7|$|\s|\())/.exec(r))) {
      k.dim = true;
      r = r.slice(m[0].length);
      inicio = false;
      continue;
    }
    if ((m = /^(aug|\+(?![\d]))/.exec(r)) && !/^\+\s*\d/.test(r)) {
      k.aum = true;
      r = r.slice(m[0].length);
      inicio = false;
      continue;
    }
    if ((m = /^sus\s*([24])?/.exec(r))) {
      k.sus = m[1] === '2' ? 2 : 4;
      r = r.slice(m[0].length);
      inicio = false;
      continue;
    }
    if ((m = /^alt/.exec(r))) {
      k.alt = true;
      k.setima = true;
      r = r.slice(m[0].length);
      continue;
    }
    if ((m = /^add\s*([#b+-]?)(9|11|13|2|4|6)/.exec(r))) {
      const num = m[2] === '2' ? '9' : m[2] === '4' ? '11' : m[2] === '6' ? '13' : m[2];
      k.add.add(`${sinal(m[1])}${num}` as Tensao);
      r = r.slice(m[0].length);
      continue;
    }
    if ((m = /^(min|mi|m)(?!aj)/.exec(r))) {
      k.menor = true;
      r = r.slice(m[0].length);
      inicio = false;
      continue;
    }
    if (inicio && (m = /^-(?=\d|$|\s|\()/.exec(r)) && !/^-\s*(5|9|11|13)/.test(r)) {
      k.menor = true;
      r = r.slice(1);
      inicio = false;
      continue;
    }
    // número com sinal antes (#5, b9, +5, -9) ou depois (5+, 9-, 11+)
    if ((m = /^([#b+-]?)\s*(13|11|9|7|6|5|4|2)(\s*[+-](?!\s*\d))?/.exec(r)) && m[0].trim()) {
      const antes = sinal(m[1]);
      const depois = sinal((m[3] ?? '').trim());
      let num = m[2];
      if (num === '2') num = '9';
      if (num === '4') {
        k.sus = 4;
        r = r.slice(m[0].length);
        continue;
      }
      // "6/9"
      tensao(num, antes || depois);
      r = r.slice(m[0].length);
      inicio = false;
      continue;
    }
    if (/^\//.test(r)) {
      r = r.slice(1); // 6/9
      continue;
    }
    return null; // sobrou algo que não é cifra
  }
  return montar(raiz.pc, raiz.nome, k, baixo);
}

function montar(pc: number, nome: string, k: Marcas, baixo: Cifra['baixo']): Cifra {
  const t = new Set<Tensao>([...k.t, ...k.add]);
  const temExt = t.has('9') || t.has('11') || t.has('13');
  let base: Base;
  if (k.alt) {
    base = '7alt';
    for (const x of ['b5', '#5', 'b9', '#9', 'b13'] as Tensao[]) t.delete(x);
  } else if (k.meioDim || (k.menor && k.setima && !k.maior7 && t.has('b5'))) {
    base = 'm7b5';
    t.delete('b5');
  } else if (k.dim) {
    base = k.setima || t.has('13') ? 'dim7' : 'dim';
    if (base === 'dim7') t.delete('13');
  } else if (k.quinta && !k.menor && !k.setima && !k.sexta && !t.size) {
    base = '5';
  } else if (k.menor) {
    if (k.maior7) base = 'm(maj7)';
    else if (k.setima || (temExt && !k.add.size && !k.sexta)) base = 'm7';
    else if (k.sexta) base = 'm6';
    else base = 'm';
  } else if (k.sus) {
    base = k.setima || (temExt && !k.add.size) ? '7sus4' : k.sus === 2 ? 'sus2' : 'sus4';
    if (k.sus === 2 && base === '7sus4') t.add('9');
  } else if (k.maior7) {
    base = 'maj7';
  } else if (k.setima || (temExt && !k.add.size && !k.sexta)) {
    base = '7';
  } else if (k.sexta) {
    base = '6';
  } else {
    base = '';
  }
  if (k.aum) {
    if (base === '') base = 'aug';
    else t.add('#5');
  }
  // "Cadd9": a tensão sem sétima fica como add
  const c: Cifra = { raiz: pc, raizNome: nome, base, tensoes: TENSOES.filter((x) => t.has(x)) };
  if (k.add.size && ['', 'm', '6', 'm6'].includes(base)) (c as Cifra & { add?: boolean }).add = true;
  if (baixo && baixo.pc !== pc) c.baixo = baixo;
  return c;
}

const SUFIXO_EXT: Partial<Record<Base, Partial<Record<'9' | '11' | '13', string>>>> = {
  '7': { '9': '9', '11': '11', '13': '13' },
  maj7: { '9': 'maj9', '13': 'maj13' },
  m7: { '9': 'm9', '11': 'm11', '13': 'm13' },
  '6': { '9': '6/9' },
  m6: { '9': 'm6/9' },
  '7sus4': { '9': '9sus4', '13': '13sus4' },
};

/** Nome normalizado: "Ebm7(#5)", "G7(b9,#11)", "Cmaj9", "C6/9", "F#m7b5/C". */
export function nomeCifra(c: Cifra): string {
  const t = [...c.tensoes];
  let suf: string = c.base;
  const add = (c as Cifra & { add?: boolean }).add;
  if (add && ['', 'm'].includes(c.base) && t.length === 1 && ['9', '11'].includes(t[0])) {
    suf = `${c.base === 'm' ? 'm(add' : 'add'}${t[0]}${c.base === 'm' ? ')' : ''}`;
    t.length = 0;
  } else {
    // a maior extensão natural vira parte do nome (13 inclui 9 e 11 implícitos)
    const tab = SUFIXO_EXT[c.base];
    for (const e of ['13', '11', '9'] as const) {
      if (tab?.[e] && t.includes(e)) {
        suf = tab[e]!;
        const idx = t.indexOf(e);
        t.splice(idx, 1);
        if (e !== '9') {
          const i9 = t.indexOf('9');
          if (i9 >= 0) t.splice(i9, 1);
        }
        if (e === '13' && c.base !== '7' && c.base !== '7sus4') {
          const i11 = t.indexOf('11');
          if (i11 >= 0 && c.base !== 'm7') t.splice(i11, 1);
        }
        break;
      }
    }
  }
  const alt = t.length ? `(${t.join(',')})` : '';
  return `${c.raizNome}${suf}${alt}${c.baixo ? `/${c.baixo.nome}` : ''}`;
}

/** Normaliza um texto de cifra (null se não entender). */
export function normalizar(texto: string): string | null {
  const c = lerCifra(texto);
  return c ? nomeCifra(c) : null;
}

/** Nota do acorde: semitons a partir da raiz e o grau (para grafar e para os arpejos 1-3-5-7). */
export interface Tom {
  semi: number;
  grau: string;
}

const TRIADES: Record<string, Tom[]> = {
  maior: [{ semi: 0, grau: '1' }, { semi: 4, grau: '3' }, { semi: 7, grau: '5' }],
  menor: [{ semi: 0, grau: '1' }, { semi: 3, grau: 'b3' }, { semi: 7, grau: '5' }],
};

/** Notas do acorde (sem repetição), da raiz para cima. */
export function notasDoAcorde(c: Cifra): Tom[] {
  const b = c.base;
  let tons: Tom[];
  const menor = ['m', 'm6', 'm7', 'm(maj7)'].includes(b);
  if (b === '5') tons = [{ semi: 0, grau: '1' }, { semi: 7, grau: '5' }];
  else if (b === 'dim' || b === 'dim7' || b === 'm7b5') tons = [{ semi: 0, grau: '1' }, { semi: 3, grau: 'b3' }, { semi: 6, grau: 'b5' }];
  else if (b === 'aug') tons = [{ semi: 0, grau: '1' }, { semi: 4, grau: '3' }, { semi: 8, grau: '#5' }];
  else if (b === 'sus2') tons = [{ semi: 0, grau: '1' }, { semi: 2, grau: '2' }, { semi: 7, grau: '5' }];
  else if (b === 'sus4' || b === '7sus4') tons = [{ semi: 0, grau: '1' }, { semi: 5, grau: '4' }, { semi: 7, grau: '5' }];
  else tons = menor ? [...TRIADES.menor] : [...TRIADES.maior];
  // sétima / sexta
  if (b === '7' || b === 'm7' || b === 'm7b5' || b === '7sus4' || b === '7alt') tons.push({ semi: 10, grau: 'b7' });
  if (b === 'maj7' || b === 'm(maj7)') tons.push({ semi: 11, grau: '7' });
  if (b === 'dim7') tons.push({ semi: 9, grau: 'bb7' });
  if (b === '6' || b === 'm6') tons.push({ semi: 9, grau: '6' });
  if (b === '7alt') {
    tons = tons.filter((x) => x.grau !== '5');
    tons.push({ semi: 13, grau: 'b9' }, { semi: 15, grau: '#9' }, { semi: 20, grau: 'b13' });
  }
  const SEMI: Record<Tensao, number> = { b5: 6, '#5': 8, b9: 13, '9': 14, '#9': 15, '11': 17, '#11': 18, b13: 20, '13': 21 };
  for (const t of c.tensoes) {
    if (t === 'b5' || t === '#5') {
      tons = tons.filter((x) => x.grau !== '5');
      tons.push({ semi: SEMI[t], grau: t });
    } else tons.push({ semi: SEMI[t], grau: t });
  }
  // 13 sem 9 escrito: em acordes de 7ª, o 9 está implícito
  if (c.tensoes.includes('13') && ['7', 'm7', 'maj7'].includes(b) && !c.tensoes.some((x) => x.endsWith('9'))) tons.push({ semi: 14, grau: '9' });
  const vistos = new Set<number>();
  return tons.filter((x) => (vistos.has(x.semi) ? false : (vistos.add(x.semi), true))).sort((a, b) => a.semi - b.semi);
}

/** Nomes das notas do acorde, grafadas pelo grau (Ebm7(#5) → Eb Gb B Db). */
export function nomesDasNotas(c: Cifra): string[] {
  const r = lerNota(c.raizNome)!;
  return notasDoAcorde(c).map((t) => {
    const num = Number(t.grau.replace(/[^\d]/g, ''));
    return grafar(r.letra + num - 1, (c.raiz + t.semi) % 12);
  });
}

/** Família funcional do acorde (para achar onde ele cabe numa progressão). */
export type Familia = 'maior' | 'menor' | 'dominante' | 'meioDim' | 'dim';

export function familia(c: Pick<Cifra, 'base' | 'tensoes'>): Familia {
  switch (c.base) {
    case 'm':
    case 'm6':
    case 'm7':
    case 'm(maj7)':
      return 'menor';
    case '7':
    case '7alt':
    case '7sus4':
    case 'sus4':
    case 'aug':
      return 'dominante';
    case 'm7b5':
      return 'meioDim';
    case 'dim':
    case 'dim7':
      return 'dim';
    default:
      return 'maior';
  }
}

/** Transpõe a cifra; a nova raiz é grafada com `letra` (se dada) ou com a preferência de bemóis/sustenidos. */
export function transpor(c: Cifra, semitons: number, bemois = true): Cifra {
  const pc = (((c.raiz + semitons) % 12) + 12) % 12;
  const nome = (bemois ? BEMOIS : SUSTENIDOS)[pc];
  const out: Cifra = { ...c, raiz: pc, raizNome: nome };
  if (c.baixo) {
    const b = (((c.baixo.pc + semitons) % 12) + 12) % 12;
    out.baixo = { pc: b, nome: (bemois ? BEMOIS : SUSTENIDOS)[b] };
  }
  return out;
}

export const BEMOIS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const SUSTENIDOS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Qualidades do teclado de acordes (rótulo → texto lido pelo parser). */
export const QUALIDADES: [string, string][] = [
  ['maior', ''],
  ['m', 'm'],
  ['maj7', 'maj7'],
  ['m7', 'm7'],
  ['7', '7'],
  ['m7b5', 'm7b5'],
  ['dim7', 'dim7'],
  ['7alt', '7alt'],
  ['7#5', '7#5'],
  ['m7#5', 'm7#5'],
  ['7#9', '7#9'],
  ['7b9', '7b9'],
  ['6', '6'],
  ['m6', 'm6'],
  ['9', '9'],
  ['13', '13'],
  ['sus4', 'sus4'],
  ['7sus4', '7sus4'],
  ['m9', 'm9'],
  ['maj9', 'maj9'],
  ['dim', 'dim'],
  ['aug', 'aug'],
];
