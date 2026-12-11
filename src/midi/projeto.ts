import { perfil } from '../profiles';
import { batidasLoop, settingsDe, type Camada, type Projeto } from '../store/model';
import { gerarMidi, type TrilhaExport } from './export';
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

export function midiDoProjeto(p: Projeto): Uint8Array {
  return gerarMidi(trilhasDoProjeto(p), p.bpm, p.nome || 'Reshimot', p.compasso);
}
