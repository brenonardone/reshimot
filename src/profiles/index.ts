import type { Profile } from '../midi/types';
import piano from './piano.json';
import baixo from './baixo.json';

/**
 * Perfis de instrumento. Para adicionar um novo: crie um .json com os mesmos
 * campos (ver Profile em midi/types.ts) e inclua-o nesta lista.
 */
export const PERFIS: Profile[] = [piano, baixo] as Profile[];

export function perfil(id: string): Profile {
  return PERFIS.find((p) => p.id === id) ?? PERFIS[0];
}
