/**
 * Articulações: transforma COMO a nota foi cantada em técnica do instrumento.
 *   vibrato   — a voz ondulou              → pitch bend senoidal
 *   slide     — deslizou da anterior       → bend saindo da nota anterior
 *   bend      — começou abaixo e subiu     → bend (guitarra) / scoop (sopros)
 *   ghost     — bem mais fraca             → velocity baixa e nota curta
 *   acento    — bem mais forte             → velocity alta
 *   staccato  — curta e solta ("ta . ta")  → nota encurtada
 *   legato    — ligada sem nova sílaba     → anterior emenda nesta, ataque mais suave (hammer-on)
 *   fall      — a altura cai no fim        → bend descendo no fim
 *   crescendo — o volume cresce na nota    → curva de expressão (CC11)
 * Cada perfil diz quais aceita; o resto é ignorado. Função pura.
 */
import { mediana } from '../audio/dsp';
import type { Art, MidiNote, Profile, RawNote, Realismo, RenderSettings } from './types';

const msB = (ms: number, bpm: number) => (ms / 1000) * (bpm / 60);
const clampVel = (v: number) => Math.max(1, Math.min(127, Math.round(v)));
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Limiares por nível de realismo (1 = médio, 2 = total). */
const LIMIARES = {
  1: { vibCents: 35, ataque: -0.8, glideMs: 60, ghostDb: -11, acentoDb: 5, slideMax: 7, queda: -1.5, cresDb: 6, subidaMs: 45, staccatoSeco: true },
  2: { vibCents: 22, ataque: -0.5, glideMs: 35, ghostDb: -7, acentoDb: 3, slideMax: 12, queda: -0.8, cresDb: 4, subidaMs: 60, staccatoSeco: false },
} as const;

/** Limiares aprendidos com a voz da pessoa ("Ensinar meu jeito"); valem como nível Médio. */
export interface LimiaresVoz {
  vibCents?: number;
  glideMs?: number;
  ataque?: number;
  ghostDb?: number;
  acentoDb?: number;
  subidaMs?: number;
  queda?: number;
  cresDb?: number;
}
let pessoais: LimiaresVoz = {};
export function usarLimiaresVoz(l: LimiaresVoz | undefined) {
  pessoais = { ...(l ?? {}) };
}

/** No Total, os limites pessoais ficam mais sensíveis. */
const SENSIBILIDADE: Required<LimiaresVoz> = { vibCents: 0.75, glideMs: 0.7, ataque: 0.7, ghostDb: 0.7, acentoDb: 0.7, subidaMs: 1.3, queda: 0.6, cresDb: 0.7 };

function limiares(nivel: 1 | 2) {
  const L: { -readonly [K in keyof (typeof LIMIARES)[1]]: (typeof LIMIARES)[1][K] extends boolean ? boolean : number } = { ...LIMIARES[nivel] };
  for (const [k, v] of Object.entries(pessoais) as [keyof LimiaresVoz, number][]) {
    if (v === undefined || !Number.isFinite(v)) continue;
    L[k] = nivel === 2 ? v * SENSIBILIDADE[k] : v;
  }
  return L;
}

const CORDAS_DEDILHADAS = new Set(['violao', 'guitarra', 'baixo', 'contrabaixo']);

