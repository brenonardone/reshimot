import { midiDoProjeto } from '../midi/projeto';
import { nomeArquivo } from '../midi/export';
import { get, set } from '../store/store';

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
