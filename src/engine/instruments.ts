import * as Tone from 'tone';
import type { MidiNote, Profile } from '../midi/types';

/** Instrumento de prévia (sintetizadores do Tone.js — funcionam offline). */
export interface Instrumento {
  tocar(n: MidiNote, tempo: number, durSeg: number): void;
  saida: Tone.ToneAudioNode;
  liberar(): void;
  dispose(): void;
}

const hz = (m: number) => Tone.Frequency(m, 'midi').toFrequency();

function poli(opts: Record<string, unknown>, efeitos: Tone.ToneAudioNode[] = [], vol = -8): Instrumento {
  const s = new Tone.PolySynth(Tone.Synth, opts as never);
  s.maxPolyphony = 24;
  s.volume.value = vol;
  const saida = new Tone.Gain(1);
  s.chain(...efeitos, saida);
  return {
    saida,
    tocar: (n, t, d) => s.triggerAttackRelease(hz(n.pitch), d, t, n.velocity / 127),
    liberar: () => s.releaseAll(),
    dispose: () => {
      s.dispose();
      efeitos.forEach((e) => e.dispose());
      saida.dispose();
    },
  };
}

function mono(s: Tone.MonoSynth | Tone.Synth | Tone.FMSynth, efeitos: Tone.ToneAudioNode[] = []): Instrumento {
  const saida = new Tone.Gain(1);
  s.chain(...efeitos, saida);
  return {
    saida,
    tocar: (n, t, d) => s.triggerAttackRelease(hz(n.pitch), d, t, n.velocity / 127),
    liberar: () => s.triggerRelease(),
    dispose: () => {
      s.dispose();
      efeitos.forEach((e) => e.dispose());
      saida.dispose();
    },
  };
}

function bateria(prof: Profile): Instrumento {
  const saida = new Tone.Gain(1);
  const kick = new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 6, envelope: { attack: 0.001, decay: 0.35, sustain: 0 } }).connect(saida);
  kick.volume.value = -2;
  const snare = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.16, sustain: 0 } });
  const snareF = new Tone.Filter(1800, 'bandpass').connect(saida);
  snare.connect(snareF);
  snare.volume.value = -6;
  const corpo = new Tone.MembraneSynth({ pitchDecay: 0.01, octaves: 2, envelope: { attack: 0.001, decay: 0.1, sustain: 0 } }).connect(saida);
  corpo.volume.value = -14;
  const hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } });
  const hatF = new Tone.Filter(8000, 'highpass').connect(saida);
  hat.connect(hatF);
  hat.volume.value = -12;
  const prato = new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 1.2, release: 0.4 }, harmonicity: 5.1, modulationIndex: 32, resonance: 5000, octaves: 1.5 }).connect(saida);
  prato.frequency.value = 300;
  prato.volume.value = -20;
  const mapa = { kick: 36, snare: 38, hat: 42, crash: 49, ...prof.mapaBateria };
  return {
    saida,
    tocar: (n, t) => {
      const v = n.velocity / 127;
      if (n.pitch === mapa.crash) prato.triggerAttackRelease(300, 1, t, v);
      else if (n.pitch === mapa.kick || n.pitch <= 36) kick.triggerAttackRelease('C1', 0.2, t, v);
      else if (n.pitch === mapa.snare || n.pitch <= 40) {
        snare.triggerAttackRelease(0.15, t, v);
        corpo.triggerAttackRelease('G2', 0.08, t, v);
      } else hat.triggerAttackRelease(0.05, t, v);
    },
    liberar: () => {},
    dispose: () => [kick, snare, snareF, corpo, hat, hatF, prato, saida].forEach((x) => x.dispose()),
  };
}

/** Cria o sintetizador de prévia para um perfil. */
export function criarInstrumento(prof: Profile): Instrumento {
  switch (prof.timbre) {
    case 'baixo': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'fmsquare', modulationIndex: 0.6 } as any,
        envelope: { attack: 0.005, decay: 0.25, sustain: 0.5, release: 0.12 },
        filter: { Q: 2, type: 'lowpass', rolloff: -24 },
        filterEnvelope: { attack: 0.002, decay: 0.2, sustain: 0.2, release: 0.2, baseFrequency: 90, octaves: 3.2 },
      });
      s.volume.value = -4;
      return mono(s);
    }
    case 'pad':
      return poli(
        { oscillator: { type: 'fatsawtooth', count: 3, spread: 28 } as any, envelope: { attack: 0.35, decay: 0.5, sustain: 0.8, release: 1.4 } },
        [new Tone.Filter(1600, 'lowpass'), new Tone.Chorus(2, 2.5, 0.4).start()],
        -16,
      );
    case 'guitarra':
      return poli(
        { oscillator: { type: 'fatsawtooth', count: 2, spread: 12 } as any, envelope: { attack: 0.002, decay: 0.35, sustain: 0.25, release: 0.3 } },
        [new Tone.Distortion(0.35), new Tone.Filter(2600, 'lowpass')],
        -16,
      );
    case 'sopros': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.06, decay: 0.2, sustain: 0.85, release: 0.15 },
        filterEnvelope: { attack: 0.08, decay: 0.3, sustain: 0.6, release: 0.2, baseFrequency: 350, octaves: 3 },
      });
      s.portamento = 0.03;
      s.volume.value = -10;
      return mono(s, [new Tone.Vibrato(5.5, 0.08)]);
    }
    case 'bateria':
      return bateria(prof);
    case 'piano':
    default:
      return poli(
        { oscillator: { type: 'fmtriangle', modulationIndex: 1.2, harmonicity: 2 } as any, envelope: { attack: 0.003, decay: 0.9, sustain: 0.15, release: 0.7 } },
        [],
        -10,
      );
  }
}
