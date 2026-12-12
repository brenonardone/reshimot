import { midiDoProjeto } from '../midi/projeto';
import { nomeArquivo } from '../midi/export';
import { get, set } from '../store/store';
import { codificarWav } from '../audio/wav';

export function arquivoMidi(): File {
  const p = get().projeto;
  const bytes = midiDoProjeto(p);
  return new File([bytes as BlobPart], nomeArquivo(p.nome || 'reshimot'), { type: 'audio/midi' });
}

export function baixarArquivo(f: File) {
  const url = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = url;
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function baixarMidi() {
  if (!get().projeto.camadas.length) return set({ aviso: 'Grave algo primeiro.' });
  baixarArquivo(arquivoMidi());
}

/** Compartilha (menu do celular: WhatsApp, e-mail, Drive…) ou, se não der, baixa. */
export async function enviarArquivo(f: File, texto = 'Gravação do Reshimot') {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [f] })) {
    try {
      await nav.share({ files: [f], title: f.name, text: texto });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  baixarArquivo(f);
}

/** Áudio original de uma camada em .wav (para conferir ou mandar como exemplo). */
export function arquivoWav(samples: Float32Array, sampleRate: number, nome: string): File {
  return new File([codificarWav(samples, sampleRate) as BlobPart], `${nomeArquivo(nome).replace(/\.mid$/, '')}.wav`, { type: 'audio/wav' });
}
