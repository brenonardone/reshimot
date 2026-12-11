import { Midi } from '@tonejs/midi';
import type { MidiNote, Profile } from './types';

export interface TrilhaExport {
  nome: string;
  perfil: Profile;
  notas: MidiNote[];
}

const PPQ = 480;

/** Gera um arquivo .mid (formato 1) com uma trilha por camada/instrumento. */
export function gerarMidi(trilhas: TrilhaExport[], bpm: number, nome = 'Reshimot', compasso = 4): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [compasso, 4] });
  midi.header.name = nome;
  // @tonejs/midi usa ppq 480 por padrão; os ticks abaixo assumem isso.
  let canal = 0;
  for (const t of trilhas) {
    const track = midi.addTrack();
    track.name = t.nome;
    if (t.perfil.bateria) {
      track.channel = 9;
    } else {
      if (canal === 9) canal++;
      track.channel = canal++ % 16;
      track.instrument.number = t.perfil.program;
    }
    for (const n of t.notas) {
      track.addNote({
        midi: n.pitch,
        ticks: Math.max(0, Math.round(n.start * PPQ)),
        durationTicks: Math.max(1, Math.round(n.dur * PPQ)),
        velocity: n.velocity / 127,
      });
    }
  }
  return midi.toArray();
}

export function nomeArquivo(nome: string): string {
  const base = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  return `${base || 'reshimot'}.mid`;
}
