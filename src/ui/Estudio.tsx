import { ESCALAS, NOMES_NOTAS } from '../midi/theory';
import { PERFIS } from '../profiles';
import { previa, parar, tocar } from '../engine/player';
import { novoProjeto } from '../store/model';
import { get, setAjustes, setProjeto, store, useEstado } from '../store/store';
import type { ScaleId } from '../midi/types';
import { BotaoGravar } from './BotaoGravar';
import { ControleBpm } from './Bpm';
import { PianoRoll } from './PianoRoll';
import { baixarMidi } from './acoes';
import { PainelDinamica, PainelGroove, PainelQuantizacao } from './Groove';
import { useState } from 'preact/hooks';

type Aba = 'groove' | 'grade' | 'dinamica';
const ABAS: [Aba, string][] = [
  ['groove', 'Groove'],
  ['grade', 'Grade e escala'],
  ['dinamica', 'Dinâmica'],
];

function Paineis() {
  const [aba, setAba] = useState<Aba>('groove');
  return (
    <>
      <div class="abas" role="tablist">
        {ABAS.map(([id, nome]) => (
          <button role="tab" aria-selected={aba === id} class={aba === id ? 'on' : ''} onClick={() => setAba(id)}>
            {nome}
          </button>
        ))}
      </div>
      {aba === 'groove' && <PainelGroove />}
      {aba === 'grade' && <PainelQuantizacao />}
      {aba === 'dinamica' && <PainelDinamica />}
    </>
  );
}

export function novaIdeia() {
  parar();
  const p = get().projeto;
  store.setState({ projeto: novoProjeto({ bpm: p.bpm, key: p.key, scale: p.scale, compassos: p.compassos, travarLoop: p.travarLoop }), camadaSel: null, sujo: false });
}

function Instrumentos() {
  const atual = useEstado((e) => e.ajustes.instrumento);
  return (
    <div class="chips" role="radiogroup" aria-label="Instrumento">
      {PERFIS.map((p) => (
        <button
          key={p.id}
          role="radio"
          aria-checked={atual === p.id}
          class={`chip ${atual === p.id ? 'on' : ''}`}
          style={{ '--cor': p.cor }}
          onClick={() => {
            setAjustes({ instrumento: p.id });
            previa(p.id);
          }}
        >
          <span>{p.emoji}</span> {p.nome}
        </button>
      ))}
    </div>
  );
}

function TomEscala() {
  const key = useEstado((e) => e.projeto.key);
  const scale = useEstado((e) => e.projeto.scale);
  return (
    <div class="linha">
      <select aria-label="Tom" value={key} onChange={(e) => setProjeto({ key: Number((e.target as HTMLSelectElement).value) })}>
        {NOMES_NOTAS.map((n, i) => (
          <option value={i}>{n}</option>
        ))}
      </select>
      <select aria-label="Escala" value={scale} onChange={(e) => setProjeto({ scale: (e.target as HTMLSelectElement).value as ScaleId })}>
        {Object.entries(ESCALAS).map(([id, s]) => (
          <option value={id}>{s.nome}</option>
        ))}
      </select>
    </div>
  );
}

function Metronomo() {
  const met = useEstado((e) => e.ajustes.metronomo);
  const cont = useEstado((e) => e.ajustes.contagem);
  return (
    <div class="linha">
      <button class={`toggle ${met ? 'on' : ''}`} onClick={() => setAjustes({ metronomo: !met })} aria-pressed={met}>
        🥢 Metrônomo
      </button>
      <button class={`toggle ${cont ? 'on' : ''}`} onClick={() => setAjustes({ contagem: !cont })} aria-pressed={cont}>
        1-2-3-4 Contagem
      </button>
    </div>
  );
}

function Resultado() {
  const tocando = useEstado((e) => e.tocando);
  const fase = useEstado((e) => e.fase);
  return (
    <section class="resultado">
      <PianoRoll />
      <div class="acoes">
        <button class="acao grande" disabled={fase !== 'pronto'} onClick={() => (tocando ? parar() : tocar())}>
          {tocando ? '■ Parar' : '▶ Tocar'}
        </button>
        <button class="acao grande destaque" onClick={baixarMidi}>
          ⬇ Baixar .mid
        </button>
      </div>
      <Paineis />
    </section>
  );
}

export function Estudio() {
  const temCamadas = useEstado((e) => e.projeto.camadas.length > 0);
  const nome = useEstado((e) => e.projeto.nome);
  return (
    <main class="estudio">
      <header class="topo">
        <h1>{temCamadas ? nome : 'Solfejo'}</h1>
        {temCamadas && (
          <button class="link" onClick={novaIdeia}>
            + Nova ideia
          </button>
        )}
      </header>
      <ControleBpm />
      <Metronomo />
      {temCamadas && <Resultado />}
      <div class="centro">
        <BotaoGravar pequeno={temCamadas} />
      </div>
      <Instrumentos />
      <TomEscala />
    </main>
  );
}

/** Atalho do ícone do app: ?gravar=1 abre já gravando. */
export function atalhoGravar(): boolean {
  const q = new URLSearchParams(location.search);
  if (q.get('gravar') !== '1') return false;
  history.replaceState(null, '', location.pathname);
  return true;
}
