import { setProjeto, useEstado } from '../store/store';
import { TAGS_PADRAO } from './projeto-acoes';

/** Tags do projeto atual (refrão, riff, verso…) + favorito. */
export function TagsProjeto() {
  const tags = useEstado((e) => e.projeto.tags);
  const fav = useEstado((e) => e.projeto.favorito);
  const todas = [...new Set([...TAGS_PADRAO, ...tags])];
  const alternar = (t: string) => setProjeto({ tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] });
  return (
    <div class="chips tags">
      <button class={`chip ${fav ? 'on' : ''}`} style={{ '--cor': '#ffd166' }} aria-pressed={fav} onClick={() => setProjeto({ favorito: !fav })}>
        {fav ? '★' : '☆'}
      </button>
      {todas.map((t) => (
        <button class={`chip ${tags.includes(t) ? 'on' : ''}`} aria-pressed={tags.includes(t)} onClick={() => alternar(t)}>
          #{t}
        </button>
      ))}
      <button
        class="chip"
        onClick={() => {
          const t = prompt('Nova tag')?.trim().toLowerCase().replace(/^#/, '');
          if (t && !tags.includes(t)) setProjeto({ tags: [...tags, t] });
        }}
      >
        + tag
      </button>
    </div>
  );
}
