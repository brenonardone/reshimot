import { useEffect, useState } from 'preact/hooks';
import * as Tone from 'tone';
import { gravar } from './engine/sessao';
import { get, set, setAjustes, useEstado } from './store/store';
import { Estudio, atalhoGravar } from './ui/Estudio';
import { Biblioteca } from './ui/Biblioteca';
import { Ajustes } from './ui/Ajustes';
import { Progressoes } from './ui/Progressoes';
import { Arpejador } from './ui/Arpejador';
import type { Tela } from './store/store';
import { ModalLatencia } from './ui/Loop';
import { ModalEnsinar } from './ui/Bateria';
import { ModalTecnicas } from './ui/Tecnicas';
import { ModalPrecisao } from './ui/Precisao';

function Avisos() {
  const erro = useEstado((e) => e.erro);
  const aviso = useEstado((e) => e.aviso);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => set({ aviso: null }), 4000);
    return () => clearTimeout(t);
  }, [aviso]);
  if (!erro && !aviso) return null;
  return (
    <div class={`toast ${erro ? 'erro' : ''}`} role="alert" onClick={() => set({ erro: null, aviso: null })}>
      {erro ?? aviso}
      <span class="fechar">✕</span>
    </div>
  );
}

function Modais() {
  const modal = useEstado((e) => e.modal);
  if (!modal) return null;
  if (modal.tipo === 'fones')
    return (
      <div class="modal-fundo">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>🎧 Use fones de ouvido</h2>
          <p>
            Para gravar uma camada nova, as anteriores vão tocar junto. Sem fones, o microfone capta esse som e a detecção erra.
            Prefira <b>fones com fio</b>: os Bluetooth têm atraso que desalinha a gravação.
          </p>
          <div class="acoes">
            <button class="acao" onClick={() => set({ modal: null })}>
              Cancelar
            </button>
            <button
              class="acao"
              onClick={() => {
                setAjustes({ avisoFonesVisto: true, silencioso: true, metronomo: true });
                set({ modal: null, aviso: '💡 Metrônomo silencioso: a tela pisca no tempo. Grave longe do alto-falante.' });
                gravar({ substituir: modal.substituir });
              }}
            >
              Estou sem fone
            </button>
            <button
              class="acao destaque"
              onClick={() => {
                setAjustes({ avisoFonesVisto: true });
                set({ modal: null });
                gravar({ substituir: modal.substituir });
              }}
            >
              Entendi, gravar
            </button>
          </div>
        </div>
      </div>
    );
  if (modal.tipo === 'latencia') return <ModalLatencia />;
  if (modal.tipo === 'ensinar') return <ModalEnsinar />;
  if (modal.tipo === 'tecnicas') return <ModalTecnicas />;
  if (modal.tipo === 'precisao') return <ModalPrecisao />;
  return null;
}

/** Atalho "Gravar agora": tenta gravar direto; se o navegador exigir um toque, mostra um botão gigante. */
function AtalhoGravar() {
  const [pedir, setPedir] = useState(false);
  useEffect(() => {
    if (!atalhoGravar()) return;
    Tone.start()
      .then(() => (Tone.getContext().state === 'running' ? gravar() : setPedir(true)))
      .catch(() => setPedir(true));
    const t = setTimeout(() => {
      if (Tone.getContext().state !== 'running' && get().fase === 'pronto') setPedir(true);
    }, 300);
    return () => clearTimeout(t);
  }, []);
  if (!pedir) return null;
  return (
    <button
      class="atalho-gravar"
      onClick={() => {
        setPedir(false);
        gravar();
      }}
    >
      <span>●</span>
      Toque em qualquer lugar para gravar
    </button>
  );
}

const NAV: [Tela, string, string][] = [
  ['estudio', '🎙️', 'Estúdio'],
  ['progressoes', '🎼', 'Progressões'],
  ['arpejador', '🎹', 'Arpejador'],
  ['biblioteca', '📚', 'Biblioteca'],
  ['ajustes', '⚙️', 'Ajustes'],
];

function Navegacao() {
  const tela = useEstado((e) => e.tela);
  const fase = useEstado((e) => e.fase);
  return (
    <nav class="nav">
      {NAV.map(([id, ic, nome]) => (
        <button class={tela === id ? 'on' : ''} disabled={fase !== 'pronto' && id !== 'estudio'} aria-current={tela === id ? 'page' : undefined} onClick={() => set({ tela: id })}>
          <span>{ic}</span>
          {nome}
        </button>
      ))}
    </nav>
  );
}

export function App() {
  const tela = useEstado((e) => e.tela);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('tela') === 'biblioteca') set({ tela: 'biblioteca' });
  }, []);
  return (
    <>
      {tela === 'estudio' && <Estudio />}
      {tela === 'progressoes' && <Progressoes />}
      {tela === 'arpejador' && <Arpejador />}
      {tela === 'biblioteca' && <Biblioteca />}
      {tela === 'ajustes' && <Ajustes />}
      <Navegacao />
      <Avisos />
      <Modais />
      <AtalhoGravar />
    </>
  );
}
