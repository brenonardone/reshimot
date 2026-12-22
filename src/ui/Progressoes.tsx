/** Aba Progressões: acorde → progressões no estilo de cada artista, com tom, inversão, BPM e swing. */
import { useEffect } from 'preact/hooks';
import { nomeCifra } from '../harmonia/cifra';
import { gerar, getH, progressaoVista, setH, setArp, useH } from '../harmonia/estado';
import { alternarLoop, arquivoMidiDe, montarProgressao, projetoDe } from '../harmonia/montar';
import { ESTILOS, GENEROS, estiloDe, type Estilo, type Progressao } from '../harmonia/progressoes';
import { RITMOS, SONS } from '../harmonia/midi';
import { numInversoes } from '../harmonia/voicing';
import { set } from '../store/store';
import { baixarMidiHarmonia, ControlesTempo, EntradaAcorde, levarParaEstudio, usePosicao } from './Harmonia';
import { Ic } from './Icone';

export function Progressoes() {
  const acorde = useH((e) => e.acorde);
  const nome = acorde ? nomeCifra(acorde) : '';
  const estilo = useH((e) => e.estilo);
  const progs = useH((e) => e.progressoes);
  const semente = useH((e) => e.semente);
  // acorde ou artista mudou: gera de novo (mesma semente)
  useEffect(() => {
    if (acorde) gerar(getH().semente);
  }, [nome, estilo]);
  const escolher = (x: Estilo | null) => (x ? setH({ estilo: x.id, ...x.feel }) : setH({ estilo: null }));
  const atual = estilo ? estiloDe(estilo) : null;
  const doArtista = atual ? progs.filter((p) => p.estilo === atual.id).length : 0;
  return (
    <main class="tela harmonia">
      <header class="topo">
        <h1>Progressões</h1>
      </header>
      <EntradaAcorde />
      <section class="painel">
        <div role="radiogroup" aria-label="Estilo" class="estilos">
          <div class="chips quebra">
            <button role="radio" aria-checked={!estilo} class={`chip ${!estilo ? 'on' : ''}`} onClick={() => escolher(null)}>
              Todos
            </button>
          </div>
          {GENEROS.map((g) => (
            <div class="grupo-estilo">
              <small>{g}</small>
              <div class="chips quebra">
                {ESTILOS.filter((x) => x.genero === g).map((x) => (
                  <button role="radio" aria-checked={estilo === x.id} class={`chip ${estilo === x.id ? 'on' : ''}`} onClick={() => escolher(x)}>
                    {x.nome}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {atual && (
          <p class="dica descricao-estilo">
            <b>{atual.nome}:</b> {atual.descricao}
            <br />
            Jeito de tocar: {atual.feel.bpm} BPM · swing {atual.feel.swing}% · {RITMOS.find((r) => r[0] === atual.feel.ritmo)?.[1]} · {SONS.find((r) => r[0] === atual.feel.som)?.[1]}
            {acorde && progs.length > 0 && doArtista < progs.length && (
              <>
                <br />
                {doArtista
                  ? `${doArtista} no estilo dele para ${nome}; as outras são de outros artistas.`
                  : `${atual.nome} não tem progressão típica com ${nome}; mostrando de outros artistas.`}
              </>
            )}
          </p>
        )}
      </section>
      <ControlesTempo ritmo />
      <button class="acao grande" disabled={!acorde} onClick={() => gerar(semente + 1)}>
        <Ic.dado />
        Gerar outras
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
        <span class={`selo genero-${estiloDe(v.estilo).genero.replace(' ', '-').toLowerCase()}`}>{estiloDe(v.estilo).nome}</span>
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
        <button class={`acao ${tocando ? 'on' : ''}`} onClick={() => alternarLoop(p.id)}>
          {tocando ? <Ic.parar fill="currentColor" /> : <Ic.tocar fill="currentColor" />}
          {tocando ? 'Parar' : 'Tocar'}
        </button>
        <button class="acao" aria-label="Tom meio tom abaixo" onClick={() => mudar({ transp: transp - 1 })}>
          Tom −
        </button>
        <button class="acao" aria-label="Tom meio tom acima" onClick={() => mudar({ transp: transp + 1 })}>
          Tom +
        </button>
        <button class="acao" title="Troca a posição do 1º acorde; os outros seguem com condução de vozes suave" onClick={() => mudar({ inversao: (inv + 1) % nInv })}>
          Inversão <span class="num">{inv + 1}/{nInv}</span>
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
          <Ic.tecnica />
          Arpejar
        </button>
        <button class="acao" onClick={() => baixarMidiHarmonia(arquivoMidiDe(montarProgressao(p)), `progressao ${v.acordes.map((a) => a.nome).join(' ')}`)}>
          <Ic.baixar />
          .mid
        </button>
        <button class="acao" onClick={() => levarParaEstudio(projetoDe(montarProgressao(p, getH(), true), v.acordes.map((a) => a.nome).join(' ')))}>
          <Ic.novo />
          Estúdio
        </button>
      </div>
    </article>
  );
}
