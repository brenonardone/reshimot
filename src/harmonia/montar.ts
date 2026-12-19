/** Junta estado + teoria + arpejador: o que tocar, exportar ou levar para o Estúdio. */
import type { MidiNote } from '../midi/types';
import { nomeCifra, type Cifra } from './cifra';
import { arpejar } from './arpejador';
import { getH, harmonia, progressaoVista, type EstadoHarmonia } from './estado';
import { comoMidiNote, midiHarmonia, notasDosAcordes, projetoDaHarmonia, type TrechoAcorde } from './midi';
import type { Progressao } from './progressoes';
import { atualizarLoop, definirAoMudar, pararLoop, tocarLoop } from './tocador';

// o loop parou por fora (ex.: o Estúdio começou a tocar)
definirAoMudar((tocando) => {
  if (!tocando && getH().tocando) harmonia.setState({ tocando: null });
});

export const trechosDaProgressao = (p: Progressao): TrechoAcorde[] => p.acordes.map((a) => ({ cifra: a.cifra, inicio: a.inicio, dur: a.dur }));
export const trechosDoAcorde = (c: Cifra): TrechoAcorde[] => [{ cifra: c, inicio: 0, dur: 4 }];

interface Montagem {
  acordes: MidiNote[];
  arpejo: MidiNote[];
  trechos: TrechoAcorde[];
  batidas: number;
  nome: string;
  tom: number;
  modo: 'maior' | 'menor';
}

/** Notas de uma progressão (só acordes). `semSwing` = para o Estúdio, que aplica o swing no groove. */
export function montarProgressao(p: Progressao, e: EstadoHarmonia = getH(), semSwing = false): Montagem {
  const v = progressaoVista(p, e.ajustes[p.id]);
  const trechos = trechosDaProgressao(v);
  return {
    acordes: notasDosAcordes(trechos, { ritmo: e.ritmo, inversao: e.ajustes[p.id]?.inversao ?? 0, swing: semSwing ? 50 : e.swing }),
    arpejo: [],
    trechos,
    batidas: v.batidas,
    nome: v.acordes.map((a) => a.nome).join(' '),
    tom: v.tom,
    modo: v.modo,
  };
}

/** Notas do arpejador (acorde ou progressão escolhida), com ou sem os acordes junto. */
export function montarArpejo(e: EstadoHarmonia = getH(), semSwing = false): Montagem | null {
  const prog = e.arp.fonte === 'progressao' ? e.escolhida : null;
  const v = prog ? progressaoVista(prog, e.ajustes[prog.id]) : null;
  const trechos = v ? trechosDaProgressao(v) : e.acorde ? trechosDoAcorde(e.acorde) : null;
  if (!trechos) return null;
  const swing = semSwing ? 50 : e.swing;
  const arpejo = arpejar(trechos, { ...e.arp, swing }).map(comoMidiNote);
  const acordes = e.arp.comAcordes ? notasDosAcordes(trechos, { ritmo: 'longo', inversao: prog ? (e.ajustes[prog.id]?.inversao ?? 0) : 0, swing, forca: 62 }) : [];
  return {
    acordes,
    arpejo,
    trechos,
    batidas: v ? v.batidas : 4,
    nome: `arpejo ${v ? v.acordes.map((a) => a.nome).join(' ') : nomeCifra(e.acorde!)}`,
    tom: v ? v.tom : (e.acorde?.raiz ?? 0),
    modo: v ? v.modo : /^m(?!aj)/.test(e.acorde?.base ?? '') ? 'menor' : 'maior',
  };
}

/** O que deve estar tocando agora, conforme o estado. */
function montagemAtual(e: EstadoHarmonia): Montagem | null {
  if (!e.tocando) return null;
  if (e.tocando === 'arpejo') return montarArpejo(e);
  const p = e.progressoes.find((x) => x.id === e.tocando) ?? (e.escolhida?.id === e.tocando ? e.escolhida : null);
  return p ? montarProgressao(p, e) : null;
}

function estadoTocador(m: Montagem, e: EstadoHarmonia) {
  return {
    faixas: [
      { notas: m.acordes, canal: 0 },
      { notas: m.arpejo, canal: 1 },
    ],
    batidas: m.batidas,
    bpm: e.bpm,
    som: e.som,
    somInterno: e.somInterno,
    saidaMidi: e.saidaMidi,
  };
}

/** Liga/desliga o loop de `alvo` (id da progressão ou 'arpejo'). */
export async function alternarLoop(alvo: string) {
  const e = getH();
  if (e.tocando === alvo) {
    pararLoop();
    return;
  }
  harmonia.setState({ tocando: alvo });
  const m = montagemAtual(getH());
  if (!m) return harmonia.setState({ tocando: null });
  await tocarLoop(estadoTocador(m, getH()));
}

export function pararTudo() {
  pararLoop();
}

// qualquer ajuste (BPM, swing, padrão, tom, inversão…) vale na hora, sem parar o loop
harmonia.subscribe((e, ant) => {
  if (!e.tocando) return;
  const mudou = e.bpm !== ant.bpm || e.swing !== ant.swing || e.ritmo !== ant.ritmo || e.som !== ant.som || e.arp !== ant.arp || e.ajustes !== ant.ajustes || e.escolhida !== ant.escolhida || e.acorde !== ant.acorde || e.somInterno !== ant.somInterno || e.saidaMidi !== ant.saidaMidi || e.progressoes !== ant.progressoes;
  if (!mudou) return;
  const m = montagemAtual(e);
  if (!m) return pararLoop();
  atualizarLoop(estadoTocador(m, e));
});

/** Arquivo .mid da montagem (acordes no canal 1, arpejo no canal 2). */
export function arquivoMidiDe(m: Montagem): Uint8Array {
  const e = getH();
  return midiHarmonia({ acordes: m.acordes, arpejo: m.arpejo, bpm: e.bpm, nome: m.nome, som: e.som, cifras: m.trechos });
}

/** Nova ideia do Estúdio no formato de camadas (notas sem swing; o swing vai no groove). */
export function projetoDe(m: Montagem, nome: string) {
  const e = getH();
  return projetoDaHarmonia({
    acordes: m.acordes,
    arpejo: m.arpejo,
    bpm: e.bpm,
    swing: e.swing,
    swingGrade: e.swing !== 50 && e.arp.divisao === '1/16' && m.arpejo.length ? 16 : 8,
    som: e.som,
    tom: m.tom,
    modo: m.modo,
    compassos: Math.max(1, Math.round(m.batidas / 4)),
    nome,
  });
}
