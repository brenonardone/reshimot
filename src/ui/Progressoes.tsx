/** Aba Progressões: acorde → progressões de jazz por clima, com tom, inversão, BPM e swing. */
import { useEffect } from 'preact/hooks';
import { nomeCifra } from '../harmonia/cifra';
import { gerar, getH, progressaoVista, setH, setArp, useH } from '../harmonia/estado';
import { alternarLoop, arquivoMidiDe, montarProgressao, projetoDe } from '../harmonia/montar';
import { CLIMAS, nomeClima, type Progressao } from '../harmonia/progressoes';
import { numInversoes } from '../harmonia/voicing';
import { set } from '../store/store';
import { baixarMidiHarmonia, ControlesTempo, EntradaAcorde, levarParaEstudio, usePosicao } from './Harmonia';

export function Progressoes() {
  const acorde = useH((e) => e.acorde);
  const nome = acorde ? nomeCifra(acorde) : '';
  const clima = useH((e) => e.clima);
  const progs = useH((e) => e.progressoes);
  const semente = useH((e) => e.semente);
  // acorde ou clima mudou: gera de novo (mesma semente)
  useEffect(() => {
    if (acorde) gerar(getH().semente);
  }, [nome, clima]);
  return (
    <main class="tela harmonia">
      <header class="topo">
        <h1>Progressões</h1>
      </header>
      <EntradaAcorde />
      <section class="painel">
        <div class="chips quebra" role="radiogroup" aria-label="Clima">
          <button role="radio" aria-checked={!clima} class={`chip ${!clima ? 'on' : ''}`} onClick={() => setH({ clima: null })}>
            Todos
          </button>
          {CLIMAS.map(([id, rot]) => (
            <button role="radio" aria-checked={clima === id} class={`chip ${clima === id ? 'on' : ''}`} onClick={() => setH({ clima: id })}>
              {rot}
            </button>
          ))}
        </div>
      </section>
      <ControlesTempo ritmo />
      <button class="acao grande" disabled={!acorde} onClick={() => gerar(semente + 1)}>
        🎲 Gerar outra
      </button>
      {acorde && !progs.length && <p class="dica">Nenhuma progressão para esse acorde.</p>}
      {progs.map((p) => (
        <Cartao key={p.id} p={p} />
      ))}
    </main>
  );
}

function Cartao({ p }: { p: Progressao }) {
  const aj = useH((e) => e.ajustes[p.id]);
  const tocando = useH((e) => e.tocando === p.id);
  const v = progressaoVista(p, aj);
  const pos = usePosicao(tocando);
  const transp = aj?.transp ?? 0;
  const inv = aj?.inversao ?? 0;
  const mudar = (x: Partial<{ transp: number; inversao: number }>) => setH({ ajustes: { ...getH().ajustes, [p.id]: { transp, inversao: inv, ...x } } });
  const compassos = [0, 1, 2, 3].map((k) => v.acordes.filter((a) => Math.floor(a.inicio / 4) === k));
  const nInv = numInversoes(v.acordes[0].cifra);
  return (
    <article class={`painel cartao-prog ${tocando ? 'tocando' : ''}`}>
      <div class="cartao-topo">
        <span class={`selo clima-${v.clima}`}>{nomeClima(v.clima)}</span>
        <span class="tom">
          Tom: <b>{v.tomNome}</b>
        </span>
      </div>
      <small class="titulo-prog">{v.titulo}</small>
      <div class="compassos-prog">
        {compassos.map((acs, k) => (
          <div class={`compasso ${pos >= k * 4 && pos < (k + 1) * 4 ? 'agora' : ''}`}>
            {acs.map((a) => (
              <div class={`acorde-prog ${a.destaque ? 'destaque' : ''}`}>
                <b>{a.nome}</b>
                <small>{a.grau}</small>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div class="acoes acoes-prog">
        <button class={`acao ${tocando ? 'on' : 'destaque'}`} onClick={() => alternarLoop(p.id)}>
          {tocando ? '■ Parar' : '▶ Tocar'}
        </button>
        <button class="acao" aria-label="Tom meio tom abaixo" onClick={() => mudar({ transp: transp - 1 })}>
          Tom −
        </button>
        <button class="acao" aria-label="Tom meio tom acima" onClick={() => mudar({ transp: transp + 1 })}>
          Tom +
        </button>
        <button class="acao" title="Troca a posição do 1º acorde; os outros seguem com condução de vozes suave" onClick={() => mudar({ inversao: (inv + 1) % nInv })}>
          ⟳ Inversão {inv + 1}/{nInv}
        </button>
      </div>
      <div class="acoes acoes-prog">
        <button
          class="acao"
          onClick={() => {
            setH({ escolhida: p });
            setArp({ fonte: 'progressao' });
            set({ tela: 'arpejador' });
          }}
        >
          〰 Arpejar
        </button>
        <button class="acao" onClick={() => baixarMidiHarmonia(arquivoMidiDe(montarProgressao(p)), `progressao ${v.acordes.map((a) => a.nome).join(' ')}`)}>
          ⬇ .mid
        </button>
        <button class="acao" onClick={() => levarParaEstudio(projetoDe(montarProgressao(p, getH(), true), v.acordes.map((a) => a.nome).join(' ')))}>
          ➕ Estúdio
        </button>
      </div>
    </article>
  );
}
