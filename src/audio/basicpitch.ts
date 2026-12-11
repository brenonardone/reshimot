/**
 * Detecção de notas com @spotify/basic-pitch (rede neural, polifônica).
 * Carregado sob demanda (import dinâmico) para não pesar na abertura do app.
 */
import { BasicPitch, addPitchBendsToNoteEvents, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch';
import type { GraphModel } from '@tensorflow/tfjs';
import { reamostrar, rms } from './dsp';
import type { NotaSeg } from './yin';

let instancia: BasicPitch | null = null;

function modelo(): BasicPitch {
  if (!instancia) instancia = new BasicPitch(`${import.meta.env.BASE_URL}model/model.json`);
  return instancia;
}

/** Permite injetar o modelo (testes em Node). */
export function usarModelo(m: Promise<GraphModel>) {
  instancia = new BasicPitch(m);
}

/**
 * A rede às vezes quebra uma nota longa em pedaços (vibrato vira "ataque").
 * Junta pedaços consecutivos de mesma altura quando NÃO há queda de volume entre eles.
 */
export function juntarFragmentos(notas: NotaSeg[], audio: Float32Array, sr: number): NotaSeg[] {
  const out: NotaSeg[] = [];
  const janela = Math.round(sr * 0.01);
  const nivel = (t: number) => rms(audio, Math.floor(t * sr) - janela, Math.floor(t * sr) + janela);
  for (const n of notas) {
    const prev = [...out].reverse().find((o) => Math.abs(o.pitch - n.pitch) < 0.6 && o.fim > n.inicio - 0.08);
    if (prev && n.inicio >= prev.inicio) {
      let vale = Infinity;
      for (let t = prev.fim - 0.04; t <= n.inicio + 0.04; t += 0.005) vale = Math.min(vale, nivel(t));
      const picoA = Math.max(...[0.08, 0.05, 0.03].map((d) => nivel(Math.max(prev.inicio, prev.fim - d - 0.04))));
      const picoB = Math.max(...[0.03, 0.05, 0.08].map((d) => nivel(Math.min(n.fim, n.inicio + d + 0.04))));
      const db = 20 * Math.log10(Math.max(vale, 1e-9) / Math.max(Math.min(picoA, picoB), 1e-9));
      if (db > -5) {
        prev.fim = Math.max(prev.fim, n.fim);
        prev.rms = Math.max(prev.rms, n.rms);
        continue;
      }
    }
    out.push({ ...n });
  }
  return out;
}

export async function detectarNotasBasicPitch(
  audio: Float32Array,
  sampleRate: number,
  progresso?: (p: number) => void,
): Promise<NotaSeg[]> {
  const SR = 22050;
  const x = reamostrar(audio, sampleRate, SR);
  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];
  await modelo().evaluateModel(
    x,
    (f, o, c) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    (p) => progresso?.(p),
  );
  // limiares ajustados para voz: menos notas fantasmas, notas ≥ ~70 ms
  const eventos = noteFramesToTime(addPitchBendsToNoteEvents(contours, outputToNotesPoly(frames, onsets, 0.45, 0.3, 6, true, null, null, true)));
  const notas = eventos
    .map((e) => {
      const inicio = e.startTimeSeconds;
      const fim = e.startTimeSeconds + e.durationSeconds;
      // pitch bends vêm em 1/3 de semitom; usa a mediana para afinar a altura
      const bends = e.pitchBends ?? [];
      const ord = [...bends].sort((a, b) => a - b);
      const bend = ord.length ? ord[ord.length >> 1] / 3 : 0;
      return {
        pitch: e.pitchMidi + Math.max(-0.5, Math.min(0.5, bend)),
        inicio,
        fim,
        rms: rms(audio, Math.floor(inicio * sampleRate), Math.floor(fim * sampleRate)),
      };
    })
    .sort((a, b) => a.inicio - b.inicio);
  return juntarFragmentos(notas, audio, sampleRate);
}
