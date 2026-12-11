import * as Tone from 'tone';
import type { MidiNote, Profile } from '../midi/types';

/** Instrumento de prévia (sintetizadores do Tone.js — funcionam offline). */
export interface Instrumento {
  /** `spb` = segundos por batida (para a curva de pitch bend). */
  tocar(n: MidiNote, tempo: number, durSeg: number, spb?: number): void;
  saida: Tone.ToneAudioNode;
  liberar(): void;
  dispose(): void;
}

const hz = (m: number) => Tone.Frequency(m, 'midi').toFrequency();

type Voz = typeof Tone.Synth | typeof Tone.FMSynth | typeof Tone.AMSynth;

/** Agenda a curva de pitch bend da nota no parâmetro `detune` (cents). */
function curvaDetune(detune: Tone.Signal<'cents'> | Tone.Param<'cents'>, n: MidiNote, t: number, spb: number) {
  detune.cancelScheduledValues(t);
  const b = n.bends ?? [];
  detune.setValueAtTime(b.length ? b[0][1] * 100 : 0, t);
  for (const [x, v] of b.slice(1)) detune.linearRampToValueAtTime(v * 100, t + x * spb);
}

/** Crescendo (CC11) na prévia: automação do volume da voz, a partir do volume-base (dB). */
function curvaVolume(volume: Tone.Param<'decibels'>, base: number, n: MidiNote, t: number, spb: number) {
  volume.cancelScheduledValues(t);
  const c = n.cc11 ?? [];
  const db = (v: number) => base + 20 * Math.log10(Math.max(0.05, v));
  volume.setValueAtTime(c.length ? db(c[0][1]) : base, t);
  for (const [x, v] of c.slice(1)) volume.linearRampToValueAtTime(db(v), t + x * spb);
}

function poli(opts: Record<string, unknown>, efeitos: Tone.ToneAudioNode[] = [], vol = -8, voz: Voz = Tone.Synth): Instrumento {
  const s = new Tone.PolySynth(voz as typeof Tone.Synth, opts as never);
  s.maxPolyphony = 24;
  s.volume.value = vol;
  const saida = new Tone.Gain(1);
  s.chain(...efeitos, saida);
  // nota com bend/vibrato/slide: toca numa voz separada, com desafinação automatizada
  let solo: Tone.Synth | null = null;
  return {
    saida,
    tocar: (n, t, d, spb = 0.5) => {
      if (!n.bends?.length && !n.cc11?.length) return s.triggerAttackRelease(hz(n.pitch), d, t, n.velocity / 127);
      if (!solo) {
        solo = new (voz as typeof Tone.Synth)(opts as never);
        solo.volume.value = vol;
        solo.connect(efeitos[0] ?? saida);
      }
      curvaDetune(solo.detune, n, t, spb);
      curvaVolume(solo.volume, vol, n, t, spb);
      solo.triggerAttackRelease(hz(n.pitch), d, t, n.velocity / 127);
    },
    liberar: () => {
      s.releaseAll();
      solo?.triggerRelease();
    },
    dispose: () => {
      solo?.dispose();
      s.dispose();
      efeitos.forEach((e) => e.dispose());
      saida.dispose();
    },
  };
}

