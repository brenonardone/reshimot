import { createStore } from 'zustand/vanilla';
import { notificarAlteracao } from '../sync/alteracoes';
import { CHAVES_AJUSTES_SINCRONIZADAS } from '../sync/backup';
import { useEffect, useState } from 'preact/hooks';
import { novoProjeto, type Ajustes, type Camada, type Projeto } from './model';
import type { ScaleId } from '../midi/types';
import { usarLimiaresVoz } from '../midi/articulacao';

export type Fase = 'pronto' | 'contagem' | 'gravando' | 'convertendo';
export type Tela = 'estudio' | 'progressoes' | 'arpejador' | 'biblioteca' | 'ajustes';

export type Modal = { tipo: 'fones'; substituir?: string } | { tipo: 'latencia' } | { tipo: 'renomear' } | { tipo: 'ensinar' } | { tipo: 'tecnicas' } | { tipo: 'precisao' };

export interface Deteccao {
  bpm: number;
  /** Segundos do áudio que viraram a batida 0. */
  offset: number;
  tom: { key: number; scale: ScaleId } | null;
  anterior: { bpm: number; key: number; scale: ScaleId; ajustarEscala?: boolean };
  /** Só o tom foi detectado (gravou com metrônomo: o BPM é o seu). */
  soTom?: boolean;
  /** "Ajustar à escala" foi ligado por causa do tom detectado. */
  escalaLigada?: boolean;
}

export interface Estado {
  tela: Tela;
  projeto: Projeto;
  ajustes: Ajustes;
  fase: Fase;
  /** Número da contagem (4,3,2,1) durante a contagem. */
  contagem: number;
  tocando: boolean;
  /** Camada selecionada (piano roll / edição). */
  camadaSel: string | null;
  erro: string | null;
  aviso: string | null;
  progresso: number;
  /** Projeto modificado desde o último salvamento. */
  sujo: boolean;
  modal: Modal | null;
  /** O projeto atual já existe na biblioteca (salva sozinho a cada mudança). */
  salvo: boolean;
  podeDesfazer: boolean;
  /** Resultado da detecção automática de BPM/tom (aviso com ½×, 2×, desfazer). */
  deteccao: Deteccao | null;
}

const AJUSTES_KEY = 'solfejo:ajustes';

const ajustesPadrao: Ajustes = {
  metronomo: true,
  silencioso: false,
  vibrar: true,
  contagem: true,
  latenciaMs: 0,
  detector: 'auto',
  instrumento: 'piano',
  avisoFonesVisto: false,
  autoDetectar: true,
  sonsBateria: {},
  fonte: 'voz',
  tecnicasVoz: { limiares: {}, aprendidas: {} },
};

function lerAjustes(): Ajustes {
  try {
    const aj: Ajustes = { ...ajustesPadrao, ...JSON.parse(localStorage.getItem(AJUSTES_KEY) ?? '{}') };
    // a 1ª versão do teste aplicava o atraso de reação da pessoa como latência: desfaz
    if (aj.ultimoTeste && !aj.ultimoTeste.v2) {
      aj.latenciaMs = 0;
      aj.latenciaCalibrada = false;
      aj.ultimoTeste = undefined;
    }
    return aj;
  } catch {
    return ajustesPadrao;
  }
}

export const store = createStore<Estado>(() => ({
  tela: 'estudio',
  projeto: novoProjeto(),
  ajustes: typeof localStorage !== 'undefined' ? lerAjustes() : ajustesPadrao,
  fase: 'pronto',
  contagem: 0,
  tocando: false,
  camadaSel: null,
  erro: null,
  aviso: null,
  progresso: 0,
  sujo: false,
  modal: null,
  salvo: false,
  podeDesfazer: false,
  deteccao: null,
}));
usarLimiaresVoz(store.getState().ajustes.tecnicasVoz?.limiares);

/** Hook Preact: re-renderiza quando o valor selecionado muda. */
export function useEstado<T>(sel: (e: Estado) => T): T {
  const [v, setV] = useState(() => sel(store.getState()));
  useEffect(() => {
    setV(() => sel(store.getState()));
    return store.subscribe((e) => setV(() => sel(e)));
  }, []);
  return v;
}

export const get = () => store.getState();
export const set = (p: Partial<Estado>) => store.setState(p);

export function setAjustes(p: Partial<Ajustes>) {
  if (Object.keys(p).some((k) => (CHAVES_AJUSTES_SINCRONIZADAS as readonly string[]).includes(k))) notificarAlteracao();
  const ajustes = { ...get().ajustes, ...p };
  store.setState({ ajustes });
  if (p.tecnicasVoz) {
    usarLimiaresVoz(p.tecnicasVoz.limiares);
    store.setState({ projeto: { ...get().projeto } }); // re-renderiza as camadas com os novos limites
  }
  try {
    localStorage.setItem(AJUSTES_KEY, JSON.stringify(ajustes));
  } catch {
    /* modo privado */
  }
}

export function setProjeto(p: Partial<Projeto>) {
  store.setState((e) => ({ projeto: { ...e.projeto, ...p, atualizadoEm: Date.now() }, sujo: true }));
}

export function setGroove(p: Partial<Projeto['groove']>) {
  setProjeto({ groove: { ...get().projeto.groove, ...p } });
}

export function setCamada(id: string, p: Partial<Camada>) {
  setProjeto({ camadas: get().projeto.camadas.map((c) => (c.id === id ? { ...c, ...p } : c)) });
}

export function camada(id: string | null): Camada | undefined {
  return get().projeto.camadas.find((c) => c.id === id);
}
