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

/**
 * Afinação de quem canta: quanto as notas estão, em média, acima/abaixo da grade de semitons
 * (−0,5 a +0,5). Média circular (uma nota a 60,9 e outra a 61,1 estão ambas "quase certas"),
 * ponderada. Mudar de nota (um semitom inteiro) não altera o resultado.
 * `coerencia` (0–1): quanto as notas concordam; desvios espalhados não são corrigidos.
 */
export function desvioAfinacao(notas: { pitch: number; dur: number; peso?: number }[]): { desvio: number; coerencia: number } {
  let x = 0, y = 0, W = 0;
  for (const n of notas) {
    const a = 2 * Math.PI * n.pitch;
    const w = Math.max(0.05, n.dur) * (n.peso ?? 1);
    x += w * Math.cos(a);
    y += w * Math.sin(a);
    W += w;
  }
  if (W <= 0 || Math.hypot(x, y) < 1e-9) return { desvio: 0, coerencia: 0 };
  return { desvio: Math.atan2(y, x) / (2 * Math.PI), coerencia: Math.hypot(x, y) / W };
}

/**
 * Corrige a afinação nota a nota olhando as vizinhas (até 6 de cada lado, as mais próximas
 * pesando mais): acompanha a voz que vai "subindo" ou "descendo" aos poucos na frase.
 * Só corrige quando há ≥ 3 notas e elas concordam no desvio.
 */
export function corrigirAfinacao<T extends { pitch: number; dur: number; start: number }>(notas: T[], vizinhas = 6): number[] {
  const ord = notas.map((n, i) => ({ n, i })).sort((a, b) => a.n.start - b.n.start);
  const out = notas.map((n) => n.pitch);
  if (notas.length < 3) return out;
  ord.forEach(({ n, i }, k) => {
    const viz = ord
      .slice(Math.max(0, k - vizinhas), k + vizinhas + 1)
      .map((o, j) => ({ pitch: o.n.pitch, dur: o.n.dur, peso: 1 - Math.abs(Math.max(0, k - vizinhas) + j - k) / (vizinhas + 1) }));
    const { desvio, coerencia } = desvioAfinacao(viz);
    // coerência 0,5 → não corrige; 0,9+ → corrige tudo
    const f = Math.max(0, Math.min(1, (coerencia - 0.5) / 0.4));
    out[i] = n.pitch - desvio * f;
  });
  return out;
}