function mono(s: Tone.MonoSynth | Tone.Synth | Tone.FMSynth, efeitos: Tone.ToneAudioNode[] = []): Instrumento {
  const saida = new Tone.Gain(1);
  s.chain(...efeitos, saida);
  const base = s.volume.value;
  return {
    saida,
    tocar: (n, t, d, spb = 0.5) => {
      curvaDetune(s.detune, n, t, spb);
      curvaVolume(s.volume, base, n, t, spb);
      s.triggerAttackRelease(hz(n.pitch), d, t, n.velocity / 127);
    },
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
    case 'epiano':
      return poli(
        { harmonicity: 1, modulationIndex: 3.5, oscillator: { type: 'sine' }, modulation: { type: 'sine' },
          envelope: { attack: 0.002, decay: 1.6, sustain: 0.15, release: 0.9 }, modulationEnvelope: { attack: 0.002, decay: 0.6, sustain: 0.1, release: 0.5 } },
        [new Tone.Tremolo(4, 0.25).start()],
        -10,
        Tone.FMSynth,
      );
    case 'orgao':
      return poli(
        { oscillator: { type: 'custom', partials: [1, 0.7, 0.45, 0, 0.3, 0, 0.15, 0.1] } as never, envelope: { attack: 0.01, decay: 0.05, sustain: 1, release: 0.08 } },
        [new Tone.Chorus(6, 2, 0.3).start()],
        -16,
      );
    case 'acordeao':
      return poli(
        { oscillator: { type: 'fatsquare', count: 2, spread: 14 } as never, envelope: { attack: 0.05, decay: 0.1, sustain: 0.9, release: 0.12 } },
        [new Tone.Filter(2400, 'lowpass')],
        -20,
      );
    case 'violao':
      return poli(
        { oscillator: { type: 'fmtriangle', harmonicity: 3, modulationIndex: 0.8 } as never, envelope: { attack: 0.002, decay: 1.3, sustain: 0, release: 0.5 } },
        [new Tone.Filter(3200, 'lowpass')],
        -9,
      );
    case 'harpa':
      return poli(
        { oscillator: { type: 'custom', partials: [1, 0.35, 0.15, 0.05] } as never, envelope: { attack: 0.003, decay: 2.2, sustain: 0, release: 1.2 } },
        [],
        -9,
      );
    case 'arco': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.09, decay: 0.2, sustain: 0.9, release: 0.25 },
        filterEnvelope: { attack: 0.12, decay: 0.3, sustain: 0.7, release: 0.3, baseFrequency: 500, octaves: 2.5 },
      });
      s.portamento = 0.04;
      s.volume.value = -12;
      return mono(s, [new Tone.Vibrato(5.8, 0.12)]);
    }
    case 'cordas':
      return poli(
        { oscillator: { type: 'fatsawtooth', count: 3, spread: 22 } as never, envelope: { attack: 0.22, decay: 0.3, sustain: 0.85, release: 0.9 } },
        [new Tone.Filter(2200, 'lowpass')],
        -18,
      );
    case 'contrabaixo': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.004, decay: 0.6, sustain: 0.15, release: 0.15 },
        filterEnvelope: { attack: 0.002, decay: 0.15, sustain: 0.3, release: 0.2, baseFrequency: 150, octaves: 2 },
      });
      s.volume.value = -2;
      return mono(s);
    }
    case 'synthbaixo': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.003, decay: 0.2, sustain: 0.6, release: 0.08 },
        filter: { Q: 6, type: 'lowpass', rolloff: -24 },
        filterEnvelope: { attack: 0.002, decay: 0.18, sustain: 0.15, release: 0.1, baseFrequency: 70, octaves: 4 },
      });
      s.volume.value = -8;
      return mono(s);
    }
    case 'metais': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.04, decay: 0.15, sustain: 0.8, release: 0.12 },
        filterEnvelope: { attack: 0.06, decay: 0.25, sustain: 0.55, release: 0.15, baseFrequency: 250, octaves: 3.8 },
      });
      s.portamento = 0.02;
      s.volume.value = -11;
      return mono(s);
    }
    case 'flauta': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'custom', partials: [1, 0.12, 0.05] } as never,
        envelope: { attack: 0.06, decay: 0.1, sustain: 0.9, release: 0.15 },
        filterEnvelope: { attack: 0.05, decay: 0.1, sustain: 1, release: 0.1, baseFrequency: 3000, octaves: 1 },
      });
      s.portamento = 0.03;
      s.volume.value = -6;
      return mono(s, [new Tone.Vibrato(5, 0.06)]);
    }
    case 'clarinete': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.04, decay: 0.1, sustain: 0.85, release: 0.12 },
        filterEnvelope: { attack: 0.05, decay: 0.2, sustain: 0.6, release: 0.1, baseFrequency: 600, octaves: 1.6 },
      });
      s.volume.value = -14;
      return mono(s);
    }
    case 'lead': {
      const s = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.005, decay: 0.2, sustain: 0.7, release: 0.15 },
        filter: { Q: 3, type: 'lowpass', rolloff: -24 },
        filterEnvelope: { attack: 0.005, decay: 0.3, sustain: 0.5, release: 0.2, baseFrequency: 600, octaves: 3 },
      });
      s.portamento = 0.05;
      s.volume.value = -14;
      return mono(s, [new Tone.FeedbackDelay('8n', 0.2)]);
    }
    case 'coral':
      return poli(
        { oscillator: { type: 'fattriangle', count: 3, spread: 18 } as never, envelope: { attack: 0.3, decay: 0.3, sustain: 0.8, release: 1 } },
        [new Tone.Filter({ frequency: 900, type: 'bandpass', Q: 0.8 }), new Tone.Chorus(1.5, 3, 0.6).start()],
        -10,
      );
    case 'marimba':
      return poli(
        { oscillator: { type: 'custom', partials: [1, 0, 0, 0.25] } as never, envelope: { attack: 0.001, decay: 0.45, sustain: 0, release: 0.3 } },
        [],
        -6,
      );
    case 'vibrafone':
      return poli(
        { oscillator: { type: 'custom', partials: [1, 0, 0, 0.1] } as never, envelope: { attack: 0.002, decay: 2.5, sustain: 0, release: 1.5 } },
        [new Tone.Tremolo(5, 0.35).start()],
        -8,
      );
    case 'glock':
      return poli(
        { harmonicity: 3.5, modulationIndex: 2, envelope: { attack: 0.001, decay: 1.4, sustain: 0, release: 1 }, modulationEnvelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.3 } },
        [],
        -12,
        Tone.FMSynth,
      );
    case 'piano':
    default:
      return poli(
        { oscillator: { type: 'fmtriangle', modulationIndex: 1.2, harmonicity: 2 } as any, envelope: { attack: 0.003, decay: 0.9, sustain: 0.15, release: 0.7 } },
        [],
        -10,
      );
  }
}
