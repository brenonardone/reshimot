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
}
