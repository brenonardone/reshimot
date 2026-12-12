import { Midi } from '@tonejs/midi';
import type { MidiNote, Profile } from './types';

export interface TrilhaExport {
  nome: string;
  perfil: Profile;
  notas: MidiNote[];
}

const PPQ = 480;
/** Faixa de pitch bend declarada no arquivo (semitons). */
export const FAIXA_BEND = 12;

/** Gera um arquivo .mid (formato 1) com uma trilha por camada/instrumento. */
export function gerarMidi(
  trilhas: TrilhaExport[],
  bpm: number,
  nome = 'Reshimot',
  compasso = 4,
  /** Cifras (aparecem como marcadores na DAW). */
  marcadores: { batida: number; texto: string }[] = [],
): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [compasso, 4] });
  midi.header.name = nome;
  for (const m of marcadores) midi.header.meta.push({ type: 'marker', text: m.texto, ticks: Math.round(m.batida * PPQ) });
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
    const comBend = !t.perfil.bateria && t.notas.some((n) => n.bends?.length);
    if (comBend) {
      // RPN 0 (faixa do pitch bend) = ±12 semitons, para caber slides de até uma oitava
      track.addCC({ number: 101, ticks: 0, value: 0 });
      track.addCC({ number: 100, ticks: 0, value: 0 });
      track.addCC({ number: 6, ticks: 1, value: (FAIXA_BEND + 0.5) / 127 });
      track.addCC({ number: 38, ticks: 1, value: 0 });
    }
    const inicios = t.notas.map((n) => Math.max(0, Math.round(n.start * PPQ))).sort((a, b) => a - b);
    /** Volta o controle ao neutro logo depois da nota (antes da próxima começar). */
    const depois = (ini: number, fim: number) => Math.min(fim + 20, inicios.find((x) => x > ini) ?? Infinity);
    for (const n of t.notas) {
      const ini = Math.max(0, Math.round(n.start * PPQ));
      const dur = Math.max(1, Math.round(n.dur * PPQ));
      if (!t.perfil.bateria && n.cc11?.length) {
        for (const [b, v] of n.cc11) track.addCC({ number: 11, ticks: Math.max(0, Math.round((n.start + b) * PPQ)), value: (Math.round(v * 127) + 0.5) / 127 });
        track.addCC({ number: 11, ticks: depois(ini, ini + dur), value: 1 });
      }
      track.addNote({ midi: n.pitch, ticks: ini, durationTicks: dur, velocity: n.velocity / 127 });
      if (comBend && n.bends?.length) {
        let ultimo = NaN;
        for (const [b, v] of n.bends) {
          const valor = Math.max(-8192, Math.min(8191, Math.round((v / FAIXA_BEND) * 8192)));
          const tick = Math.max(0, Math.round((n.start + b) * PPQ));
          if (valor === ultimo) continue;
          track.addPitchBend({ ticks: tick, value: valor });
          ultimo = valor;
        }
        if (ultimo !== 0) track.addPitchBend({ ticks: depois(ini, ini + dur), value: 0 });
      }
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
