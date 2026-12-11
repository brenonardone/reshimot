/**
 * Mede COMO cada nota foi cantada, a partir da curva de altura (quadros YIN):
 *  - vibrato (amplitude em cents e velocidade em Hz);
 *  - ataque fora da altura ("scoop"/bend: a nota começa abaixo e sobe);
 *  - ligação deslizada com a nota anterior (slide/glissando, sem rearticular).
 *
 * Os detectores quebram um deslize em vários pedacinhos curtos; aqui eles são
 * absorvidos pela nota de chegada, que passa a carregar o deslize.
 */
import type { Expressao } from '../midi/types';
import { mediana } from './dsp';
import type { NotaSeg, Quadro } from './yin';

const CURTA = 0.14; // s: pedaço curto o bastante para ser parte de um deslize
const db = (r: number) => 20 * Math.log10(Math.max(r, 1e-9));

export interface NotaComExpressao extends NotaSeg {
  expr?: Expressao;
}

function trecho(q: Quadro[], a: number, b: number): Quadro[] {
  return q.filter((x) => x.t >= a && x.t <= b);
}
const comVoz = (x: Quadro) => x.conf > 0.75 && x.midi > 30 && x.midi < 100;

/** Nível (dB) mediano dos quadros com voz. */
function nivel(q: Quadro[], a: number, b: number): number {
  const v = trecho(q, a, b).filter(comVoz).map((x) => db(x.rms));
  return v.length ? mediana(v) : -120;
}

/** As duas notas estão "coladas", sem queda de volume (não houve nova sílaba)? */
function continua(q: Quadro[], a: NotaSeg, b: NotaSeg): boolean {
  if (b.inicio - a.fim > 0.04) return false;
  const vale = trecho(q, a.fim - 0.03, b.inicio + 0.03);
  if (!vale.length) return true;
  if (vale.some((x) => !comVoz(x))) return false;
  const minVale = Math.min(...vale.map((x) => db(x.rms)));
  const ref = Math.min(nivel(q, a.inicio, a.fim), nivel(q, b.inicio, b.fim));
  return minVale > ref - 4;
}

/** Tempo (ms) em que a altura ficou estritamente entre duas notas, perto da fronteira. */
function tempoEntre(q: Quadro[], de: number, para: number, t: number): number {
  const [lo, hi] = de < para ? [de, para] : [para, de];
  const hop = q.length > 1 ? q[1].t - q[0].t : 0.01;
  const n = trecho(q, t - 0.3, t + 0.3).filter((x) => comVoz(x) && x.midi > lo + 0.35 && x.midi < hi - 0.35).length;
  return n * hop * 1000;
}

/** Vibrato: oscilação periódica da altura no meio da nota. */
export function medirVibrato(q: Quadro[], n: NotaSeg): { cents: number; hz: number } | null {
  const dur = n.fim - n.inicio;
  if (dur < 0.35) return null;
  const pts = trecho(q, n.inicio + Math.max(0.1, dur * 0.2), n.fim - dur * 0.1).filter(comVoz);
  if (pts.length < 20) return null;
  const hop = pts[1].t - pts[0].t;
  // tira a tendência (média móvel ~200 ms) e fica só com a oscilação
  const w = Math.max(3, Math.round(0.1 / hop));
  const res: number[] = [];
  for (let i = w; i < pts.length - w; i++) {
    let s = 0;
    for (let k = i - w; k <= i + w; k++) s += pts[k].midi;
    res.push(pts[i].midi - s / (2 * w + 1));
  }
  if (res.length < 12) return null;
  const rmsDev = Math.sqrt(res.reduce((a, v) => a + v * v, 0) / res.length);
  // cruzamentos por zero com histerese de 5 cents
  let sinal = 0, trocas = 0;
  for (const v of res) {
    const s = v > 0.05 ? 1 : v < -0.05 ? -1 : 0;
    if (s && s !== sinal) {
      if (sinal) trocas++;
      sinal = s;
    }
  }
  const T = res.length * hop;
  const hz = trocas / 2 / T;
  if (trocas < 4 || hz < 3.5 || hz > 9) return null;
  return { cents: Math.round(rmsDev * Math.SQRT2 * 100), hz: Math.round(hz * 10) / 10 };
}

