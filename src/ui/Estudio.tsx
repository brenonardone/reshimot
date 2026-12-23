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
import { ConviteTeste } from './Precisao';
import { Recorte } from './Recorte';
import { Ic } from './Icone';
import { Transporte } from './Transporte';
import { FaixaSync } from './Sincronizacao';
import { useRef, useState } from 'preact/hooks';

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
    <div class="grade-opcoes">
      <button class={`toggle ${met ? 'on' : ''}`} onClick={() => setAjustes({ metronomo: !met })} aria-pressed={met}>
        <span class="toggle-led" aria-hidden="true" />
        Metrônomo
      </button>
      <button class={`toggle ${sil ? 'on' : ''}`} onClick={() => setAjustes({ silencioso: !sil, metronomo: true })} aria-pressed={sil} aria-label="Metrônomo silencioso (só luz)">
        {sil ? <Ic.luz /> : <Ic.som />}
        {sil ? 'Só luz' : 'Com som'}
      </button>
      <button class={`toggle ${cont ? 'on' : ''}`} onClick={() => setAjustes({ contagem: !cont })} aria-pressed={cont}>
        <span class="toggle-led" aria-hidden="true" />
        Contagem
      </button>
      <button class="toggle" onClick={() => set({ modal: { tipo: 'latencia' } })} aria-label="Calibrar latência">
        <Ic.tempo />
        <span class="num">{cal || lat > 0 ? `${lat} ms` : 'auto'}</span>
      </button>
      <button class="toggle" onClick={() => set({ modal: { tipo: 'precisao' } })} aria-label="Teste de precisão">
        <Ic.alvo />
        Teste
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
        <Ic.buscar size={16} /> {d.soTom ? 'Tom' : <>Detectei <b>{d.bpm} BPM</b></>}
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
        <Ic.desfazer />
      </button>
      <button class="mini" aria-label="Fechar" onClick={() => set({ deteccao: null })}>
        <Ic.fechar />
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
        {tocando ? <Ic.parar fill="currentColor" /> : <Ic.tocar fill="currentColor" />}
        {tocando ? 'Parar' : 'Tocar'}
      </button>
      <button class="acao grande destaque" onClick={baixarMidi}>
        <Ic.baixar />
        Baixar .mid
      </button>
      <button class="acao grande icone" onClick={compartilhar} aria-label="Compartilhar" title="Compartilhar">
        <Ic.compartilhar />
      </button>
      <button class={`acao grande icone ${salvo ? 'on' : ''}`} onClick={() => salvar()} aria-label={salvo ? 'Salvo' : 'Salvar'} title={salvo ? 'Salvo' : 'Salvar'}>
        {salvo ? <Ic.ok /> : <Ic.salvar />}
      </button>
    </div>
  );
}

function Edicao() {
  const [varios, setVarios] = useState(false);
  return (
    <>
      <section class="secao">
        <h2 class="secao-titulo">Camadas</h2>
        <ListaCamadas />
        <button class="acao" onClick={() => setVarios(true)}>
          <Ic.camadas />
          Gerar em vários instrumentos
        </button>
        {varios && <VariosInstrumentos fechar={() => setVarios(false)} />}
      </section>
      <section class="secao">
        <h2 class="secao-titulo">Ajuste fino</h2>
        <Paineis />
      </section>
    </>
  );
}

export function Estudio() {
  const temCamadas = useEstado((e) => e.projeto.camadas.length > 0);
  const secGravar = useRef<HTMLElement>(null);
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
            <h1>{nome}</h1>
            <Ic.editar size={15} class="titulo-editar" />
          </button>
        ) : (
          <div class="titulo-bloco">
            <h1>Estúdio</h1>
            <p class="subtitulo">Cante ou toque uma ideia; ela vira MIDI.</p>
          </div>
        )}
        {temCamadas && (
          <button class="link" onClick={novaIdeia}>
            <Ic.novo size={16} />
            Nova ideia
          </button>
        )}
      </header>
      {temCamadas && <TagsProjeto />}
      <FaixaSync />
      <ConviteTeste />
      <BannerDeteccao />
      {temCamadas && (
        <section class="secao secao-resultado">
          <PianoRoll />
          <Acoes />
          <BotaoShuffle />
          <Recorte />
        </section>
      )}
      <section class="secao secao-gravar" ref={secGravar}>
        <ControleBpm />
        <div class="centro">
          <BotaoGravar pequeno={temCamadas} />
        </div>
        <Metronomo />
      </section>
      <section class="secao">
        <h2 class="secao-titulo">Instrumento</h2>
        <Fonte />
        <Instrumentos />
        {bateria ? <GuiaBateria /> : <GuiaTecnicas />}
      </section>
      <section class="secao">
        <h2 class="secao-titulo">Loop e tom</h2>
        <ControleLoop />
        <TomEscala />
      </section>
      {temCamadas && <Edicao />}
      {temCamadas && <Transporte alvo={secGravar} />}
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
