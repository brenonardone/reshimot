import type { Profile } from '../midi/types';
import piano from './piano.json';
import piano_eletrico from './piano-eletrico.json';
import orgao from './orgao.json';
import acordeao from './acordeao.json';
import violao from './violao.json';
import guitarra from './guitarra.json';
import harpa from './harpa.json';
import violino from './violino.json';
import violoncelo from './violoncelo.json';
import cordas from './cordas.json';
import baixo from './baixo.json';
import contrabaixo from './contrabaixo.json';
import synth_baixo from './synth-baixo.json';
import sopros from './sopros.json';
import trompete from './trompete.json';
import trombone from './trombone.json';
import flauta from './flauta.json';
import clarinete from './clarinete.json';
import pad from './pad.json';
import synth_lead from './synth-lead.json';
import coral from './coral.json';
import marimba from './marimba.json';
import vibrafone from './vibrafone.json';
import glockenspiel from './glockenspiel.json';
import bateria from './bateria.json';

/**
 * Perfis de instrumento. Para adicionar um novo: crie um .json com os mesmos
 * campos (ver Profile em midi/types.ts) e inclua-o nesta lista.
 */
export const PERFIS: Profile[] = [piano, piano_eletrico, orgao, acordeao, violao, guitarra, harpa, violino, violoncelo, cordas, baixo, contrabaixo, synth_baixo, sopros, trompete, trombone, flauta, clarinete, pad, synth_lead, coral, marimba, vibrafone, glockenspiel, bateria] as Profile[];

/** Categorias, na ordem em que aparecem na tela. */
export const CATEGORIAS = ['Teclas', 'Cordas', 'Graves', 'Sopros', 'Synth', 'Vozes', 'Percussão'];

export function perfil(id: string): Profile {
  return PERFIS.find((p) => p.id === id) ?? PERFIS[0];
}