/** Começo da nota fora da altura (só conta se vem de baixo e chega rápido). */
function medirAtaque(q: Quadro[], n: NotaSeg): { ataque: number; ataqueMs: number } | null {
  const pts = trecho(q, n.inicio, Math.min(n.fim, n.inicio + 0.45)).filter(comVoz);
  if (pts.length < 5) return null;
  const d0 = mediana(pts.slice(0, 3).map((x) => x.midi - n.pitch));
  if (d0 > -0.5) return null;
  const k = pts.findIndex((x) => Math.abs(x.midi - n.pitch) < 0.3);
  if (k < 0) return null;
  const ms = (pts[k].t - pts[0].t) * 1000;
  if (ms < 25 || ms > 400) return null;
  return { ataque: Math.round(d0 * 10) / 10, ataqueMs: Math.round(ms) };
}

/**
 * Absorve pedaços de deslize/scoop e mede a expressão de cada nota.
 * Não altera notas separadas por nova sílaba (queda de volume) — só o que foi "ligado".
 */
export function medirExpressao(notas: NotaSeg[], q: Quadro[]): NotaComExpressao[] {
  if (!q.length) return notas;
  const ord = [...notas].sort((a, b) => a.inicio - b.inicio).map((n) => ({ ...n }) as NotaComExpressao);
  const out: NotaComExpressao[] = [];
  let i = 0;
  while (i < ord.length) {
    const prev = out[out.length - 1];
    const ligadaAntes = prev && continua(q, prev, ord[i]);
    // cadeia de pedaços curtos colados que terminam numa nota "de verdade"
    let j = i;
    while (j + 1 < ord.length && ord[j].fim - ord[j].inicio < CURTA && continua(q, ord[j], ord[j + 1])) j++;
    if (j > i) {
      const alvo = ord[j];
      const pedacos = ord.slice(i, j);
      const de = ligadaAntes ? prev.pitch : pedacos[0].pitch;
      const lo = Math.min(de, alvo.pitch) - 0.5, hi = Math.max(de, alvo.pitch) + 0.5;
      const noCaminho = pedacos.every((p) => p.pitch >= lo && p.pitch <= hi);
      if (noCaminho && ligadaAntes && Math.abs(alvo.pitch - prev.pitch) >= 0.5) {
        // deslize da nota anterior até o alvo
        const ms = (alvo.inicio - pedacos[0].inicio) * 1000;
        alvo.expr = { ...alvo.expr, ligada: true, glideMs: Math.round(Math.max(ms, tempoEntre(q, prev.pitch, alvo.pitch, alvo.inicio))) };
        alvo.inicio = pedacos[0].inicio;
        alvo.rms = Math.max(alvo.rms, ...pedacos.map((p) => p.rms));
        i = j;
      } else if (noCaminho && !ligadaAntes && alvo.pitch - pedacos[0].pitch >= 0.5 && alvo.pitch - pedacos[0].pitch <= 4) {
        // scoop/bend: começou abaixo e subiu até a nota
        alvo.expr = { ...alvo.expr, ataque: Math.round((pedacos[0].pitch - alvo.pitch) * 10) / 10, ataqueMs: Math.round((alvo.inicio - pedacos[0].inicio) * 1000) };
        alvo.inicio = pedacos[0].inicio;
        i = j;
      }
    }
    const n = ord[i];
    const p = out[out.length - 1];
    if (p && !n.expr?.ligada && continua(q, p, n) && Math.abs(n.pitch - p.pitch) >= 0.5) {
      const ms = tempoEntre(q, p.pitch, n.pitch, n.inicio);
      n.expr = { ...n.expr, ligada: true, glideMs: Math.round(ms) };
    }
    if (n.expr?.ataque === undefined) {
      const a = medirAtaque(q, n);
      if (a) n.expr = { ...n.expr, ...a };
    }
    const v = medirVibrato(q, n);
    if (v) n.expr = { ...n.expr, vibCents: v.cents, vibHz: v.hz };
    out.push(n);
    i++;
  }
  return out;
}
