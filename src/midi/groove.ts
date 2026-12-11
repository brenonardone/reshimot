/** Presets do botão SHUFFLE. */
export interface PresetGroove {
  id: string;
  nome: string;
  swing: number;
  grade: 8 | 16;
}

export const PRESETS_GROOVE: PresetGroove[] = [
  { id: 'reto', nome: 'Reto', swing: 50, grade: 8 },
  { id: 'leve', nome: 'Swing leve', swing: 58, grade: 8 },
  { id: 'swing', nome: 'Swing', swing: 62, grade: 8 },
  { id: 'shuffle', nome: 'Shuffle', swing: 66, grade: 8 },
  { id: 'groove16', nome: 'Groove 16', swing: 54, grade: 16 },
];

export const SWING_MIN = 50;
export const SWING_MAX = 75;

/** Preset correspondente aos valores atuais (ou null se personalizado). */
export function presetAtual(swing: number, grade: 8 | 16): PresetGroove | null {
  return PRESETS_GROOVE.find((p) => p.swing === swing && p.grade === grade) ?? null;
}

/** Próximo preset da lista (cicla). */
export function proximoPreset(swing: number, grade: 8 | 16): PresetGroove {
  const atual = presetAtual(swing, grade);
  const i = atual ? PRESETS_GROOVE.indexOf(atual) : -1;
  return PRESETS_GROOVE[(i + 1) % PRESETS_GROOVE.length];
}
