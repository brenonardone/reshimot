import { perfil } from '../profiles';
import { batidasLoop, settingsDe, type Camada, type Projeto } from '../store/model';
import { gerarMidi, type TrilhaExport } from './export';
import { detectarAcordes, grafia, temAcordes, type TrechoAcorde } from './acordes';
import { renderizar, renderizarBateria, type RenderOpts } from './render';
import type { MidiNote, Profile } from './types';

/** Notas finais de uma camada (perfil + groove do projeto), cortadas no tamanho do loop. */
/**
 * Perfil efetivo da camada. Gravada tocando um instrumento, a nota já está na altura certa:
 * sem a transposição de oitava pensada para a voz (só dobra para caber na faixa).
 */
export function perfilDaCamada(c: Camada): Profile {
  const prof = perfil(c.instrumento);
  return c.fonte === 'instrumento' && !prof.bateria ? { ...prof, oitava: 0 } : prof;
}

export function notasDaCamada(c: Camada, p: Projeto, opts: RenderOpts = {}): MidiNote[] {
  const prof = perfilDaCamada(c);
  const fim = batidasLoop(p);
  // técnicas automáticas (vibrato, slide…) são medidas na voz: desligadas para instrumento tocado
  const s = c.fonte === 'instrumento' ? { ...settingsDe(p), realismo: 0 as const } : settingsDe(p);
  const notas = prof.bateria ? renderizarBateria(c.hits, prof, s, opts) : renderizar(c.notas, prof, s, opts);
  return notas.filter((n) => n.start < fim - 1e-6).map((n) => (n.start + n.dur > fim ? { ...n, dur: fim - n.start } : n));
}

export function trilhasDoProjeto(p: Projeto): TrilhaExport[] {
  return p.camadas.map((c, i) => ({
    nome: c.nome || `Camada ${i + 1}`,
    perfil: perfil(c.instrumento),
    notas: notasDaCamada(c, p),
  }));
}

/**
 * Acordes do projeto: das camadas que têm acordes (violão, piano…), mais os graves para
 * achar inversões (C/E). Melodia cantada e bateria ficam de fora.
 */
export function acordesDoProjeto(p: Projeto, opts: RenderOpts = {}): TrechoAcorde[] {
  const ativas = p.camadas.filter((c) => !c.mudo && !perfil(c.instrumento).bateria).map((c) => ({ c, notas: notasDaCamada(c, p, opts) }));
  const harmonicas = ativas.filter((x) => {
    const prof = perfil(x.c.instrumento);
    // violão/teclado tocado: dedilhado conta mesmo sem notas encavaladas
    return temAcordes(x.notas) || (x.c.fonte === 'instrumento' && prof.polifonia > 1 && prof.categoria !== 'Graves');
  });
  if (!harmonicas.length) return [];
  const graves = ativas.filter((x) => !harmonicas.includes(x) && perfil(x.c.instrumento).categoria === 'Graves');
  return detectarAcordes([...harmonicas, ...graves].flatMap((x) => x.notas), batidasLoop(p), grafia(p.key, p.scale));
}

export function midiDoProjeto(p: Projeto): Uint8Array {
  const marcadores = acordesDoProjeto(p).map((a) => ({ batida: a.inicio, texto: a.nome }));
  return gerarMidi(trilhasDoProjeto(p), p.bpm, p.nome || 'Reshimot', p.compasso, marcadores);
}
