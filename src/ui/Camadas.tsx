import { perfil } from '../profiles';
import { lerAudio } from '../store/audios';
import { get, set, setCamada, setProjeto, useEstado } from '../store/store';
import type { Camada } from '../store/model';
import { pedirGravar } from './BotaoGravar';
import { arquivoWav, enviarArquivo } from './acoes';
import { apagarTomada, escolherCompasso, tomadaDoCompasso, tomadasDe } from '../midi/tomadas';
import { Ic } from './Icone';

/** Grade tomada × compasso: toque no compasso que ficou bom. */
function Tomadas({ c }: { c: Camada }) {
  const compassos = useEstado((e) => e.projeto.compassos);
  const bpc = useEstado((e) => e.projeto.compasso);
  const tomadas = tomadasDe(c);
  const ks = Array.from({ length: compassos }, (_, k) => k);
  const escolher = (k: number, id: string | null) => {
    if (c.travada) return set({ aviso: 'Camada travada.' });
    setCamada(c.id, escolherCompasso(c, k, id, bpc));
  };
  const todos = (id: string | null) => {
    if (c.travada) return set({ aviso: 'Camada travada.' });
    let atual = c;
    for (const k of ks) atual = { ...atual, ...escolherCompasso(atual, k, id, bpc) };
    setCamada(c.id, { notas: atual.notas, hits: atual.hits, escolha: atual.escolha, tomadas: atual.tomadas });
  };
  const conta = (t: { notas: unknown[]; hits: unknown[] }) => (perfil(c.instrumento).bateria ? t.hits.length : t.notas.length);
  const temNoCompasso = (t: (typeof tomadas)[number], k: number) => {
    const em = (s: number) => Math.floor(s / bpc + 1e-6) === k;
    return perfil(c.instrumento).bateria ? t.hits.some((h) => em(h.start)) : t.notas.some((n) => em(n.start));
  };
  return (
    <div class="tomadas">
      <div class="tomadas-titulo">
        <b>Compassos que ficaram bons</b>
        <small>{tomadas.length > 1 ? 'Toque no compasso de cada tomada que quer usar.' : 'Toque em “—” para esvaziar um compasso. Regrave para ter outra tomada.'}</small>
      </div>
      <div class="tomadas-grade" style={{ '--n': compassos }}>
        <span />
        {ks.map((k) => (
          <span class="cab">{k + 1}</span>
        ))}
        {[...tomadas].reverse().map((t, i) => (
          <>
            <button class="rot" title="Usar esta tomada em todos os compassos" onClick={() => todos(t.id)}>
              {i === 0 ? 'Última' : `Tom. ${tomadas.length - i}`}
              <small>{conta(t)}</small>
            </button>
            {ks.map((k) => {
              const on = tomadaDoCompasso(c, k) === t.id;
              return (
                <button
                  class={`cel ${on ? 'on' : ''} ${temNoCompasso(t, k) ? 'cheia' : ''}`}
                  aria-pressed={on}
                  aria-label={`Compasso ${k + 1} da tomada ${tomadas.length - i}`}
                  onClick={() => escolher(k, t.id)}
                />
              );
            })}
          </>
        ))}
        <button class="rot" title="Esvaziar todos" onClick={() => todos(null)}>
          —
        </button>
        {ks.map((k) => {
          const on = tomadaDoCompasso(c, k) === null;
          return <button class={`cel vazio ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`Compasso ${k + 1} vazio`} onClick={() => escolher(k, null)} />;
        })}
      </div>
      {tomadas.length > 1 && (
        <div class="tomadas-limpar">
          {tomadas.map((t, i) => {
            const r = apagarTomada(c, t.id, compassos);
            return r ? (
              <button class="link" onClick={() => setCamada(c.id, r)}>
                Apagar tomada {i + 1} (não usada)
              </button>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}

export function apagarCamada(c: Camada) {
  if (c.travada) return set({ aviso: 'Camada travada.' });
  if (!confirm(`Apagar a camada "${c.nome}"?`)) return;
  const camadas = get().projeto.camadas.filter((x) => x.id !== c.id);
  setProjeto({ camadas });
  set({ camadaSel: camadas[camadas.length - 1]?.id ?? null });
}

function Linha({ c, sel }: { c: Camada; sel: boolean }) {
  const prof = perfil(c.instrumento);
  const fase = useEstado((e) => e.fase);
  const temAudio = !!lerAudio(c.audioId);
  return (
    <li class={`camada ${sel ? 'sel' : ''} ${c.mudo ? 'muda' : ''}`} style={{ '--cor': prof.cor }}>
      <div class="camada-topo">
        <button class="camada-nome" onClick={() => set({ camadaSel: sel ? null : c.id })} aria-expanded={sel}>
          <span class="bolinha" />
          <span class="txt">{c.nome}</span>
          {!c.nome.startsWith(prof.nome) && <span class="inst">{prof.nome}</span>}
          {c.fonte === 'instrumento' && <span class="inst">· tocado</span>}
        </button>
        <button class={`mini ${c.mudo ? 'on' : ''}`} aria-pressed={c.mudo} title="Mudo" onClick={() => setCamada(c.id, { mudo: !c.mudo })}>
          M
        </button>
        <button class={`mini ${c.solo ? 'on solo' : ''}`} aria-pressed={c.solo} title="Solo" onClick={() => setCamada(c.id, { solo: !c.solo })}>
          S
        </button>
        <button
          class={`mini ${c.travada ? 'on trava' : ''}`}
          aria-pressed={c.travada}
          aria-label={c.travada ? 'Destravar camada' : 'Travar camada'}
          onClick={() => setCamada(c.id, { travada: !c.travada })}
        >
          {c.travada ? <Ic.trava /> : <Ic.destrava />}
        </button>
      </div>
      {sel && (
        <div class="camada-detalhe">
          <label class="slider">
            <span>
              Volume <b>{c.volume > 0 ? '+' : ''}{c.volume} dB</b>
            </span>
            <input type="range" min={-30} max={6} value={c.volume} onInput={(e) => setCamada(c.id, { volume: Number((e.target as HTMLInputElement).value) })} />
          </label>
          <div class="acoes">
            <button class={`acao ${c.voz ? 'on' : ''}`} disabled={!temAudio} aria-pressed={c.voz} onClick={() => setCamada(c.id, { voz: !c.voz })}>
              <Ic.ouvir />
              {c.voz ? 'Voz ligada' : 'Ouvir voz'}
            </button>
            <button class="acao" disabled={c.travada || fase !== 'pronto'} onClick={() => pedirGravar(c.id)}>
              <Ic.mic />
              Gravar outra tomada
            </button>
          </div>
          <Tomadas c={c} />
          <div class="acoes">
            <button
              class="acao"
              disabled={c.travada}
              onClick={() => {
                const nome = prompt('Nome da camada', c.nome);
                if (nome?.trim()) setCamada(c.id, { nome: nome.trim() });
              }}
            >
              <Ic.editar />
              Renomear
            </button>
            <button class="acao perigo" disabled={c.travada} onClick={() => apagarCamada(c)}>
              <Ic.lixo />
              Apagar
            </button>
          </div>
          {temAudio && (
            <button
              class="acao"
              onClick={() => {
                const a = lerAudio(c.audioId);
                if (a) enviarArquivo(arquivoWav(a.samples, a.sampleRate, `${get().projeto.nome || 'reshimot'} ${c.nome}`));
              }}
            >
              <Ic.baixar />
              Áudio original (.wav)
            </button>
          )}
          {c.travada && <p class="dica">Travada: não dá para regravar, apagar nem editar. Mudo, solo e volume continuam livres.</p>}
        </div>
      )}
    </li>
  );
}

export function ListaCamadas() {
  const camadas = useEstado((e) => e.projeto.camadas);
  const sel = useEstado((e) => e.camadaSel);
  return (
    <ul class="camadas">
      {camadas.map((c) => (
        <Linha key={c.id} c={c} sel={c.id === sel} />
      ))}
    </ul>
  );
}
