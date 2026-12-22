import { useState } from 'preact/hooks';
import { ficarComCompassos } from '../midi/recorte';
import { get, set, setProjeto, useEstado } from '../store/store';
import type { Projeto } from '../store/model';
import { Ic } from './Icone';

let antes: Projeto | null = null;

/** Marcar os compassos que ficaram bons e ficar só com eles (em todas as camadas). */
export function Recorte() {
  const compassos = useEstado((e) => e.projeto.compassos);
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<number[]>([]);
  const [podeDesfazer, setPodeDesfazer] = useState(false);
  const ks = Array.from({ length: compassos }, (_, k) => k);
  const alternar = (k: number) => setMarcados((m) => (m.includes(k) ? m.filter((x) => x !== k) : [...m, k]));
  const aplicar = () => {
    const p = get().projeto;
    if (p.camadas.some((c) => c.travada)) return set({ aviso: 'Destrave as camadas antes de recortar.' });
    antes = structuredClone(p);
    setProjeto(ficarComCompassos(p, marcados));
    set({ aviso: `Ficou só com ${marcados.length === 1 ? 'o compasso' : 'os compassos'} ${[...marcados].sort((a, b) => a - b).map((k) => k + 1).join(', ')}.` });
    setMarcados([]);
    setAberto(false);
    setPodeDesfazer(true);
  };
  const desfazer = () => {
    if (!antes) return;
    setProjeto(antes);
    antes = null;
    setPodeDesfazer(false);
  };
  if (!aberto)
    return (
      <div class="acoes">
        <button class="acao" disabled={compassos < 2} onClick={() => setAberto(true)}>
          <Ic.cortar />
          Ficar só com os compassos bons
        </button>
        {podeDesfazer && (
          <button class="acao" onClick={desfazer}>
            <Ic.desfazer />
          Desfazer recorte
          </button>
        )}
      </div>
    );
  return (
    <section class="painel recorte">
      <b>Marque os compassos que ficaram bons</b>
      <small class="dica">Os outros saem de todas as camadas e os marcados ficam em sequência.</small>
      <div class="recorte-compassos">
        {ks.map((k) => (
          <button class={`chip ${marcados.includes(k) ? 'on' : ''}`} aria-pressed={marcados.includes(k)} onClick={() => alternar(k)}>
            {k + 1}
          </button>
        ))}
      </div>
      <div class="acoes">
        <button class="acao" onClick={() => (setAberto(false), setMarcados([]))}>
          Cancelar
        </button>
        <button class="acao destaque" disabled={!marcados.length || marcados.length === compassos} onClick={aplicar}>
          Ficar com {marcados.length || '…'}
        </button>
      </div>
    </section>
  );
}