/** Nome mostrado (depende do instrumento: bend vira "Scoop" nos sopros, legato vira "Hammer-on" nas cordas dedilhadas). */
export function nomeArt(a: Art, prof?: Profile): string {
  if (a === 'bend' && prof && (prof.categoria === 'Sopros' || prof.categoria === 'Vozes')) return 'Scoop';
  if (a === 'legato' && prof && CORDAS_DEDILHADAS.has(prof.id)) return 'Hammer-on';
  return {
    vibrato: 'Vibrato', slide: 'Slide', bend: 'Bend', ghost: 'Ghost', acento: 'Acento',
    staccato: 'Staccato', legato: 'Legato', fall: 'Fall', crescendo: 'Crescendo',
  }[a];
}
export const SIMBOLO_ART: Record<Art, string> = {
  vibrato: '~', slide: '↗', bend: '⤴', ghost: '°', acento: '>', staccato: '·', legato: '⌒', fall: '↘', crescendo: '<',
};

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
  const L = limiares(nivel);
  const e = n.expr ?? {};
  if ((e.vibCents ?? 0) >= L.vibCents) out.add('vibrato');
  if (e.ligada) out.add((e.glideMs ?? 0) >= L.glideMs ? 'slide' : 'legato');
  if (!e.ligada && e.ataque !== undefined && e.ataque <= L.ataque) out.add('bend');
  if (e.queda !== undefined && e.queda <= L.queda) out.add('fall');
  if ((e.cresDb ?? 0) >= L.cresDb) out.add('crescendo');
  const seco = e.subidaMs !== undefined ? e.subidaMs <= L.subidaMs : !!e.seco;
  if (e.curta && (seco || !L.staccatoSeco)) out.add('staccato');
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
  /** Notas que devem emendar na seguinte (legato): id → novo fim. */
  const emendar = new Map<string, number>();
  const anterior = (i: number) => [...ord.slice(0, i)].reverse().find((o) => o.start < ord[i].start - 1e-6 && o.start + o.dur >= ord[i].start - 0.5);

  const out = ord.map((n, i) => {
    const r = porId.get(n.id);
    if (!r) return n;
    const arts = articulacoesAuto(r, cruas, nivel);
    for (const [a, v] of Object.entries(r.art ?? {}) as [Art, boolean][]) v ? arts.add(a) : arts.delete(a);
    for (const a of [...arts]) if (!aceitas.has(a)) arts.delete(a);
    // se o instrumento não desliza, a ligação vira legato
    if (r.expr?.ligada && !arts.has('slide') && aceitas.has('legato') && r.art?.legato !== false && nivel) arts.add('legato');
    if (arts.has('ghost') && arts.has('acento')) arts.delete(r.art?.acento ? 'ghost' : 'acento');
    if (arts.has('slide')) arts.delete('bend'), arts.delete('legato');
    // pitch bend vale para o canal todo: só em nota que soa sozinha
    const sozinha = !ord.some((o) => sobrepoe(o, n));
    const e = r.expr ?? {};
    let deslize: { de: number; dur: number } | null = null;
    const prev = anterior(i);
    if (arts.has('slide')) {
      const dif = prev ? prev.pitch - n.pitch : 0;
      if (!prev || !sozinha || Math.abs(dif) > (nivel === 2 ? 12 : LIMIARES[1].slideMax) || !dif) arts.delete('slide');
      else deslize = { de: dif, dur: msB(lim(e.glideMs ?? 120, 50, 300), s.bpm) };
    }
    if (arts.has('bend')) {
      if (!sozinha) arts.delete('bend');
      else deslize = { de: lim(Math.round((e.ataque ?? -1) * 2) / 2, -2, -0.5), dur: msB(lim(e.ataqueMs ?? 120, 60, 300), s.bpm) };
    }
    if (arts.has('legato')) {
      if (!prev) arts.delete('legato');
      else emendar.set(prev.id, n.start);
    }
    if (arts.has('vibrato') && !sozinha) arts.delete('vibrato');
    if (arts.has('fall') && !sozinha) arts.delete('fall');
    if (!arts.size) return n;

    let { velocity, dur } = n;
    if (arts.has('staccato')) dur = Math.max(msB(60, s.bpm), Math.min(dur * 0.5, 0.25));
    if (arts.has('ghost')) {
      velocity = Math.min(velocity, 30);
      dur = Math.min(dur, Math.max(msB(90, s.bpm), 0.25));
    }
    if (arts.has('acento')) velocity = clampVel(Math.max(velocity + 15, 105));
    if (arts.has('legato')) velocity = clampVel(velocity * 0.85);

    const queda = arts.has('fall') ? { para: lim(Math.round((e.queda ?? -3) * 2) / 2, -7, -1), dur: Math.min(dur * 0.6, msB(lim(e.quedaMs ?? 200, 80, 400), s.bpm)) } : null;
    const vib = arts.has('vibrato') ? { cents: lim(e.vibCents ?? 40, 20, 80), hz: lim(e.vibHz ?? 5.5, 4, 8) } : null;
    const bends = curvaBend(dur, s.bpm, deslize, vib, queda);
    const cc11 = arts.has('crescendo') ? curvaCrescendo(dur, e.cresDb ?? 9) : null;
    return { ...n, velocity, dur, art: [...arts], ...(bends ? { bends } : {}), ...(cc11 ? { cc11 } : {}) };
  });
  // legato: a anterior emenda até o começo desta (sem encavalar)
  return out.map((n) => {
    const fim = emendar.get(n.id);
    if (fim === undefined || n.art?.includes('staccato') || n.start + n.dur >= fim) return n;
    return { ...n, dur: fim - n.start, ...(n.bends ? { bends: n.bends.map(([t, v], k, a) => (k === a.length - 1 && v === 0 ? [fim - n.start, 0] : [t, v])) } : {}) };
  });
}

/** Curva de pitch bend (pontos a cada ~25 ms). Termina em 0, ou na queda do fall. */
function curvaBend(
  dur: number,
  bpm: number,
  deslize: { de: number; dur: number } | null,
  vib: { cents: number; hz: number } | null,
  queda: { para: number; dur: number } | null,
): [number, number][] | null {
  if (!deslize && !vib && !queda) return null;
  const passo = msB(25, bpm);
  const segPorBatida = 60 / bpm;
  const vibIni = Math.max(deslize?.dur ?? 0, Math.min(dur * 0.25, msB(250, bpm)));
  const vibFim = queda ? dur - queda.dur : dur;
  const subida = msB(150, bpm);
  const pts: [number, number][] = [];
  for (let t = 0; t < dur - 1e-6; t += passo) {
    let v = 0;
    if (deslize && t < deslize.dur) v += deslize.de * (0.5 + 0.5 * Math.cos((Math.PI * t) / deslize.dur)); // sai da altura antiga e chega na nova
    if (vib && t >= vibIni && t < vibFim) {
      const amp = (vib.cents / 100) * Math.min(1, (t - vibIni) / subida);
      v += amp * Math.sin(2 * Math.PI * vib.hz * (t - vibIni) * segPorBatida);
    }
    if (queda && t > dur - queda.dur) v += queda.para * ((t - (dur - queda.dur)) / queda.dur) ** 2; // cai acelerando
    pts.push([t, Math.round(v * 1000) / 1000]);
  }
  pts.push([dur, queda ? queda.para : 0]);
  return pts;
}

/** Crescendo: expressão sobe de ~40% até 100% ao longo da nota (mais forte = sobe mais). */
function curvaCrescendo(dur: number, cresDb: number): [number, number][] {
  const ini = lim(Math.pow(10, -lim(cresDb, 4, 18) / 20), 0.2, 0.7);
  const pts: [number, number][] = [];
  for (let k = 0; k <= 8; k++) {
    const x = k / 8;
    pts.push([dur * x * 0.9, Math.round((ini + (1 - ini) * x) * 1000) / 1000]);
  }
  return pts;
}
