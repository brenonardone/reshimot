/** Nota detectada na voz. Tempo em BATIDAS (semínimas) — mudar o BPM só muda o andamento. */
export interface RawNote {
  id: string;
  /** Altura MIDI fracionária (ex.: 60.3 = Dó4 um pouco acima). */
  pitch: number;
  start: number;
  dur: number;
  /** Volume RMS linear (0–1) medido no trecho da nota. */
  rms: number;
  /** Altura definida à mão no piano roll: não passa pelo "ajustar à escala". */
  manual?: boolean;
  /** Como a nota foi cantada (medido na voz). */
  expr?: Expressao;
  /** Articulações forçadas à mão (true = liga, false = desliga); o resto é automático. */
  art?: Partial<Record<Art, boolean>>;
}

/** Técnicas que a voz consegue indicar. */
export type Art = 'vibrato' | 'slide' | 'bend' | 'ghost' | 'acento' | 'staccato' | 'legato' | 'fall' | 'crescendo';
export const ARTS: Art[] = ['vibrato', 'slide', 'bend', 'ghost', 'acento', 'staccato', 'legato', 'fall', 'crescendo'];

/** Medidas da voz em cada nota (independem do BPM). */
export interface Expressao {
  /** Vibrato: amplitude (cents) e velocidade (Hz). */
  vibCents?: number;
  vibHz?: number;
  /** A nota começou fora da altura (semitons; negativo = veio de baixo) e levou isso (ms) para chegar. */
  ataque?: number;
  ataqueMs?: number;
  /** Deslizou da nota anterior sem rearticular; tempo do deslize (ms). */
  ligada?: boolean;
  glideMs?: number;
  /** Nota curta com silêncio depois ("ta . ta"). */
  curta?: boolean;
  /** Ataque seco (consoante dura: chega ao volume máximo em ≤ 45 ms). */
  seco?: boolean;
  /** Tempo (ms) até o volume máximo da nota. */
  subidaMs?: number;
  /** Queda de altura no fim (semitons, negativo) e duração da queda (ms). */
  queda?: number;
  quedaMs?: number;
  /** Diferença de volume (dB) entre o fim e o começo da nota (> 0 = cresceu). */
  cresDb?: number;
}

export type DrumKind = 'kick' | 'snare' | 'hat' | 'crash';

export const PECAS: DrumKind[] = ['kick', 'snare', 'hat', 'crash'];

/** Ataque percussivo (beatbox) detectado por onset. */
export interface DrumHit {
  id: string;
  kind: DrumKind;
  start: number;
  dur: number;
  rms: number;
  /** Timbre medido (para reclassificar depois de "Ensinar meus sons"). */
  centroide?: number;
  grave?: number;
  decaimento?: number;
}

/** Nota final, pronta para tocar/exportar (tempo em batidas). */
export interface MidiNote {
  id: string;
  pitch: number;
  start: number;
  dur: number;
  /** 1–127 */
  velocity: number;
  /** Articulações aplicadas (para mostrar no piano roll). */
  art?: Art[];
  /** Curva de pitch bend: [batidas desde o início da nota, semitons]. */
  bends?: [number, number][];
  /** Curva de expressão (CC11): [batidas desde o início, 0–1]. */
  cc11?: [number, number][];
}

export interface Profile {
  id: string;
  nome: string;
  /** Program GM (0–127). */
  program: number;
  /** Transposição em oitavas. */
  oitava: number;
  /** Faixa MIDI permitida [min, max]. */
  faixa: [number, number];
  /** Máximo de notas simultâneas (1 = monofônico). */
  polifonia: number;
  legato: boolean;
  /** Notas menores que isso (ms) são descartadas. */
  notaMinimaMs: number;
  /** Junta notas de mesma altura separadas por menos que isso (ms). */
  juntarMs: number;
  /** Fração da duração mantida (1 = inteira, 0.8 = mais "marcado"). */
  gate: number;
  /** Ajuste fixo de velocity (ataque forte > 0). */
  velocityExtra: number;
  /** Timbre usado na prévia (engine/instruments.ts). */
  timbre: string;
  bateria?: boolean;
  /** Mapa de peças para notas GM (canal 10). */
  mapaBateria?: Partial<Record<DrumKind, number>>;
  cor: string;
  /** Articulações que o instrumento aceita (o resto é ignorado). */
  articulacoes?: Art[];
  /** Grupo na tela (Teclas, Cordas, Graves…). */
  categoria: string;
}

export type ScaleId =
  | 'maior' | 'menor' | 'pentaMaior' | 'pentaMenor' | 'blues' | 'dorico' | 'mixolidio' | 'harmonica' | 'cromatica';

export type GridId = 'off' | '1/4' | '1/8' | '1/16' | '1/8T' | '1/16T';

export interface Humanize {
  /** Variação de tempo máxima, em ms (±). */
  tempoMs: number;
  /** Variação de velocity máxima (±). */
  velocity: number;
  seed: number;
}

export interface RenderSettings {
  bpm: number;
  key: number;
  scale: ScaleId;
  ajustarEscala: boolean;
  grade: GridId;
  /** 0–1 */
  forca: number;
  /** Percentual de swing (50 = reto, até 75). */
  swing: number;
  /** Subdivisão afetada pelo swing: colcheias (8) ou semicolcheias (16). */
  swingGrade: 8 | 16;
  /** 0–100: 0 = velocity plana, 50 = natural, 100 = variação dobrada. */
  expressao: number;
  humanizar: Humanize;
  /** Articulações automáticas: 0 = desligado, 1 = médio, 2 = total. */
  realismo?: Realismo;
}

export type Realismo = 0 | 1 | 2;
