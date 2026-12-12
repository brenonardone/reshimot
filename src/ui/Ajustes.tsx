import { useEffect, useState } from 'preact/hooks';
import { set, setAjustes, useEstado } from '../store/store';
import type { Detector } from '../audio/detect';

const DETECTORES: [Detector, string, string][] = [
  ['auto', 'Automático', 'IA (basic-pitch); se falhar, usa o rápido'],
  ['ia', 'IA', 'Mais preciso com voz real; baixa ~1 MB na 1ª vez'],
  ['yin', 'Rápido (YIN)', 'Monofônico, instantâneo, funciona em qualquer aparelho'],
];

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
        <button class={`toggle ${aj.metronomo ? 'on' : ''}`} aria-pressed={aj.metronomo} onClick={() => alternar('metronomo')}>
          🥢 Metrônomo durante a gravação
        </button>
        <button class={`toggle ${aj.vibrar ? 'on' : ''}`} aria-pressed={aj.vibrar} onClick={() => alternar('vibrar')}>
          📳 Vibrar no tempo (Android)
        </button>
        <button class={`toggle ${aj.contagem ? 'on' : ''}`} aria-pressed={aj.contagem} onClick={() => alternar('contagem')}>
          1-2-3-4 Contagem de 1 compasso
        </button>
        <button class={`toggle ${aj.autoDetectar ? 'on' : ''}`} aria-pressed={aj.autoDetectar} onClick={() => alternar('autoDetectar')}>
          🔎 Detectar BPM e tom quando cantar sem metrônomo
        </button>
        <button class="acao destaque" onClick={() => set({ modal: { tipo: 'precisao' } })}>
          🎯 Teste de precisão{aj.ultimoTeste ? ` (${aj.ultimoTeste.acertos}/${aj.ultimoTeste.total})` : ''}
        </button>
        <button class="acao" onClick={() => set({ modal: { tipo: 'latencia' } })}>
          ⏱ Calibrar latência ({aj.latenciaMs} ms)
        </button>
        <button class="acao" onClick={() => setAjustes({ avisoFonesVisto: false })}>
          🎧 Mostrar de novo o aviso de fones
        </button>
      </section>
      <section class="painel">
        <h2>Sobre</h2>
        <p class="dica">
          Tudo fica só neste aparelho (IndexedDB), sem servidor. {uso}
          <br />
          Para instalar: no Chrome (Android), menu ⋮ → “Instalar app”; no Safari (iOS), Compartilhar → “Adicionar à Tela de Início”.
        </p>
      </section>
    </main>
  );
}
