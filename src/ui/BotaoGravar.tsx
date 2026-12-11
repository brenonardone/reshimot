import { useEffect, useRef } from 'preact/hooks';
import { gravador } from '../audio/recorder';
import { gravar, pararGravacao } from '../engine/sessao';
import { get, set, useEstado } from '../store/store';

/** Pede o aviso de fones antes da 2ª camada (uma vez). */
export function pedirGravar(substituir?: string) {
  const e = get();
  const outras = e.projeto.camadas.filter((c) => c.id !== substituir);
  if (outras.length >= 1 && !e.ajustes.avisoFonesVisto) {
    set({ modal: { tipo: 'fones', substituir } });
    return;
  }
  gravar({ substituir });
}

export function BotaoGravar({ pequeno = false }: { pequeno?: boolean }) {
  const fase = useEstado((e) => e.fase);
  const contagem = useEstado((e) => e.contagem);
  const progresso = useEstado((e) => e.progresso);
  const temCamadas = useEstado((e) => e.projeto.camadas.length > 0);
  const anel = useRef<HTMLDivElement>(null);

  // medidor de volume da voz: atualiza uma variável CSS sem re-renderizar
  useEffect(() => {
    let raf = 0;
    let suave = 0;
    const loop = () => {
      const alvo = Math.min(1, Math.sqrt(gravador.nivel) * 2.2);
      suave += (alvo - suave) * 0.35;
      anel.current?.style.setProperty('--nivel', suave.toFixed(3));
      raf = requestAnimationFrame(loop);
    };
    if (fase === 'gravando' || fase === 'contagem') loop();
    else anel.current?.style.setProperty('--nivel', '0');
    return () => cancelAnimationFrame(raf);
  }, [fase]);

  const ativo = fase === 'gravando' || fase === 'contagem';
  const rotulo =
    fase === 'contagem' ? String(contagem) : fase === 'gravando' ? 'Parar' : fase === 'convertendo' ? `${Math.round(progresso * 100)}%` : temCamadas ? '+ Camada' : 'Gravar';

  return (
    <div class={`gravar-wrap ${pequeno ? 'pequeno' : ''}`} ref={anel}>
      <div class="nivel-anel" />
      <button
        class={`gravar ${ativo ? 'ativo' : ''} ${fase}`}
        disabled={fase === 'convertendo'}
        onClick={() => (ativo ? pararGravacao() : pedirGravar())}
        aria-label={ativo ? 'Parar gravação' : 'Gravar'}
      >
        {fase === 'convertendo' ? <span class="girando" /> : null}
        <span class="gravar-rotulo">{rotulo}</span>
      </button>
    </div>
  );
}
