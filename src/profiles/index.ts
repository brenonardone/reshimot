import type { Profile } from '../midi/types';
import piano from './piano.json';
import pad from './pad.json';
import baixo from './baixo.json';
import guitarra from './guitarra.json';
import sopros from './sopros.json';
import bateria from './bateria.json';

/**
 * Perfis de instrumento. Para adicionar um novo: crie um .json com os mesmos
 * campos (ver Profile em midi/types.ts) e inclua-o nesta lista.
 */
export const PERFIS: Profile[] = [piano, pad, baixo, guitarra, sopros, bateria] as Profile[];

export function perfil(id: string): Profile {
  return PERFIS.find((p) => p.id === id) ?? PERFIS[0];
}
