/**
 * "Ensinar meu jeito": a partir de exemplos cantados, acha limites pessoais
 * para cada técnica. A "voz normal" serve de referência: o limite fica entre
 * o normal e o exemplo, para não marcar a técnica em tudo.
 */
import type { LimiaresVoz } from '../midi/articulacao';
import type { Art } from '../midi/types';
import { mediana } from './dsp';
import type { NotaComExpressao } from './expressao';

/** Medidas da voz normal (sem técnica). */
export interface Referencia {
  vibCents: number;
  cresDb: number;
  queda: number;
  subidaMs: number;
}

export type Resultado = { ok: true; limiares: LimiaresVoz; resumo: string } | { ok: false; motivo: string };

const max = (v: number[]) => (v.length ? Math.max(...v) : NaN);
const min = (v: number[]) => (v.length ? Math.min(...v) : NaN);
const r1 = (v: number) => Math.round(v * 10) / 10;

export function medirReferencia(notas: NotaComExpressao[]): Referencia | null {
  if (!notas.length) return null;
  const e = notas.map((n) => n.expr ?? {});
  return {
    vibCents: max(e.map((x) => x.vibCents ?? 0)),
    cresDb: max(e.map((x) => Math.abs(x.cresDb ?? 0))),
    queda: min(e.map((x) => x.queda ?? 0)),
    subidaMs: mediana(e.map((x) => x.subidaMs ?? 60)),
  };
}

/** dB de cada nota em relação à mediana do exemplo. */
function dbs(notas: NotaComExpressao[]): number[] {
  const m = mediana(notas.map((n) => n.rms));
  return notas.map((n) => 20 * Math.log10(Math.max(1e-9, n.rms) / Math.max(1e-9, m)));
}

/** Aprende o limite de uma técnica a partir das notas do exemplo. */
export function aprender(tec: Art, notas: NotaComExpressao[], ref: Referencia | null): Resultado {
  if (!notas.length) return { ok: false, motivo: 'Não ouvi nenhuma nota. Cante mais perto do microfone.' };
  const e = notas.map((n) => n.expr ?? {});
  const fraco = (motivo: string): Resultado => ({ ok: false, motivo });
  switch (tec) {
    case 'vibrato': {
      const v = max(e.map((x) => x.vibCents ?? 0));
      if (!(v >= 15)) return fraco('Não percebi a ondulação. Segure a nota uns 2 segundos ondulando bem.');
      if (ref && v < ref.vibCents + 8) return fraco('Ficou parecido com a sua voz normal. Ondule mais.');
      const lim = ref ? (v + ref.vibCents) / 2 : v * 0.7;
      return { ok: true, limiares: { vibCents: Math.round(lim) }, resumo: `vibrato de ${v} cents` };
    }
    case 'slide': {
      const v = max(e.filter((x) => x.ligada).map((x) => x.glideMs ?? 0));
      if (!(v >= 30)) return fraco('Não ouvi um deslize. Escorregue de uma nota para outra sem parar a voz.');
      return { ok: true, limiares: { glideMs: Math.round(Math.max(30, v * 0.5)) }, resumo: `deslize de ${v} ms` };
    }
    case 'bend': {
      const v = min(e.map((x) => x.ataque ?? 0));
      if (!(v <= -0.4)) return fraco('Não percebi a nota vindo de baixo. Comece mais grave e suba.');
      return { ok: true, limiares: { ataque: r1(Math.min(-0.4, v * 0.6)) }, resumo: `começou ${r1(-v)} semitom abaixo` };
    }
    case 'ghost': {
      if (notas.length < 3) return fraco('Preciso de pelo menos 3 notas: alterne forte e bem fraquinho.');
      const v = min(dbs(notas));
      if (!(v <= -5)) return fraco('As notas fracas ficaram fortes demais. Quase sussurre.');
      return { ok: true, limiares: { ghostDb: r1(Math.min(-4, v * 0.6)) }, resumo: `${r1(-v)} dB mais fraca` };
    }
    case 'acento': {
      if (notas.length < 3) return fraco('Preciso de pelo menos 3 notas: alterne normal e bem forte.');
      const v = max(dbs(notas));
      if (!(v >= 2.5)) return fraco('Não ouvi diferença de força. Cante a nota acentuada bem mais forte.');
      return { ok: true, limiares: { acentoDb: r1(Math.max(2, v * 0.6)) }, resumo: `${r1(v)} dB mais forte` };
    }
    case 'staccato': {
      const curtas = e.filter((x) => x.curta && x.subidaMs !== undefined);
      if (curtas.length < 2) return fraco('Faça notas curtas com pausa entre elas: "ta . ta . ta".');
      const v = max(curtas.map((x) => x.subidaMs!));
      const lim = ref ? Math.max(v + 5, (v + ref.subidaMs) / 2) : v + 15;
      return { ok: true, limiares: { subidaMs: Math.round(lim) }, resumo: `ataque em ${v} ms` };
    }
    case 'fall': {
      const v = min(e.map((x) => x.queda ?? 0));
      if (!(v <= -0.6)) return fraco('Não ouvi a nota caindo. Deixe a voz despencar no fim.');
      return { ok: true, limiares: { queda: r1(Math.min(-0.6, v * 0.6)) }, resumo: `caiu ${r1(-v)} semitons` };
    }
    case 'crescendo': {
      const v = max(e.map((x) => x.cresDb ?? -99));
      if (!(v >= 3)) return fraco('O volume não cresceu. Comece bem fraco e termine forte, numa nota só.');
      const lim = ref ? Math.max(ref.cresDb + 2, (v + ref.cresDb) / 2) : v * 0.6;
      return { ok: true, limiares: { cresDb: r1(lim) }, resumo: `cresceu ${r1(v)} dB` };
    }
    case 'legato':
      return fraco('O legato não precisa de exemplo: é qualquer troca de nota sem nova sílaba.');
  }
}
