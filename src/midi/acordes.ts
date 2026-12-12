/**
 * Reconhecimento de acordes (cifra): olha as notas que soam juntas, compara com modelos
 * de acorde e escolhe o melhor, preferindo a nota mais grave como fundamental.
 * Função pura; tempos em batidas.
 */
import type { MidiNote, ScaleId } from './types';

/** Modelos: intervalos a partir da fundamental + sufixo da cifra (estilo brasileiro). */
const MODELOS: { int: number[]; suf: string; raro?: boolean }[] = [
  { int: [0, 4, 7], suf: '' },
  { int: [0, 3, 7], suf: 'm' },
  { int: [0, 4, 7, 10], suf: '7' },
  { int: [0, 4, 7, 11], suf: '7M' },
  { int: [0, 3, 7, 10], suf: 'm7' },
  { int: [0, 3, 7, 11], suf: 'm(7M)', raro: true },
  { int: [0, 3, 6], suf: '°', raro: true },
  { int: [0, 3, 6, 9], suf: '°7', raro: true },
  { int: [0, 3, 6, 10], suf: 'm7(♭5)' },
  { int: [0, 4, 8], suf: '+', raro: true },
  { int: [0, 2, 7], suf: 'sus2' },
  { int: [0, 5, 7], suf: 'sus4' },
  { int: [0, 5, 7, 10], suf: '7sus4' },
  { int: [0, 4, 7, 9], suf: '6' },
  { int: [0, 3, 7, 9], suf: 'm6' },
  { int: [0, 2, 4, 7], suf: 'add9', raro: true },
  { int: [0, 2, 3, 7], suf: 'm(add9)', raro: true },
  { int: [0, 2, 4, 7, 10], suf: '9', raro: true },
  { int: [0, 2, 4, 7, 11], suf: '7M(9)', raro: true },
  { int: [0, 2, 3, 7, 10], suf: 'm9', raro: true },
  { int: [0, 7], suf: '5' },
];

const SUSTENIDOS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BEMOIS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NEUTRO = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Grafia das notas conforme o tom: tons com bemóis usam Bb, Eb…; com sustenidos, A#, D#… */
export function grafia(key = 0, scale: ScaleId = 'maior'): string[] {
  const rel = ['menor', 'pentaMenor', 'blues', 'harmonica'].includes(scale) ? 3 : scale === 'dorico' ? 10 : scale === 'mixolidio' ? 5 : 0;
  const maior = (key + rel) % 12;
  if ([5, 10, 3, 8, 1].includes(maior)) return BEMOIS;
  if ([7, 2, 9, 4, 11, 6].includes(maior)) return SUSTENIDOS;
  return NEUTRO;
}

export interface Acorde {
  nome: string;
  /** Classe de altura da fundamental (0 = Dó). */
  raiz: number;
  sufixo: string;
  /** Baixo diferente da fundamental (acorde invertido), ou undefined. */
  baixo?: number;
}

/**
 * Dá nome a um conjunto de notas. `pesos`: classe de altura → importância (duração × força).
 * Todas as notas do modelo precisam estar presentes, menos a quinta (pode faltar).
 */
export function nomearAcorde(pesos: Map<number, number>, baixoPc: number | undefined, nomes = NEUTRO): Acorde | null {
  const pcs = [...pesos.keys()];
  if (pcs.length < 2) return null;
  const total = [...pesos.values()].reduce((a, b) => a + b, 0);
  const medio = total / pcs.length;
  let melhor: { score: number; raiz: number; suf: string } | null = null;
  for (const raiz of pcs) {
    for (const m of MODELOS) {
      const tons = m.int.map((i) => (raiz + i) % 12);
      const faltando = tons.filter((t) => !pesos.has(t));
      // só a quinta pode faltar (e nunca no power chord)
      if (faltando.some((t) => t !== (raiz + 7) % 12) || (m.suf === '5' && faltando.length)) continue;
      if (m.suf === '5' && pcs.length > 2) continue;
      let casou = 0, sobra = 0;
      for (const [pc, w] of pesos) (tons.includes(pc) ? (casou += w) : (sobra += w));
      const score = casou - 1.5 * sobra - 0.25 * medio * faltando.length - 0.04 * medio * m.int.length + (raiz === baixoPc ? 0.6 * medio : 0) - (m.raro ? 0.35 * medio : 0);
      if (!melhor || score > melhor.score + 1e-9) melhor = { score, raiz, suf: m.suf };
    }
  }
  if (!melhor || melhor.score <= 0) return null;
  const invertido = baixoPc !== undefined && baixoPc !== melhor.raiz && melhor.suf !== '5';
  return {
    nome: nomes[melhor.raiz] + melhor.suf + (invertido ? '/' + nomes[baixoPc!] : ''),
    raiz: melhor.raiz,
    sufixo: melhor.suf,
    ...(invertido ? { baixo: baixoPc } : {}),
  };
}

