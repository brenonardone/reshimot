import { useEffect, useMemo, useState } from 'preact/hooks';
import { listarProjetos, atualizarProjeto } from '../store/db';
import { perfil } from '../profiles';
import { nomeTom } from '../midi/theory';
import { useEstado } from '../store/store';
import type { Projeto } from '../store/model';
import { abrir, apagar, novaIdeia, regerar, TAGS_PADRAO } from './projeto-acoes';

function data(ms: number) {
  return new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function Biblioteca() {
  const [lista, setLista] = useState<Projeto[] | null>(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<string>('todos');
  const [menu, setMenu] = useState<string | null>(null);
  const atualId = useEstado((e) => e.projeto.id);
  const salvoEm = useEstado((e) => (e.salvo ? e.projeto.atualizadoEm : 0));

  const recarregar = () => listarProjetos().then(setLista);
  useEffect(() => {
    recarregar();
  }, [salvoEm]);

  const tags = useMemo(() => [...new Set([...TAGS_PADRAO, ...(lista ?? []).flatMap((p) => p.tags)])], [lista]);
  const visiveis = (lista ?? []).filter((p) => {
    if (filtro === 'fav' && !p.favorito) return false;
    if (filtro !== 'todos' && filtro !== 'fav' && !p.tags.includes(filtro)) return false;
    const q = busca.trim().toLowerCase();
    return !q || p.nome.toLowerCase().includes(q) || p.tags.some((t) => t.includes(q));
  });

  const favoritar = async (p: Projeto) => {
    await atualizarProjeto(p.id, { favorito: !p.favorito });
    recarregar();
  };
  const renomear = async (p: Projeto) => {
    const nome = prompt('Novo nome', p.nome)?.trim();
    if (nome) {
      await atualizarProjeto(p.id, { nome });
      recarregar();
    }
  };

  return (
    <main class="biblioteca">
      <header class="topo">
        <h1>Biblioteca</h1>
        <button class="link" onClick={novaIdeia}>
          + Nova ideia
        </button>
      </header>
      <input type="search" placeholder="Buscar por nome ou tag" value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} />
      <div class="chips">
        <button class={`chip ${filtro === 'todos' ? 'on' : ''}`} onClick={() => setFiltro('todos')}>
          Todas
        </button>
        <button class={`chip ${filtro === 'fav' ? 'on' : ''}`} onClick={() => setFiltro('fav')}>
          ★ Favoritas
        </button>
        {tags.map((t) => (
          <button class={`chip ${filtro === t ? 'on' : ''}`} onClick={() => setFiltro(t)}>
            #{t}
          </button>
        ))}
      </div>
      {lista === null && <p class="dica">Carregando…</p>}
      {lista?.length === 0 && (
        <div class="vazio">
          <p>Nenhuma ideia salva ainda.</p>
          <p class="dica">Grave algo e toque em 💾 Salvar.</p>
        </div>
      )}
      <ul class="ideias">
        {visiveis.map((p) => {
          const instrumentos = [...new Set(p.camadas.map((c) => c.instrumento))];
          return (
            <li class={`ideia ${p.id === atualId ? 'atual' : ''}`}>
              <button class="ideia-corpo" onClick={() => abrir(p.id)}>
                <b>{p.nome || 'Sem nome'}</b>
                <span class="meta">
                  {data(p.criadoEm)} · {p.bpm} BPM · {nomeTom(p.key, p.scale)}
                </span>
                <span class="meta">
                  {instrumentos.map((i) => perfil(i).nome).join(', ')} · {p.camadas.length} camada{p.camadas.length === 1 ? '' : 's'}
                  {p.tags.map((t) => (
                    <i class="tag">#{t}</i>
                  ))}
                </span>
              </button>
              <button class={`estrela ${p.favorito ? 'on' : ''}`} aria-label={p.favorito ? 'Desfavoritar' : 'Favoritar'} onClick={() => favoritar(p)}>
                {p.favorito ? '★' : '☆'}
              </button>
              <button class="mais" aria-label="Mais ações" onClick={() => setMenu(menu === p.id ? null : p.id)}>
                ⋯
              </button>
              {menu === p.id && (
                <div class="ideia-menu">
                  <button onClick={() => renomear(p)}>✎ Renomear</button>
                  <button onClick={() => regerar(p.id)}>🎛 Regerar (outro instrumento/groove)</button>
                  <button
                    class="perigo"
                    onClick={async () => {
                      if (await apagar(p.id, p.nome)) recarregar();
                    }}
                  >
                    🗑 Apagar
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
