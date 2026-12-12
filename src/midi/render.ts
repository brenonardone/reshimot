import { mediana, prng } from '../audio/dsp';
import { ajustarAEscala, corrigirAfinacao, GRADES } from './theory';
import { aplicarArticulacoes } from './articulacao';
import type { DrumKind, DrumHit, MidiNote, Profile, RawNote, RenderSettings } from './types';

/** Converte ms em batidas no andamento dado. */
export const msParaBatidas = (ms: number, bpm: number) => (ms / 1000) * (bpm / 60);

/** Leva a altura para dentro da faixa do instrumento, oitava por oitava. */
export function dobrarNaFaixa(p: number, [lo, hi]: [number, number]): number {
  while (p < lo) p += 12;
  while (p > hi) p -= 12;
  if (p < lo) p = lo; // faixa menor que uma oitava
  return p;
}

/** Velocity "natural" a partir do RMS: o mais forte da camada ≈ 110, cada dB abaixo tira ~2.5. */
export function velocityDoRms(rms: number, rmsMax: number): number {
  if (rms <= 0 || rmsMax <= 0) return 64;
  const db = 20 * Math.log10(rms / rmsMax);
  return clampVel(110 + db * 2.5);
}

export const clampVel = (v: number) => Math.max(1, Math.min(127, Math.round(v)));

/** Etapa 1: altura conforme o perfil (oitava, faixa) — devolve notas ainda com tempos crus. */
export function aplicarAltura(notes: RawNote[], prof: Profile, s: RenderSettings): MidiNote[] {
  const rmsMax = Math.max(1e-9, ...notes.map((n) => n.rms));
  // desconta a afinação de quem cantou (as notas à mão já estão na grade)
  const auto = notes.filter((n) => !n.manual);
  const corrigida = new Map(corrigirAfinacao(auto).map((p, i) => [auto[i].id, p]));
  return notes.map((n) => {
    const pitch = corrigida.get(n.id) ?? n.pitch;
    // "Ajustar à escala": a nota desafinada vai para o grau da escala mais próximo
    const base = !n.manual && s.ajustarEscala ? ajustarAEscala(pitch, s.key, s.scale) : Math.round(pitch);
    return {
      id: n.id,
      pitch: dobrarNaFaixa(base + prof.oitava * 12, prof.faixa),
      start: n.start,
      dur: n.dur,
      velocity: velocityDoRms(n.rms, rmsMax),
    };
  });
}

/** Junta notas de mesma altura muito próximas (Pad, Sopros). */
export function juntarProximas(notes: MidiNote[], gapBatidas: number): MidiNote[] {
  if (gapBatidas <= 0) return notes;
  const out: MidiNote[] = [];
  for (const n of [...notes].sort((a, b) => a.start - b.start)) {
    const prev = [...out].reverse().find((o) => o.pitch === n.pitch);
    if (prev && n.start - (prev.start + prev.dur) <= gapBatidas && n.start >= prev.start) {
      prev.dur = Math.max(prev.dur, n.start + n.dur - prev.start);
      prev.velocity = Math.max(prev.velocity, n.velocity);
    } else out.push({ ...n });
  }
  return out;
}

/** Limita a polifonia. Com 1 voz: notas sobrepostas são cortadas e, se começam juntas, fica a mais forte. */
export function limitarPolifonia(notes: MidiNote[], max: number): MidiNote[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start || b.velocity - a.velocity);
  if (max <= 1) {
    const out: MidiNote[] = [];
    for (const n of sorted) {
      const prev = out[out.length - 1];
      if (prev && n.start < prev.start + 1e-6) continue; // mesmo início: mantém a mais forte
      if (prev && prev.start + prev.dur > n.start) prev.dur = n.start - prev.start;
      out.push({ ...n });
    }
    return out;
  }
  const out: MidiNote[] = [];
  for (const n of sorted) {
    const soando = out.filter((o) => o.start + o.dur > n.start + 1e-6);
    if (soando.length >= max) continue;
    out.push({ ...n });
  }
  return out;
}

/** Legato: estende cada nota até a próxima (se o intervalo for menor que 1 tempo). */
export function aplicarLegato(notes: MidiNote[]): MidiNote[] {
  const s = [...notes].sort((a, b) => a.start - b.start);
  return s.map((n, i) => {
    const prox = s.slice(i + 1).find((o) => o.start > n.start + 1e-6);
    if (prox && prox.start - (n.start + n.dur) < 1) return { ...n, dur: Math.max(n.dur, prox.start - n.start) };
    return n;
  });
}

/** Quantização com força 0–1 (início e fim puxados para a grade). */
export function quantizar(notes: MidiNote[], grade: number, forca: number): MidiNote[] {
  if (grade <= 0 || forca <= 0) return notes;
  const q = (t: number) => t + (Math.round(t / grade) * grade - t) * forca;
  return notes.map((n) => {
    const ini = Math.max(0, q(n.start));
    let fim = q(n.start + n.dur);
    // nota curta não pode sumir: mantém pelo menos meia grade (com força total, uma grade)
    const min = grade * (forca >= 0.999 ? 1 : 0.5);
    if (fim - ini < min) fim = ini + Math.max(min * forca, Math.min(n.dur, min));
    return { ...n, start: ini, dur: fim - ini };
  });
}

/**
 * Swing: atrasa as colcheias (ou semicolcheias) de contratempo.
 * `swing` = % do par ocupado pela 1ª nota (50 = reto, 66 ≈ tercina/shuffle).
 * É um "warp" contínuo do tempo, então durações também acompanham.
 */
