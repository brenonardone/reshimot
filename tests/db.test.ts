import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { salvarProjeto, carregarProjeto, listarProjetos, apagarProjeto, db } from '../src/store/db';
import { guardarAudio, esquecerAudio, lerAudio } from '../src/store/audios';
import { novoProjeto } from '../src/store/model';

describe('biblioteca (IndexedDB)', () => {
  it('salva projeto com BPM, tags e áudio original; recarrega e apaga', async () => {
    const audio = new Float32Array(48000).map((_, i) => Math.sin(i / 20) * 0.3);
    guardarAudio('a1', audio, 48000);
    const p = novoProjeto({ nome: 'Riff teste', bpm: 87, tags: ['riff'], favorito: true });
    p.camadas.push({
      id: 'c1', nome: 'Piano 1', instrumento: 'piano', notas: [{ id: 'n', pitch: 60, start: 0, dur: 1, rms: 0.2 }], hits: [],
      volume: 0, mudo: false, solo: false, travada: true, audioId: 'a1', bpmGravacao: 87, voz: false,
    });
    await salvarProjeto(p);
    esquecerAudio('a1');
    const lista = await listarProjetos();
    expect(lista.map((x) => x.nome)).toContain('Riff teste');
    const q = await carregarProjeto(p.id);
    expect(q?.bpm).toBe(87);
    expect(q?.tags).toEqual(['riff']);
    expect(q?.camadas[0].travada).toBe(true);
    const a = lerAudio('a1');
    expect(a?.sampleRate).toBe(22050);
    expect(Math.abs(a!.samples.length - 22050)).toBeLessThan(5);
    await apagarProjeto(p.id);
    expect(await db.audios.count()).toBe(0);
    expect(await db.projetos.count()).toBe(0);
  });
});
