import { useEffect, useRef, useState } from 'preact/hooks';
import { gravador } from '../audio/recorder';
import { pararGravacao } from '../engine/sessao';
import { parar, tocar } from '../engine/player';
import { useEstado } from '../store/store';
import { pedirGravar } from './BotaoGravar';
import { Ic } from './Icone';

/**
 * Barra de transporte fixa, ao alcance do polegar.
 * Aparece quando o botão grande de gravar sai da tela (ao editar o piano roll,
 * as camadas ou o groove), para tocar, parar e gravar sem rolar a página.
 * Padrão de gravadores e DAWs móveis: o transporte nunca some.
 */
export function Transporte({ alvo }: { alvo: { current: HTMLElement | null } }) {
  const [fora, setFora] = useState(false);
  const fase = useEstado((e) => e.fase);
  const tocando = useEstado((e) => e.tocando);
  const bpm = useEstado((e) => e.projeto.bpm);
  const compassos = useEstado((e) => e.projeto.compassos);
  const contagem = useEstado((e) => e.contagem);
  const medidor = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = alvo.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([e]) => setFora(!e.isIntersecting), { threshold: 0.15 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [alvo.current]);

  const gravando = fase === 'gravando' || fase === 'contagem';
  useEffect(() => {
    if (!gravando) return;
    let raf = 0;
    const loop = () => {
      medidor.current?.style.setProperty('--nivel', Math.min(1, Math.sqrt(gravador.nivel) * 2.2).toFixed(3));
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [gravando]);

  if (!fora) return null;

  const estado =
    fase === 'contagem' ? `Contagem ${contagem}` : fase === 'gravando' ? 'Gravando' : fase === 'convertendo' ? 'Convertendo…' : tocando ? 'Tocando' : 'Parado';

  return (
    <div class={`transporte ${gravando ? 'gravando' : ''}`} role="toolbar" aria-label="Transporte">
      <button
        class="transporte-btn"
        disabled={fase !== 'pronto'}
        onClick={() => (tocando ? parar() : tocar())}
        aria-label={tocando ? 'Parar o loop' : 'Tocar o loop'}
      >
        {tocando ? <Ic.parar fill="currentColor" /> : <Ic.tocar fill="currentColor" />}
      </button>
      <div class="transporte-info">
        <b class="num">
          {bpm} <small>BPM</small> · {compassos} <small>{compassos === 1 ? 'compasso' : 'compassos'}</small>
        </b>
        <span class="transporte-estado">
          {gravando && <span class="medidor" ref={medidor} />}
          {estado}
        </span>
      </div>
      <button
        class={`transporte-rec ${gravando ? 'ativo' : ''}`}
        disabled={fase === 'convertendo'}
        onClick={() => (gravando ? pararGravacao() : pedirGravar())}
        aria-label={gravando ? 'Parar a gravação' : 'Gravar nova camada'}
      >
        <span />
      </button>
    </div>
  );
}
