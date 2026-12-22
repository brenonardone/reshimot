import { useState } from 'preact/hooks';
import { calibrarLatencia } from '../engine/sessao';
import { set, setAjustes, setProjeto, useEstado } from '../store/store';
import { Ic } from './Icone';

const TAMANHOS = [1, 2, 4, 8];

/** Tamanho do loop + TRAVAR LOOP. */
export function ControleLoop() {
  const compassos = useEstado((e) => e.projeto.compassos);
  const travado = useEstado((e) => e.projeto.travarLoop);
  const temCamadas = useEstado((e) => e.projeto.camadas.length > 0);
  return (
    <div class="loop">
      <div class="segmentado" role="radiogroup" aria-label="Tamanho do loop em compassos">
        {TAMANHOS.map((n) => (
          <button role="radio" aria-checked={compassos === n} class={compassos === n ? 'on' : ''} onClick={() => setProjeto({ compassos: n })}>
            {n}
          </button>
        ))}
        {!TAMANHOS.includes(compassos) && (
          <button role="radio" aria-checked class="on">
            {compassos}
          </button>
        )}
      </div>
      <button
        class={`toggle trava-loop ${travado ? 'on' : ''}`}
        aria-pressed={travado}
        onClick={() => setProjeto({ travarLoop: !travado })}
        title={temCamadas ? 'Com camadas, a gravação sempre segue o loop' : ''}
      >
        {travado ? <Ic.trava size={16} /> : <Ic.destrava size={16} />}
        Travar loop
      </button>
    </div>
  );
}

export function ModalLatencia() {
  const lat = useEstado((e) => e.ajustes.latenciaMs);
  const [estado, setEstado] = useState<'pronto' | 'medindo' | 'erro' | 'ok'>('pronto');
  const fechar = () => set({ modal: null });
  const medir = async () => {
    setEstado('medindo');
    try {
      const r = await calibrarLatencia();
      if (!r) return setEstado('erro');
      setAjustes({ latenciaMs: r.ms, latenciaCalibrada: true });
      setEstado('ok');
    } catch (e) {
      set({ erro: e instanceof Error ? e.message : String(e) });
      setEstado('erro');
    }
  };
  return (
    <div class="modal-fundo" onClick={fechar}>
      <div class="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>Calibrar latência</h2>
        <p>
          Tire os fones, aumente o volume e fique em silêncio. O app toca 8 cliques e mede quanto tempo o som leva para voltar pelo
          microfone. Esse atraso é descontado das gravações para alinhar as camadas.
        </p>
        {estado === 'erro' && <p class="dica erro-txt">Não consegui ouvir os cliques com clareza. Aumente o volume e tente de novo.</p>}
        {estado === 'ok' && <p class="dica ok-txt">Pronto! Latência medida: {lat} ms.</p>}
        <label class="slider">
          <span>
            Compensação <b>{lat} ms</b> (ajuste fino)
          </span>
          <input type="range" min={0} max={400} step={1} value={lat} onInput={(e) => setAjustes({ latenciaMs: Number((e.target as HTMLInputElement).value), latenciaCalibrada: true })} />
        </label>
        <div class="acoes" style={{ marginTop: '10px' }}>
          <button class="acao" onClick={fechar}>
            Fechar
          </button>
          <button class="acao destaque" disabled={estado === 'medindo'} onClick={medir}>
            {estado === 'medindo' ? 'Ouvindo…' : 'Calibrar'}
          </button>
        </div>
      </div>
    </div>
  );
}