export function aplicarSwing(t: number, swing: number, swingGrade: 8 | 16): number {
  if (Math.abs(swing - 50) < 1e-6) return t;
  const par = swingGrade === 16 ? 0.5 : 1; // um par de colcheias = 1 batida
  const s = swing / 100;
  const k = Math.floor(t / par + 1e-9);
  const f = t / par - k;
  const g = f < 0.5 ? (f / 0.5) * s : s + ((f - 0.5) / 0.5) * (1 - s);
  return (k + g) * par;
}

export function swingNotas(notes: MidiNote[], swing: number, swingGrade: 8 | 16): MidiNote[] {
  if (Math.abs(swing - 50) < 1e-6) return notes;
  return notes.map((n) => {
    const a = aplicarSwing(n.start, swing, swingGrade);
    const b = aplicarSwing(n.start + n.dur, swing, swingGrade);
    return { ...n, start: a, dur: Math.max(0.02, b - a) };
  });
}

/**
 * Expressão 0–100%: 0 = todas as notas com a mesma força, 50 = como cantado,
 * 100 = diferenças dobradas. O centro é a mediana da camada.
 */
export function aplicarExpressao(notes: MidiNote[], expressao: number): MidiNote[] {
  if (!notes.length || expressao === 50) return notes;
  const centro = mediana(notes.map((n) => n.velocity));
  const k = Math.max(0, expressao) / 50;
  return notes.map((n) => ({ ...n, velocity: clampVel(centro + (n.velocity - centro) * k) }));
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Humanizar: pequena variação de tempo (±ms) e de velocity. Determinística por
 * nota + semente, para o loop soar igual a cada volta (e mudar no "surpreenda-me").
 */
export function humanizar(notes: MidiNote[], tempoMs: number, velocity: number, seed: number, bpm: number): MidiNote[] {
  if (tempoMs <= 0 && velocity <= 0) return notes;
  return notes.map((n) => {
    const r = prng(hashId(n.id) ^ seed);
    const dt = msParaBatidas((r() * 2 - 1) * tempoMs, bpm);
    const dv = (r() * 2 - 1) * velocity;
    const start = Math.max(0, n.start + dt);
    return { ...n, start, dur: Math.max(0.02, n.dur - (start - n.start) * 0.5), velocity: clampVel(n.velocity + dv) };
  });
}

export interface RenderOpts {
  /** Sem swing e humanização (usado pelo piano roll para editar na grade). */
  semGroove?: boolean;
}

/** Pipeline completo: voz detectada → notas MIDI do instrumento. Função pura. */
export function renderizar(notes: RawNote[], prof: Profile, s: RenderSettings, opts: RenderOpts = {}): MidiNote[] {
  let out = aplicarAltura(notes, prof, s);
  const minBat = msParaBatidas(prof.notaMinimaMs, s.bpm);
  out = out.filter((n) => n.dur >= minBat);
  out = juntarProximas(out, msParaBatidas(prof.juntarMs, s.bpm));
  out = quantizar(out, GRADES[s.grade].batidas, s.forca);
  out = limitarPolifonia(out, prof.polifonia);
  if (prof.legato) out = aplicarLegato(out);
  out = aplicarExpressao(out, s.expressao);
  out = out.map((n) => ({
    ...n,
    dur: Math.max(0.02, n.dur * prof.gate),
    velocity: clampVel(n.velocity + prof.velocityExtra),
  }));
  out = aplicarArticulacoes(out, notes, prof, s);
  if (!opts.semGroove) {
    out = swingNotas(out, s.swing, s.swingGrade);
    out = humanizar(out, s.humanizar.tempoMs, s.humanizar.velocity, s.humanizar.seed, s.bpm);
  }
  return out.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/** Bateria: ataques → notas GM no canal 10 (bumbo 36, caixa 38, chimbal 42). Sem altura. */
export function renderizarBateria(hits: DrumHit[], prof: Profile, s: RenderSettings, opts: RenderOpts = {}): MidiNote[] {
  const mapa = { ...MAPA_GM, ...prof.mapaBateria };
  const rmsMax = Math.max(1e-9, ...hits.map((h) => h.rms));
  let out: MidiNote[] = hits.map((h) => ({ id: h.id, pitch: mapa[h.kind], start: h.start, dur: h.kind === 'crash' ? 1 : 0.25, velocity: velocityDoRms(h.rms, rmsMax) }));
  const g = GRADES[s.grade].batidas;
  if (g > 0 && s.forca > 0) out = out.map((n) => ({ ...n, start: Math.max(0, n.start + (Math.round(n.start / g) * g - n.start) * s.forca) }));
  // mesma peça duas vezes no mesmo lugar (após quantizar): fica a mais forte
  const vistos = new Map<string, MidiNote>();
  for (const n of out) {
    const k = `${n.pitch}@${n.start.toFixed(3)}`;
    const v = vistos.get(k);
    if (!v || v.velocity < n.velocity) vistos.set(k, n);
  }
  out = aplicarExpressao([...vistos.values()], s.expressao).map((n) => ({ ...n, velocity: clampVel(n.velocity + prof.velocityExtra) }));
  if (!opts.semGroove) {
    out = swingNotas(out, s.swing, s.swingGrade).map((n) => ({ ...n, dur: n.pitch === mapa.crash ? 1 : 0.25 }));
    out = humanizar(out, s.humanizar.tempoMs, s.humanizar.velocity, s.humanizar.seed, s.bpm);
  }
  return out.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/** Notas GM padrão das peças (canal 10). */
export const MAPA_GM: Record<DrumKind, number> = { kick: 36, snare: 38, hat: 42, crash: 49 };
export const NOMES_PECAS: Record<DrumKind, string> = { kick: 'Bumbo', snare: 'Caixa', hat: 'Chimbal', crash: 'Prato' };
