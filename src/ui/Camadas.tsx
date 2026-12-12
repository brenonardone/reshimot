import { perfil } from '../profiles';
import { lerAudio } from '../store/audios';
import { get, set, setCamada, setProjeto, useEstado } from '../store/store';
import type { Camada } from '../store/model';
import { pedirGravar } from './BotaoGravar';
import { arquivoWav, enviarArquivo } from './acoes';

export function apagarCamada(c: Camada) {
  if (c.travada) return set({ aviso: '🔒 Camada travada.' });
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
          {c.travada ? '🔒' : '🔓'}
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
              🎤 {c.voz ? 'Voz ligada' : 'Ouvir voz'}
            </button>
            <button class="acao" disabled={c.travada || fase !== 'pronto'} onClick={() => pedirGravar(c.id)}>
              ⟲ Regravar
            </button>
          </div>
          <div class="acoes">
            <button
              class="acao"
              disabled={c.travada}
              onClick={() => {
                const nome = prompt('Nome da camada', c.nome);
                if (nome?.trim()) setCamada(c.id, { nome: nome.trim() });
              }}
            >
              ✎ Renomear
            </button>
            <button class="acao perigo" disabled={c.travada} onClick={() => apagarCamada(c)}>
              🗑 Apagar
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
              ⬇ Áudio original (.wav)
            </button>
          )}
          {c.travada && <p class="dica">🔒 Travada: não dá para regravar, apagar nem editar. Mudo, solo e volume continuam livres.</p>}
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
