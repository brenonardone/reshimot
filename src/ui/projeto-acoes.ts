import { parar } from '../engine/player';
import { apagarProjeto, carregarProjeto, salvarProjeto } from '../store/db';
import { novoProjeto, type Projeto } from '../store/model';
import { get, set, store } from '../store/store';
import { novoId } from '../audio/dsp';
import { arquivoMidi, baixarArquivo } from './acoes';

export const TAGS_PADRAO = ['refrão', 'riff', 'verso', 'ponte', 'groove'];

export async function salvar(silencioso = false) {
  const { projeto } = get();
  if (!projeto.camadas.length) return set({ aviso: 'Grave algo primeiro.' });
  try {
    await salvarProjeto(projeto);
    set({ salvo: true, sujo: false, ...(silencioso ? {} : { aviso: '💾 Salvo na biblioteca' }) });
  } catch (e) {
    set({ erro: `Não consegui salvar: ${String(e)}. O armazenamento pode estar cheio.` });
  }
}

// Depois do 1º salvamento, cada mudança salva sozinha (com um pequeno atraso).
let timer: ReturnType<typeof setTimeout> | undefined;
store.subscribe((e, ant) => {
  if (!e.salvo || !e.sujo || e.projeto === ant.projeto || e.fase !== 'pronto') return;
  clearTimeout(timer);
  timer = setTimeout(() => salvar(true), 800);
});

/** Antes de trocar de projeto: evita perder uma gravação não salva. */
export function podeSair(): boolean {
  const e = get();
  if (e.salvo || !e.projeto.camadas.length) return true;
  return confirm('Esta ideia ainda não foi salva. Descartar?');
}

export function novaIdeia() {
  if (!podeSair()) return;
  parar();
  const p = get().projeto;
  store.setState({
    projeto: novoProjeto({ bpm: p.bpm, key: p.key, scale: p.scale, compassos: p.compassos, travarLoop: p.travarLoop }),
    camadaSel: null,
    sujo: false,
    salvo: false,
    deteccao: null,
    tela: 'estudio',
  });
}

export async function abrir(id: string) {
  if (get().projeto.id !== id && !podeSair()) return;
  parar();
  const p = await carregarProjeto(id);
  if (!p) return set({ erro: 'Ideia não encontrada.' });
  store.setState({ projeto: p, camadaSel: p.camadas[0]?.id ?? null, salvo: true, sujo: false, deteccao: null, tela: 'estudio' });
}

/** Regerar: cria uma cópia para testar outro instrumento ou groove sem perder o original. */
export async function regerar(id: string) {
  const p = await carregarProjeto(id);
  if (!p) return;
  const copia: Projeto = {
    ...structuredClone(p),
    id: novoId('p'),
    nome: `${p.nome} (variação)`,
    criadoEm: Date.now(),
    atualizadoEm: Date.now(),
    camadas: p.camadas.map((c) => ({ ...c, id: novoId('c'), travada: false })),
  };
  await salvarProjeto(copia);
  parar();
  store.setState({ projeto: copia, camadaSel: copia.camadas[0]?.id ?? null, salvo: true, sujo: false, deteccao: null, tela: 'estudio' });
  set({ aviso: 'Variação criada: troque instrumento ou groove à vontade.' });
}

export async function apagar(id: string, nome: string): Promise<boolean> {
  if (!confirm(`Apagar "${nome}" da biblioteca? Isso não pode ser desfeito.`)) return false;
  await apagarProjeto(id);
  if (get().projeto.id === id) store.setState({ salvo: false, sujo: true });
  return true;
}

/** Compartilhar o .mid pela Web Share API (WhatsApp, Drive, e-mail…). Sem suporte: baixa. */
export async function compartilhar() {
  if (!get().projeto.camadas.length) return set({ aviso: 'Grave algo primeiro.' });
  const f = arquivoMidi();
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [f] })) {
    try {
      await nav.share({ files: [f], title: get().projeto.nome, text: 'Ideia gravada no Reshimot 🎙️' });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') set({ erro: `Não deu para compartilhar: ${String(e)}` });
    }
    return;
  }
  baixarArquivo(f);
  set({ aviso: 'Este navegador não compartilha arquivos; baixei o .mid.' });
}
