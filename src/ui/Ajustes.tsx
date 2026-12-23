import { useEffect, useState } from 'preact/hooks';
import { set, setAjustes, useEstado } from '../store/store';
import type { Detector } from '../audio/detect';
import { Ic } from './Icone';
import { PainelSincronizacao } from './Sincronizacao';

const DETECTORES: [Detector, string, string][] = [
  ['auto', 'Automático', 'IA (basic-pitch); se falhar, usa o rápido'],
  ['ia', 'IA', 'Mais preciso com voz real; baixa ~1 MB na 1ª vez'],
  ['yin', 'Rápido (YIN)', 'Monofônico, instantâneo, funciona em qualquer aparelho'],
];

function Interruptor({ on, onClick, titulo, detalhe }: { on: boolean; onClick: () => void; titulo: string; detalhe?: string }) {
  return (
    <button class="opcao-linha" role="switch" aria-checked={on} onClick={onClick}>
      <span>
        <b>{titulo}</b>
        {detalhe && <small>{detalhe}</small>}
      </span>
      <span class={`interruptor ${on ? 'on' : ''}`} aria-hidden="true" />
    </button>
  );
}

export function Ajustes() {
  const aj = useEstado((e) => e.ajustes);
  const [uso, setUso] = useState('');
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage != null) setUso(`${(e.usage / 1024 / 1024).toFixed(1)} MB usados${e.quota ? ` de ${(e.quota / 1024 / 1024 / 1024).toFixed(1)} GB` : ''}`);
    });
  }, []);
  const alternar = (k: 'metronomo' | 'vibrar' | 'contagem' | 'autoDetectar') => setAjustes({ [k]: !aj[k] });
  return (
    <main class="ajustes">
      <header class="topo">
        <h1>Ajustes</h1>
      </header>
      <section class="painel">
        <h2>Detecção de notas</h2>
        {DETECTORES.map(([id, nome, desc]) => (
          <label class="opcao">
            <input type="radio" name="detector" checked={aj.detector === id} onChange={() => setAjustes({ detector: id })} />
            <span>
              <b>{nome}</b>
              <small>{desc}</small>
            </span>
          </label>
        ))}
      </section>
      <section class="painel">
        <h2>Gravação</h2>
        <div class="lista-opcoes">
          <Interruptor on={aj.metronomo} onClick={() => alternar('metronomo')} titulo="Metrônomo durante a gravação" />
          <Interruptor on={aj.vibrar} onClick={() => alternar('vibrar')} titulo="Vibrar no tempo" detalhe="Só em Android" />
          <Interruptor on={aj.contagem} onClick={() => alternar('contagem')} titulo="Contagem de 1 compasso" detalhe="1-2-3-4 antes de gravar" />
          <Interruptor on={aj.autoDetectar} onClick={() => alternar('autoDetectar')} titulo="Detectar BPM e tom" detalhe="Quando cantar sem metrônomo" />
        </div>
      </section>
      <section class="painel">
        <h2>Precisão</h2>
        <div class="lista-opcoes">
          <button class="opcao-linha" onClick={() => set({ modal: { tipo: 'precisao' } })}>
            <Ic.alvo />
            <span>
              <b>Teste de precisão</b>
              <small>{aj.ultimoTeste ? `Último: ${aj.ultimoTeste.acertos} de ${aj.ultimoTeste.total} notas` : 'Ajusta o app ao seu aparelho e à sua voz (25 s)'}</small>
            </span>
            <Ic.abrir class="seta" />
          </button>
          <button class="opcao-linha" onClick={() => set({ modal: { tipo: 'latencia' } })}>
            <Ic.tempo />
            <span>
              <b>Calibrar latência</b>
              <small>Compensação atual: <span class="num">{aj.latenciaMs} ms</span></small>
            </span>
            <Ic.abrir class="seta" />
          </button>
          <button class="opcao-linha" onClick={() => setAjustes({ avisoFonesVisto: false })}>
            <Ic.fones />
            <span>
              <b>Mostrar de novo o aviso de fones</b>
              <small>Aparece antes de gravar a 2ª camada</small>
            </span>
          </button>
        </div>
      </section>
      <PainelSincronizacao />
      <section class="painel">
        <h2>Sobre</h2>
        <p class="dica">
          Tudo fica neste aparelho (IndexedDB), sem servidor; com a sincronização ligada, também no seu repositório do GitHub. {uso}
          <br />
          Para instalar: no Chrome (Android), menu ⋮ → “Instalar app”; no Safari (iOS), Compartilhar → “Adicionar à Tela de Início”.
        </p>
      </section>
    </main>
  );
}
