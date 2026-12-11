/** Cache em memória dos áudios originais (persistidos no IndexedDB ao salvar). */
export interface AudioGuardado {
  samples: Float32Array;
  sampleRate: number;
}

const cache = new Map<string, AudioGuardado>();

export function guardarAudio(id: string, samples: Float32Array, sampleRate: number) {
  cache.set(id, { samples, sampleRate });
}

export function lerAudio(id: string | undefined): AudioGuardado | undefined {
  return id ? cache.get(id) : undefined;
}

export function esquecerAudio(id: string) {
  cache.delete(id);
}
