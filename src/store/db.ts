import Dexie, { type Table } from 'dexie';
import { audiosDaCamada } from '../midi/tomadas';
import { codificarWav, decodificarWav } from '../audio/wav';
import { reamostrar } from '../audio/dsp';
import { guardarAudio, lerAudio } from './audios';
import type { Projeto } from './model';
import { notificarAlteracao } from '../sync/alteracoes';

interface AudioSalvo {
  id: string;
  /** WAV 16 bits mono (22 050 Hz) — dá para baixar e abrir em qualquer lugar. */
  wav: Blob;
}

class BancoSolfejo extends Dexie {
  projetos!: Table<Projeto, string>;
  audios!: Table<AudioSalvo, string>;
  constructor() {
    super('solfejo');
    this.version(1).stores({ projetos: 'id, atualizadoEm, *tags', audios: 'id' });
  }
}

export const db = new BancoSolfejo();

// toda mudança na biblioteca avisa a sincronização (ela ignora o que ela mesma grava)
db.projetos.hook('creating', () => void queueMicrotask(notificarAlteracao));
db.projetos.hook('updating', () => void queueMicrotask(notificarAlteracao));
db.projetos.hook('deleting', () => void queueMicrotask(notificarAlteracao));

const SR_ARQUIVO = 22050;

/** Salva o projeto e os áudios originais que ainda não estão no banco. */
export async function salvarProjeto(p: Projeto): Promise<void> {
  const ids = p.camadas.flatMap(audiosDaCamada);
  const existentes = new Set((await db.audios.bulkGet(ids)).filter(Boolean).map((a) => a!.id));
  const novos: AudioSalvo[] = [];
  for (const id of ids) {
    if (existentes.has(id)) continue;
    const a = lerAudio(id);
    if (!a) continue;
    const x = reamostrar(a.samples, a.sampleRate, SR_ARQUIVO);
    novos.push({ id, wav: new Blob([codificarWav(x, SR_ARQUIVO) as BlobPart], { type: 'audio/wav' }) });
  }
  await db.transaction('rw', db.projetos, db.audios, async () => {
    if (novos.length) await db.audios.bulkPut(novos);
    await db.projetos.put(structuredClone(p));
  });
  // pede ao navegador para não apagar os dados quando faltar espaço
  navigator.storage?.persist?.().catch(() => {});
}

/** Carrega um projeto e põe os áudios no cache de reprodução. */
export async function carregarProjeto(id: string): Promise<Projeto | undefined> {
  const p = await db.projetos.get(id);
  if (!p) return undefined;
  const ids = p.camadas.flatMap(audiosDaCamada).filter((x) => !lerAudio(x));
  const audios = await db.audios.bulkGet(ids);
  for (const a of audios) {
    if (!a) continue;
    const { samples, sampleRate } = decodificarWav(new Uint8Array(await a.wav.arrayBuffer()));
    guardarAudio(a.id, samples, sampleRate);
  }
  return p;
}

export async function listarProjetos(): Promise<Projeto[]> {
  return db.projetos.orderBy('atualizadoEm').reverse().toArray();
}

export async function apagarProjeto(id: string): Promise<void> {
  const p = await db.projetos.get(id);
  if (!p) return;
  const outros = await db.projetos.filter((x) => x.id !== id).toArray();
  const emUso = new Set(outros.flatMap((x) => x.camadas.flatMap(audiosDaCamada)));
  const apagar = p.camadas.flatMap(audiosDaCamada).filter((a) => !emUso.has(a));
  await db.transaction('rw', db.projetos, db.audios, async () => {
    await db.audios.bulkDelete(apagar);
    await db.projetos.delete(id);
  });
}

export async function atualizarProjeto(id: string, mud: Partial<Projeto>): Promise<void> {
  await db.projetos.update(id, mud);
}

export async function baixarAudioOriginal(audioId: string): Promise<Blob | undefined> {
  return (await db.audios.get(audioId))?.wav;
}
