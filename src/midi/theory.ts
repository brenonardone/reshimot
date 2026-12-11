import type { GridId, ScaleId } from './types';

export const NOMES_NOTAS = ['Dó', 'Dó♯', 'Ré', 'Mi♭', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Lá♭', 'Lá', 'Si♭', 'Si'];
export const NOMES_CURTOS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export const ESCALAS: Record<ScaleId, { nome: string; graus: number[] }> = {
  maior: { nome: 'Maior', graus: [0, 2, 4, 5, 7, 9, 11] },
  menor: { nome: 'Menor', graus: [0, 2, 3, 5, 7, 8, 10] },
  pentaMaior: { nome: 'Pentatônica maior', graus: [0, 2, 4, 7, 9] },
  pentaMenor: { nome: 'Pentatônica menor', graus: [0, 3, 5, 7, 10] },
  blues: { nome: 'Blues', graus: [0, 3, 5, 6, 7, 10] },
  dorico: { nome: 'Dórico', graus: [0, 2, 3, 5, 7, 9, 10] },
  mixolidio: { nome: 'Mixolídio', graus: [0, 2, 4, 5, 7, 9, 10] },
  harmonica: { nome: 'Menor harmônica', graus: [0, 2, 3, 5, 7, 8, 11] },
  cromatica: { nome: 'Cromática', graus: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

export const GRADES: Record<GridId, { nome: string; batidas: number }> = {
  off: { nome: 'Livre', batidas: 0 },
  '1/4': { nome: '1/4', batidas: 1 },
  '1/8': { nome: '1/8', batidas: 0.5 },
  '1/16': { nome: '1/16', batidas: 0.25 },
  '1/8T': { nome: 'Tercina', batidas: 1 / 3 },
  '1/16T': { nome: '1/16 T', batidas: 1 / 6 },
};

export function nomeNota(midi: number): string {
  const m = Math.round(midi);
  return `${NOMES_CURTOS[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export function nomeTom(key: number, scale: ScaleId): string {
  return `${NOMES_NOTAS[key]} ${ESCALAS[scale].nome.toLowerCase()}`;
}

export function hzParaMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}
export function midiParaHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/** Leva uma altura (fracionária) para a nota da escala mais próxima. */
export function ajustarAEscala(pitch: number, key: number, scale: ScaleId): number {
  const graus = ESCALAS[scale].graus;
  const base = Math.floor(pitch);
  let melhor = Math.round(pitch);
  let dist = Infinity;
  for (let c = base - 2; c <= base + 3; c++) {
    const pc = (((c - key) % 12) + 12) % 12;
    if (!graus.includes(pc)) continue;
    const d = Math.abs(c - pitch);
    if (d < dist - 1e-9) {
      dist = d;
      melhor = c;
    }
  }
  return melhor;
}
