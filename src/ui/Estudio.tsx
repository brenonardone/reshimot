import { ESCALAS, NOMES_NOTAS, nomeTom } from '../midi/theory';
import { ajustarDeteccao } from '../engine/sessao';
import { parar, tocar } from '../engine/player';
import { set, setAjustes, setProjeto, useEstado } from '../store/store';
import { compartilhar, novaIdeia, salvar } from './projeto-acoes';
import { TagsProjeto } from './Tags';
import { Instrumentos, VariosInstrumentos, Fonte } from './Instrumentos';
import { ListaCamadas } from './Camadas';
import { ControleLoop } from './Loop';
import type { ScaleId } from '../midi/types';
import { BotaoGravar } from './BotaoGravar';
import { ControleBpm } from './Bpm';
import { PianoRoll } from './PianoRoll';
import { baixarMidi } from './acoes';
import { BotaoShuffle, PainelDinamica, PainelGroove, PainelQuantizacao } from './Groove';
import { GuiaBateria } from './Bateria';
import { GuiaTecnicas } from './Tecnicas';
import { perfil } from '../profiles';
import { useState } from 'preact/hooks';
import { ConviteTeste } from './Precisao';
import { Recorte } from './Recorte';

type Aba = 'groove' | 'grade' | 'dinamica';
const ABAS: [Aba, string][] = [
  ['groove', 'Swing'],
  ['grade', 'Grade e escala'],
  ['dinamica', 'Expressão'],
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
  const lat = useEstado((e) => e.ajustes.latenciaMs);
  const cal = useEstado((e) => !!e.ajustes.latenciaCalibrada);
  const sil = useEstado((e) => e.ajustes.silencioso);
  return (
    <div class="linha">
      <button class={`toggle ${met ? 'on' : ''}`} onClick={() => setAjustes({ metronomo: !met })} aria-pressed={met}>
        🥢 Metrônomo
      </button>
      <button
        class={`toggle ${sil ? 'on' : ''}`}
        style={{ flex: '0 0 auto' }}
        onClick={() => setAjustes({ silencioso: !sil, metronomo: true })}
        aria-pressed={sil}
        aria-label="Metrônomo silencioso (só luz)"
      >
        {sil ? '💡 Só luz' : '🔊 Com som'}
      </button>
      <button class={`toggle ${cont ? 'on' : ''}`} onClick={() => setAjustes({ contagem: !cont })} aria-pressed={cont}>
        1-2-3-4 Contagem
      </button>
      <button class="toggle" style={{ flex: '0 0 auto' }} onClick={() => set({ modal: { tipo: 'latencia' } })} aria-label="Calibrar latência">
        ⏱ {cal || lat > 0 ? `${lat} ms` : 'auto'}
      </button>
      <button class="toggle" style={{ flex: '0 0 auto' }} onClick={() => set({ modal: { tipo: 'precisao' } })} aria-label="Teste de precisão">
        🎯 Teste
      </button>
    </div>
  );
}

function BannerDeteccao() {
  const d = useEstado((e) => e.deteccao);
  if (!d) return null;
  return (
    <div class="deteccao" role="status">
      <span>
        🔎 {d.soTom ? 'Tom' : <>Detectei <b>{d.bpm} BPM</b></>}
        {d.tom && (
          <>
            {d.soTom ? ' ' : ' · '}
            <b>{nomeTom(d.tom.key, d.tom.scale)}</b>
          </>
        )}
        {d.escalaLigada && <small> · notas ajustadas à escala</small>}
      </span>
      {!d.soTom && (
        <>
          <button class="mini" aria-label="Metade do BPM" onClick={() => ajustarDeteccao('metade')}>
            ½×
          </button>
          <button class="mini" aria-label="Dobro do BPM" onClick={() => ajustarDeteccao('dobro')}>
            2×
          </button>
        </>
      )}
      <button class="mini" aria-label="Desfazer detecção" onClick={() => ajustarDeteccao('desfazer')}>
        ↶
      </button>
      <button class="mini" aria-label="Fechar" onClick={() => set({ deteccao: null })}>
        ✕
      </button>
    </div>
  );
}

function Acoes() {
  const tocando = useEstado((e) => e.tocando);
  const fase = useEstado((e) => e.fase);
  const salvo = useEstado((e) => e.salvo);
  return (
    <div class="acoes acoes-principais">
      <button class="acao grande" disabled={fase !== 'pronto'} onClick={() => (tocando ? parar() : tocar())}>
        {tocando ? '■ Parar' : '▶ Tocar'}
      </button>
      <button class="acao grande destaque" onClick={baixarMidi}>
        ⬇ Baixar .mid
      </button>
      <button class="acao grande" onClick={compartilhar} aria-label="Compartilhar">
        ↗
      </button>
      <button class={`acao grande ${salvo ? 'on' : ''}`} onClick={() => salvar()} aria-label={salvo ? 'Salvo' : 'Salvar'}>
        {salvo ? '✓' : '💾'}
      </button>
    </div>
  );
}

function Edicao() {
  const [varios, setVarios] = useState(false);
  return (
    <section class="resultado">
      <ListaCamadas />
      <button class="acao" onClick={() => setVarios(true)}>
        🎼 Gerar em vários instrumentos
      </button>
      {varios && <VariosInstrumentos fechar={() => setVarios(false)} />}
      <Paineis />
    </section>
  );
}

export function Estudio() {
  const temCamadas = useEstado((e) => e.projeto.camadas.length > 0);
  // guia de beatbox quando o instrumento em foco é a bateria
  const bateria = useEstado((e) => {
    const c = e.projeto.camadas.find((x) => x.id === e.camadaSel);
    return !!perfil(c?.instrumento ?? e.ajustes.instrumento).bateria;
  });
  const nome = useEstado((e) => e.projeto.nome);
  return (
    <main class="estudio">
      <header class="topo">
        {temCamadas ? (
          <button
            class="titulo"
            onClick={() => {
              const n = prompt('Nome da ideia', nome)?.trim();
              if (n) setProjeto({ nome: n });
            }}
          >
            <h1>{nome} ✎</h1>
          </button>
        ) : (
          <h1>Reshimot</h1>
        )}
        {temCamadas && (
          <button class="link" onClick={novaIdeia}>
            + Nova ideia
          </button>
        )}
      </header>
      {temCamadas && <TagsProjeto />}
      <ControleBpm />
      <ConviteTeste />
      <BannerDeteccao />
      {temCamadas && (
        <>
          <PianoRoll />
          <Acoes />
          <Recorte />
          <BotaoShuffle />
        </>
      )}
      <div class="centro">
        <BotaoGravar pequeno={temCamadas} />
      </div>
      <Fonte />
      <Instrumentos />
      {bateria ? <GuiaBateria /> : <GuiaTecnicas />}
      <Metronomo />
      <ControleLoop />
      <TomEscala />
      {temCamadas && <Edicao />}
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