export interface TrechoAcorde extends Acorde {
  inicio: number;
  fim: number;
}

const PASSO = 0.5; // batidas: menor trecho de acorde

/** Pesos (classe de altura) das notas que soam em [a, b), e o baixo (nota mais grave que soa um bom tempo). */
function janela(notas: MidiNote[], a: number, b: number) {
  const pesos = new Map<number, number>();
  let baixo: number | undefined;
  let baixoPitch = Infinity;
  // acorde novo começando aqui: o resto do anterior, que acaba logo, não conta
  const comeca = notas.some((n) => n.start >= a - 1e-6 && n.start < a + (b - a) / 2);
  for (const n of notas) {
    if (comeca && n.start < a - 1e-6 && n.start + n.dur < a + (b - a) / 2) continue;
    const sob = Math.min(b, n.start + n.dur) - Math.max(a, n.start);
    if (sob <= 1e-6) continue;
    const pc = ((n.pitch % 12) + 12) % 12;
    pesos.set(pc, (pesos.get(pc) ?? 0) + sob * (n.velocity / 127));
    if (n.pitch < baixoPitch && sob >= (b - a) * 0.25) {
      baixoPitch = n.pitch;
      baixo = pc;
    }
  }
  // descarta notas que mal aparecem (resto de corda soando, passagem rápida)
  const max = Math.max(0, ...pesos.values());
  for (const [pc, w] of pesos) if (w < max * 0.2) pesos.delete(pc);
  return { pesos, baixo };
}

/**
 * Acordes ao longo do tempo. Olha meio tempo por vez; sem acorde ali (arpejo, nota solta),
 * amplia para o tempo em volta. Junta trechos iguais e tira "piscadas" de um passo só.
 */
export function detectarAcordes(notas: MidiNote[], total: number, nomes = NEUTRO): TrechoAcorde[] {
  if (!notas.length) return [];
  const passos: (Acorde | null)[] = [];
  for (let t = 0; t < total - 1e-6; t += PASSO) {
    let j = janela(notas, t, t + PASSO);
    if (j.pesos.size < 2) {
      // arpejo: notas dedilhadas uma a uma formam o acorde em 2 tempos
      const ini = Math.floor(t / 2 + 1e-6) * 2;
      j = janela(notas, ini, ini + 2);
      if (j.pesos.size < 3) j = { pesos: new Map(), baixo: undefined };
    }
    passos.push(nomearAcorde(j.pesos, j.baixo, nomes));
  }
  // piscada: um passo diferente entre dois iguais vira o vizinho
  for (let i = 1; i < passos.length - 1; i++) {
    const [a, b, c] = [passos[i - 1], passos[i], passos[i + 1]];
    if (a && c && a.nome === c.nome && b?.nome !== a.nome) passos[i] = a;
  }
  const junta: TrechoAcorde[] = [];
  passos.forEach((ac, i) => {
    if (!ac) return;
    const ultimo = junta[junta.length - 1];
    if (ultimo && ultimo.nome === ac.nome && Math.abs(ultimo.fim - i * PASSO) < 1e-6) ultimo.fim = (i + 1) * PASSO;
    else junta.push({ ...ac, inicio: i * PASSO, fim: (i + 1) * PASSO });
  });
  // mesmo acorde só com outro baixo por meio tempo (baixo parou, nota de passagem): fica com o anterior
  const out: TrechoAcorde[] = [];
  for (const t of junta) {
    const ultimo = out[out.length - 1];
    const mesmo = ultimo && ultimo.raiz === t.raiz && ultimo.sufixo === t.sufixo && Math.abs(ultimo.fim - t.inicio) < 1e-6;
    if (mesmo && t.fim - t.inicio <= PASSO + 1e-6) ultimo.fim = t.fim;
    else if (mesmo && ultimo.nome === t.nome) ultimo.fim = t.fim;
    else out.push(t);
  }
  return out;
}

/** Camada "harmônica": um acorde de 3 notas, ou 2 momentos com notas diferentes soando juntas. */
export function temAcordes(notas: MidiNote[]): boolean {
  const momentos = new Set<string>();
  for (const n of notas) {
    const juntas = new Set(notas.filter((o) => o.start <= n.start + 1e-6 && o.start + o.dur > n.start + 0.05).map((o) => o.pitch % 12));
    if (juntas.size >= 3) return true;
    if (juntas.size >= 2) momentos.add(n.start.toFixed(2));
    if (momentos.size >= 2) return true;
  }
  return false;
}
