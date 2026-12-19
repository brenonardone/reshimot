/** Estado das abas Progressões e Arpejador (escolhas guardadas no aparelho). */
import { createStore } from 'zustand/vanilla';
import { useEffect, useRef, useState } from 'preact/hooks';
import { lerCifra, type Cifra } from './cifra';
import { gerarProgressoes, transporProgressao, type Progressao } from './progressoes';
import type { Divisao, Padrao } from './arpejador';
import type { Ritmo, Som } from './midi';

export interface EstadoHarmonia {
  texto: string;
  acorde: Cifra | null;
  /** Artista escolhido (id em ESTILOS) ou null = todos. */
  estilo: string | null;
  semente: number;
  progressoes: Progressao[];
  /** Por progressão: semitons de transposição e inversão do 1º acorde. */
  ajustes: Record<string, { transp: number; inversao: number }>;
  /** Progressão escolhida para o arpejador. */
  escolhida: Progressao | null;
  /** O que está tocando: id da progressão, 'acorde' ou 'arpejo'. */
  tocando: string | null;
  bpm: number;
  swing: number;
  som: Som;
  ritmo: Ritmo;
  somInterno: boolean;
  saidaMidi: string | null;
  arp: {
    fonte: 'acorde' | 'progressao';
    padrao: Padrao;
    divisao: Divisao;
    oitavas: number;
    gate: number;
    forca: number;
    comAcordes: boolean;
    semente: number;
  };
}

const CHAVE = 'reshimot:harmonia';
const GUARDAR = ['texto', 'estilo', 'bpm', 'swing', 'som', 'ritmo', 'somInterno', 'arp'] as const;

const padrao: EstadoHarmonia = {
  texto: 'Dm7',
  acorde: lerCifra('Dm7'),
  estilo: null,
  semente: 0,
  progressoes: [],
  ajustes: {},
  escolhida: null,
  tocando: null,
  bpm: 100,
  swing: 50,
  som: 'piano-eletrico',
  ritmo: 'longo',
  somInterno: true,
  saidaMidi: null,
  arp: { fonte: 'acorde', padrao: 'subindo', divisao: '1/8', oitavas: 2, gate: 0.8, forca: 90, comAcordes: true, semente: 1 },
};

function ler(): EstadoHarmonia {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) ?? '{}');
    const e = { ...padrao, ...salvo, arp: { ...padrao.arp, ...(salvo.arp ?? {}) } };
    e.acorde = lerCifra(e.texto);
    return e;
  } catch {
    return padrao;
  }
}

export const harmonia = createStore<EstadoHarmonia>(() => (typeof localStorage !== 'undefined' ? ler() : padrao));

harmonia.subscribe((e) => {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(GUARDAR.map((k) => [k, e[k]]))));
  } catch {
    /* sem espaço: segue sem guardar */
  }
});

export const getH = () => harmonia.getState();
export const setH = (p: Partial<EstadoHarmonia>) => harmonia.setState(p);
export const setArp = (p: Partial<EstadoHarmonia['arp']>) => harmonia.setState({ arp: { ...getH().arp, ...p } });

export function useH<T>(sel: (e: EstadoHarmonia) => T): T {
  // o seletor pode mudar entre renderizações (ex.: cartão de outra progressão): usa sempre o atual
  const ref = useRef(sel);
  ref.current = sel;
  const [, forcar] = useState(0);
  useEffect(() => harmonia.subscribe(() => forcar((n) => n + 1)), []);
  return sel(harmonia.getState());
}

/** Gera as progressões para o acorde e o artista atuais. */
export function gerar(semente = getH().semente) {
  const { acorde, estilo } = getH();
  if (!acorde) return setH({ progressoes: [], semente });
  setH({ progressoes: gerarProgressoes(acorde, estilo, semente), semente, ajustes: {} });
}

/** A progressão como está na tela (com o tom trocado). */
export function progressaoVista(p: Progressao, aj = getH().ajustes[p.id]): Progressao {
  return aj?.transp ? transporProgressao(p, aj.transp) : p;
}
