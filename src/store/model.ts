import type { Detector } from '../audio/detect';
import type { DrumHit, GridId, Humanize, RawNote, Realismo, RenderSettings, ScaleId } from '../midi/types';
import { novoId } from '../audio/dsp';
import type { Treino } from '../audio/onsets';
import type { LimiaresVoz } from '../midi/articulacao';
import type { Referencia } from '../audio/calibrar';
import type { Art } from '../midi/types';

export interface TecnicasVoz {
  limiares: LimiaresVoz;
  /** Resumo do exemplo de cada técnica aprendida. */
  aprendidas: Partial<Record<Art, string>>;
  referencia?: Referencia;
}

export interface Camada {
  id: string;
  nome: string;
  instrumento: string;
  /** Notas detectadas na voz (em batidas). */
  notas: RawNote[];
  /** Ataques percussivos (usados quando o instrumento é Bateria). */
  hits: DrumHit[];
  /** Volume em dB. */
  volume: number;
  mudo: boolean;
  solo: boolean;
  /** Cadeado: impede regravar, apagar ou editar. */
  travada: boolean;
  /** Áudio original (id no IndexedDB / cache em memória). */
  audioId?: string;
  bpmGravacao: number;
  /** Tocar a voz original junto. */
  voz: boolean;
  /** O que foi gravado: voz cantada (padrão) ou um instrumento tocado. */
  fonte?: Fonte;
  /** Gravações desta camada (a última é a mais nova). */
  tomadas?: Tomada[];
  /** Por compasso: id da tomada usada (null = vazio; ausente = a última). */
  escolha?: (string | null)[];
}

export interface Tomada {
  id: string;
  notas: RawNote[];
  hits: DrumHit[];
  audioId?: string;
  quando: number;
}

export type Fonte = 'voz' | 'instrumento';

export interface Groove {
  grade: GridId;
  forca: number;
  ajustarEscala: boolean;
  swing: number;
  swingGrade: 8 | 16;
  expressao: number;
  humanizar: Humanize;
  realismo?: Realismo;
}

export interface Projeto {
  id: string;
  nome: string;
  criadoEm: number;
  atualizadoEm: number;
  bpm: number;
  compasso: number;
  /** Tamanho do loop em compassos. */
  compassos: number;
  travarLoop: boolean;
  key: number;
  scale: ScaleId;
  groove: Groove;
  camadas: Camada[];
  tags: string[];
  favorito: boolean;
  /** Trecho travado [compasso inicial, compasso final] (0-based, inclusivo). */
  trecho: [number, number] | null;
}

export interface Ajustes {
  metronomo: boolean;
  /** Metrônomo sem som: só pisca a tela (para gravar sem fone). */
  silencioso: boolean;
  vibrar: boolean;
  contagem: boolean;
  latenciaMs: number;
  /** A latência foi medida/ajustada pela pessoa (senão, usa a estimativa do aparelho). */
  latenciaCalibrada?: boolean;
  /** Resultado do último teste de precisão. */
  ultimoTeste?: { acertos: number; total: number; atrasoMs: number; afinacaoCents: number; detector: 'ia' | 'yin'; quando: number; v2?: boolean };
  testeDispensado?: boolean;
  detector: Detector;
  instrumento: string;
  avisoFonesVisto: boolean;
  /** Detectar BPM e tom ao cantar sem metrônomo. */
  autoDetectar: boolean;
  /** Exemplos do beatbox do usuário ("Ensinar meus sons"). */
  sonsBateria: Treino;
  /** Fonte das próximas gravações. */
  fonte: Fonte;
  /** "Ensinar meu jeito": limites pessoais das técnicas e o que já foi aprendido. */
  tecnicasVoz: TecnicasVoz;
}

export const GROOVE_PADRAO: Groove = {
  grade: '1/16',
  forca: 0.6,
  ajustarEscala: false,
  swing: 50,
  swingGrade: 8,
  expressao: 50,
  humanizar: { tempoMs: 0, velocity: 0, seed: 1 },
  realismo: 1,
};

export function novoProjeto(base?: Partial<Projeto>): Projeto {
  const agora = Date.now();
  return {
    id: novoId('p'),
    nome: '',
    criadoEm: agora,
    atualizadoEm: agora,
    bpm: 100,
    compasso: 4,
    compassos: 4,
    travarLoop: false,
    key: 0,
    scale: 'maior',
    groove: { ...GROOVE_PADRAO, humanizar: { ...GROOVE_PADRAO.humanizar } },
    camadas: [],
    tags: [],
    favorito: false,
    trecho: null,
    ...base,
  };
}

export function settingsDe(p: Projeto): RenderSettings {
  return { bpm: p.bpm, key: p.key, scale: p.scale, ...p.groove };
}

/** Duração do loop em batidas. */
export const batidasLoop = (p: Projeto) => p.compassos * p.compasso;
