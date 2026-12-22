/** Aba Arpejador: arpeja o acorde ou a progressão escolhida, em loop. */
import { nomeCifra } from '../harmonia/cifra';
import { DIVISOES, PADROES } from '../harmonia/arpejador';
import { getH, progressaoVista, setArp, useH } from '../harmonia/estado';
import { alternarLoop, arquivoMidiDe, montarArpejo, projetoDe } from '../harmonia/montar';
import { set } from '../store/store';
import { baixarMidiHarmonia, ControlesTempo, EntradaAcorde, levarParaEstudio, usePosicao } from './Harmonia';
import { Ic } from './Icone';

export function Arpejador() {
  const arp = useH((e) => e.arp);
  const acorde = useH((e) => e.acorde);
  const escolhida = useH((e) => e.escolhida);
  const ajEsc = useH((e) => (e.escolhida ? e.ajustes[e.escolhida.id] : undefined));
  const tocando = useH((e) => e.tocando === 'arpejo');
  const pos = usePosicao(tocando);
  const prog = arp.fonte === 'progressao' && escolhida ? progressaoVista(escolhida, ajEsc) : null;
  const pronto = arp.fonte === 'progressao' ? !!escolhida : !!acorde;
  const montagem = () => montarArpejo(getH());
  return (
    <main class="tela harmonia">
      <header class="topo">
        <h1>Arpejador</h1>
      </header>
      <section class="painel">
        <div class="segmentado" role="radiogroup" aria-label="Arpejar o quê">
          <button role="radio" aria-checked={arp.fonte === 'acorde'} class={arp.fonte === 'acorde' ? 'on' : ''} onClick={() => setArp({ fonte: 'acorde' })}>
            Acorde
          </button>
          <button role="radio" aria-checked={arp.fonte === 'progressao'} class={arp.fonte === 'progressao' ? 'on' : ''} onClick={() => setArp({ fonte: 'progressao' })}>
            Progressão inteira
          </button>
        </div>
        {arp.fonte === 'progressao' &&
          (prog ? (
            <div class="compassos-prog compacto">
              {[0, 1, 2, 3].map((k) => (
                <div class={`compasso ${pos >= k * 4 && pos < (k + 1) * 4 ? 'agora' : ''}`}>
                  {prog.acordes
                    .filter((a) => Math.floor(a.inicio / 4) === k)
                    .map((a) => (
                      <div class={`acorde-prog ${a.destaque ? 'destaque' : ''}`}>
                        <b>{a.nome}</b>
                      </div>
                    ))}
                </div>
              ))}
            </div>
          ) : (
            <p class="dica">
              Nenhuma progressão escolhida. Em <button class="link" onClick={() => set({ tela: 'progressoes' })}>Progressões</button>, toque em “Arpejar” numa delas.
            </p>
          ))}
      </section>
      {arp.fonte === 'acorde' && <EntradaAcorde compacta />}
      <section class="painel">
        <b class="rotulo">Padrão</b>
        <div class="chips quebra" role="radiogroup" aria-label="Padrão">
          {PADROES.map(([id, nome]) => (
            <button role="radio" aria-checked={arp.padrao === id} class={`chip ${arp.padrao === id ? 'on' : ''}`} onClick={() => setArp({ padrao: id, ...(id === 'aleatorio' ? { semente: arp.semente + 1 } : {}) })}>
              {nome}
            </button>
          ))}
        </div>
        <b class="rotulo">Divisão</b>
        <div class="segmentado" role="radiogroup" aria-label="Divisão">
          {DIVISOES.map(([id, nome]) => (
            <button role="radio" aria-checked={arp.divisao === id} class={arp.divisao === id ? 'on' : ''} onClick={() => setArp({ divisao: id })}>
              {nome.replace(' tercina', 'T')}
            </button>
          ))}
        </div>
        <b class="rotulo">Oitavas</b>
        <div class="segmentado" role="radiogroup" aria-label="Oitavas">
          {[1, 2, 3, 4].map((n) => (
            <button role="radio" aria-checked={arp.oitavas === n} class={arp.oitavas === n ? 'on' : ''} onClick={() => setArp({ oitavas: n })}>
              {n}
            </button>
          ))}
        </div>
        <label class="slider">
          <span>
            Gate (duração das notas) <b>{Math.round(arp.gate * 100)}%</b>
          </span>
          <input type="range" min={10} max={100} value={Math.round(arp.gate * 100)} onInput={(e) => setArp({ gate: Number((e.target as HTMLInputElement).value) / 100 })} />
        </label>
        <label class="slider">
          <span>
            Força (velocity) <b>{arp.forca}</b>
          </span>
          <input type="range" min={20} max={127} value={arp.forca} onInput={(e) => setArp({ forca: Number((e.target as HTMLInputElement).value) })} />
        </label>
        <button class={`toggle ${arp.comAcordes ? 'on' : ''}`} aria-pressed={arp.comAcordes} onClick={() => setArp({ comAcordes: !arp.comAcordes })}>
          <span class="toggle-led" aria-hidden="true" />
            {arp.comAcordes ? 'Acordes junto (canal 1)' : 'Só o arpejo'}
        </button>
      </section>
      <ControlesTempo />
      <div class="acoes">
        <button class={`acao grande ${tocando ? 'on' : 'destaque'}`} disabled={!pronto} onClick={() => alternarLoop('arpejo')}>
          {tocando ? <Ic.parar fill="currentColor" /> : <Ic.tocar fill="currentColor" />}
          {tocando ? 'Parar' : 'Tocar em loop'}
        </button>
      </div>
      <div class="acoes">
        <button
          class="acao"
          disabled={!pronto}
          onClick={() => {
            const m = montagem();
            if (m) baixarMidiHarmonia(arquivoMidiDe(m), m.nome);
          }}
        >
          <Ic.baixar />
          Baixar .mid
        </button>
        <button
          class="acao"
          disabled={!pronto}
          onClick={() => {
            const m = montarArpejo(getH(), true);
            if (m) void levarParaEstudio(projetoDe(m, prog ? `Arpejo ${prog.acordes.map((a) => a.nome).join(' ')}` : `Arpejo ${acorde ? nomeCifra(acorde) : ''}`));
          }}
        >
          <Ic.novo />
          Levar ao Estúdio
        </button>
      </div>
    </main>
  );
}
