import { useState } from 'preact/hooks';
import { CATEGORIAS, PERFIS, perfil } from '../profiles';
import { previa } from '../engine/player';
import { novoId } from '../audio/dsp';
import { camada, get, set, setAjustes, setCamada, setProjeto, useEstado } from '../store/store';
import { Ic } from './Icone';

/** Troca o instrumento da camada selecionada (sem reconverter) e vira o padrão das próximas gravações. */
export function escolherInstrumento(id: string) {
  setAjustes({ instrumento: id });
  const c = camada(get().camadaSel);
  if (c && !c.travada && c.instrumento !== id) {
    const nomePadrao = c.nome.startsWith(perfil(c.instrumento).nome);
    setCamada(c.id, { instrumento: id, nome: nomePadrao ? c.nome.replace(perfil(c.instrumento).nome, perfil(id).nome) : c.nome });
  } else if (c?.travada) set({ aviso: 'Camada travada: destrave para trocar o instrumento.' });
  previa(id);
}

/** Cria camadas extras com as mesmas notas em outros instrumentos (trilhas separadas no .mid). */
export function gerarEmVarios(camadaId: string, instrumentos: string[]) {
  const p = get().projeto;
  const base = p.camadas.find((c) => c.id === camadaId);
  if (!base) return;
  const novas = instrumentos
    .filter((i) => i !== base.instrumento)
    .map((i) => ({ ...base, id: novoId('c'), instrumento: i, nome: `${perfil(i).nome} ${p.camadas.length + 1}`, travada: false, solo: false }));
  novas.forEach((n, k) => (n.nome = `${perfil(n.instrumento).nome} ${p.camadas.length + 1 + k}`));
  setProjeto({ camadas: [...p.camadas, ...novas] });
  set({ aviso: `${novas.length} trilha(s) criada(s): ${novas.map((n) => perfil(n.instrumento).nome).join(', ')}` });
}

export function Instrumentos() {
  const padrao = useEstado((e) => e.ajustes.instrumento);
  const sel = useEstado((e) => e.projeto.camadas.find((c) => c.id === e.camadaSel));
  const atual = sel?.instrumento ?? padrao;
  const [cat, setCat] = useState<string | null>(null);
  const categoria = cat ?? perfil(atual).categoria;
  return (
    <section class="instrumentos">
      <p class="rotulo">
        {sel ? (
          <>
            Instrumento de <b>{sel.nome}</b> — toque na camada para soltar e escolher o da próxima
          </>
        ) : (
          'Instrumento da próxima gravação'
        )}
      </p>
      <div class="abas cats" role="tablist" aria-label="Categoria de instrumento">
        {CATEGORIAS.map((c) => (
          <button role="tab" aria-selected={c === categoria} class={c === categoria ? 'on' : ''} onClick={() => setCat(c)}>
            {c}
            {perfil(atual).categoria === c && <i class="ponto" />}
          </button>
        ))}
      </div>
      <div class="chips wrap" role="radiogroup" aria-label="Instrumento">
        {PERFIS.filter((p) => p.categoria === categoria).map((p) => (
          <button
            key={p.id}
            role="radio"
            aria-checked={atual === p.id}
            class={`chip ${atual === p.id ? 'on' : ''}`}
            style={{ '--cor': p.cor }}
            onClick={() => escolherInstrumento(p.id)}
          >
            {p.nome}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Folha "Gerar em vários instrumentos". */
export function VariosInstrumentos({ fechar }: { fechar: () => void }) {
  const sel = useEstado((e) => e.projeto.camadas.find((c) => c.id === e.camadaSel) ?? e.projeto.camadas[0]);
  const [marcados, setMarcados] = useState<string[]>([]);
  if (!sel) return null;
  const alternar = (id: string) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  return (
    <div class="modal-fundo" onClick={fechar}>
      <div class="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>Gerar em vários instrumentos</h2>
        <p>
          As notas de <b>{sel.nome}</b> viram trilhas separadas no mesmo .mid, cada uma com o perfil do instrumento.
        </p>
        <div class="chips wrap">
          {PERFIS.filter((p) => p.id !== sel.instrumento).map((p) => (
            <button class={`chip ${marcados.includes(p.id) ? 'on' : ''}`} style={{ '--cor': p.cor }} aria-pressed={marcados.includes(p.id)} onClick={() => alternar(p.id)}>
              {p.nome}
            </button>
          ))}
        </div>
        <div class="acoes" style={{ marginTop: '14px' }}>
          <button class="acao" onClick={fechar}>
            Cancelar
          </button>
          <button
            class="acao destaque"
            disabled={!marcados.length}
            onClick={() => {
              gerarEmVarios(sel.id, marcados);
              fechar();
            }}
          >
            Gerar {marcados.length || ''}
          </button>
        </div>
      </div>
    </div>
  );
}

/** O que vai ser gravado: voz cantada ou um instrumento tocado (violão, teclado…). */
export function Fonte() {
  const fonte = useEstado((e) => e.ajustes.fonte ?? 'voz');
  const bateria = useEstado((e) => !!perfil(e.ajustes.instrumento).bateria);
  return (
    <section class="fonte">
      <div class="segmentado" role="radiogroup" aria-label="Fonte da gravação">
        <button role="radio" aria-checked={fonte === 'voz'} class={fonte === 'voz' ? 'on' : ''} onClick={() => setAjustes({ fonte: 'voz' })}>
          <Ic.mic size={16} />
          Voz
        </button>
        <button role="radio" aria-checked={fonte === 'instrumento'} class={fonte === 'instrumento' ? 'on' : ''} onClick={() => setAjustes({ fonte: 'instrumento' })}>
          <Ic.violao size={16} />
          Instrumento
        </button>
      </div>
      {fonte === 'instrumento' && (
        <p class="dica">
          {bateria
            ? 'Bata em qualquer coisa: grave = bumbo, médio = caixa, agudo = chimbal. Use “Ensinar meus sons” para os seus.'
            : 'Toque perto do microfone. Usa a IA (pega acordes), acorde batido vira um bloco só e a altura fica como tocada.'}
        </p>
      )}
    </section>
  );
}
