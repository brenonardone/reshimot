import { perfil } from '../profiles';
import { batidasLoop, settingsDe, type Camada, type Projeto } from '../store/model';
import { gerarMidi, type TrilhaExport } from './export';
import { renderizar, renderizarBateria, type RenderOpts } from './render';
import type { MidiNote } from './types';

/** Notas finais de uma camada (perfil + groove do projeto), cortadas no tamanho do loop. */
export function notasDaCamada(c: Camada, p: Projeto, opts: RenderOpts = {}): MidiNote[] {
  const prof = perfil(c.instrumento);
  const fim = batidasLoop(p);
  const notas = prof.bateria ? renderizarBateria(c.hits, prof, settingsDe(p), opts) : renderizar(c.notas, prof, settingsDe(p), opts);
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
