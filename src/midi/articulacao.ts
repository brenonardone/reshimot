/**
 * Articulações: transforma COMO a nota foi cantada em técnica do instrumento.
 *   vibrato  — a voz ondulou          → pitch bend senoidal
 *   slide    — deslizou da anterior   → bend saindo da nota anterior
 *   bend     — começou abaixo e subiu → bend (guitarra) / scoop (sopros)
 *   ghost    — bem mais fraca e curta → velocity baixa e nota curta
 *   acento   — bem mais forte         → velocity alta
 * Cada perfil diz quais aceita; o resto é ignorado. Função pura.
 */
import { mediana } from '../audio/dsp';
import type { Art, MidiNote, Profile, RawNote, Realismo, RenderSettings } from './types';

const msB = (ms: number, bpm: number) => (ms / 1000) * (bpm / 60);
const clampVel = (v: number) => Math.max(1, Math.min(127, Math.round(v)));
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Limiares por nível de realismo (índice 1 = médio, 2 = total). */
const LIMIARES = {
  1: { vibCents: 35, ataque: -0.8, glideMs: 60, ghostDb: -11, acentoDb: 5, slideMax: 7 },
  2: { vibCents: 22, ataque: -0.5, glideMs: 35, ghostDb: -7, acentoDb: 3, slideMax: 12 },
} as const;

/** Nome mostrado (bend vira "Scoop" em sopros e vozes). */
export function nomeArt(a: Art, prof?: Profile): string {
  if (a === 'bend' && prof && (prof.categoria === 'Sopros' || prof.categoria === 'Vozes')) return 'Scoop';
  return { vibrato: 'Vibrato', slide: 'Slide', bend: 'Bend', ghost: 'Ghost', acento: 'Acento' }[a];
}
export const SIMBOLO_ART: Record<Art, string> = { vibrato: '~', slide: '↗', bend: '⤴', ghost: '°', acento: '>' };

/** Diferença de volume (dB) da nota para as vizinhas (±2 batidas). */
function dbVizinhas(n: RawNote, todas: RawNote[]): number | null {
  const viz = todas.filter((o) => o !== n && Math.abs(o.start - n.start) <= 2).map((o) => o.rms);
  if (viz.length < 2 || n.rms <= 0) return null;
  return 20 * Math.log10(n.rms / Math.max(1e-9, mediana(viz)));
}

/** Decide as articulações automáticas de uma nota crua. */
export function articulacoesAuto(n: RawNote, todas: RawNote[], nivel: Realismo): Set<Art> {
  const out = new Set<Art>();
  if (!nivel) return out;
  const L = LIMIARES[nivel];
  const e = n.expr ?? {};
  if ((e.vibCents ?? 0) >= L.vibCents) out.add('vibrato');
  if (e.ligada && (e.glideMs ?? 0) >= L.glideMs) out.add('slide');
  if (!e.ligada && e.ataque !== undefined && e.ataque <= L.ataque) out.add('bend');
  const d = dbVizinhas(n, todas);
  if (d !== null && d <= L.ghostDb) out.add('ghost');
  else if (d !== null && d >= L.acentoDb) out.add('acento');
  return out;
}

const sobrepoe = (a: MidiNote, b: MidiNote) => a !== b && a.start < b.start + b.dur - 1e-3 && b.start < a.start + a.dur - 1e-3;

/** Aplica as articulações às notas já renderizadas (antes do swing/humanização). */
export function aplicarArticulacoes(notas: MidiNote[], cruas: RawNote[], prof: Profile, s: RenderSettings): MidiNote[] {
  const aceitas = new Set(prof.articulacoes ?? []);
  if (!aceitas.size || prof.bateria) return notas;
  const nivel = (s.realismo ?? 1) as Realismo;
  const porId = new Map(cruas.map((r) => [r.id, r]));
  const ord = [...notas].sort((a, b) => a.start - b.start);
  return ord.map((n, i) => {
    const r = porId.get(n.id);
    if (!r) return n;
    const arts = articulacoesAuto(r, cruas, nivel);
    for (const [a, v] of Object.entries(r.art ?? {}) as [Art, boolean][]) v ? arts.add(a) : arts.delete(a);
    for (const a of [...arts]) if (!aceitas.has(a)) arts.delete(a);
    if (arts.has('ghost') && arts.has('acento')) arts.delete(r.art?.acento ? 'ghost' : 'acento');
    if (arts.has('slide')) arts.delete('bend');
    // pitch bend vale para o canal todo: só em nota que soa sozinha
    const sozinha = !ord.some((o) => sobrepoe(o, n));
    const e = r.expr ?? {};
    let deslize: { de: number; dur: number } | null = null;
    if (arts.has('slide')) {
      const prev = [...ord.slice(0, i)].reverse().find((o) => o.start + o.dur >= n.start - 0.5 && o.pitch !== n.pitch);
      const dif = prev ? prev.pitch - n.pitch : 0;
      if (!prev || !sozinha || Math.abs(dif) > (nivel === 2 ? 12 : LIMIARES[1].slideMax) || !dif) arts.delete('slide');
      else deslize = { de: dif, dur: msB(lim(e.glideMs ?? 120, 50, 300), s.bpm) };
    }
    if (arts.has('bend')) {
      if (!sozinha) arts.delete('bend');
      else deslize = { de: lim(Math.round((e.ataque ?? -1) * 2) / 2, -2, -0.5), dur: msB(lim(e.ataqueMs ?? 120, 60, 300), s.bpm) };
    }
    if (arts.has('vibrato') && !sozinha) arts.delete('vibrato');
    if (!arts.size) return n;

    let { velocity, dur } = n;
    if (arts.has('ghost')) {
      velocity = Math.min(velocity, 30);
      dur = Math.min(dur, Math.max(msB(90, s.bpm), 0.25));
    }
    if (arts.has('acento')) velocity = clampVel(Math.max(velocity + 15, 105));

    const bends = curva(dur, s.bpm, deslize, arts.has('vibrato') ? { cents: lim(e.vibCents ?? 40, 20, 80), hz: lim(e.vibHz ?? 5.5, 4, 8) } : null);
    return { ...n, velocity, dur, art: [...arts], ...(bends ? { bends } : {}) };
  });
}

/** Gera a curva de pitch bend (pontos a cada ~25 ms, terminando em 0). */
function curva(dur: number, bpm: number, deslize: { de: number; dur: number } | null, vib: { cents: number; hz: number } | null): [number, number][] | null {
  if (!deslize && !vib) return null;
  const passo = msB(25, bpm);
  const segPorBatida = 60 / bpm;
  const vibIni = Math.max(deslize?.dur ?? 0, Math.min(dur * 0.25, msB(250, bpm)));
  const subida = msB(150, bpm);
  const pts: [number, number][] = [];
  for (let t = 0; t < dur - 1e-6; t += passo) {
    let v = 0;
    if (deslize && t < deslize.dur) {
      const x = t / deslize.dur;
      v += deslize.de * (0.5 + 0.5 * Math.cos(Math.PI * x)); // suave: sai da altura antiga e chega na nova
    }
    if (vib && t >= vibIni) {
      const amp = (vib.cents / 100) * Math.min(1, (t - vibIni) / subida);
      v += amp * Math.sin(2 * Math.PI * vib.hz * (t - vibIni) * segPorBatida);
    }
    pts.push([t, Math.round(v * 1000) / 1000]);
  }
  pts.push([dur, 0]);
  return pts;
}
