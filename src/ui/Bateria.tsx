import { useState } from 'preact/hooks';
import { gravarExemplos } from '../engine/sessao';
import { classificarComTreino } from '../audio/onsets';
import { NOMES_PECAS } from '../midi/render';
import { PECAS, type DrumKind } from '../midi/types';
import { perfil } from '../profiles';
import { camada, get, set, setAjustes, setCamada, useEstado } from '../store/store';
import { Ic } from './Icone';

/** Como fazer cada peça com a boca. */
export const GUIA: Record<DrumKind, { som: string; dica: string }> = {
  kick: { som: '“tum”, “bum”, “b”', dica: 'grave e curto, com os lábios fechados' },
  snare: { som: '“pá”, “ka”, “pf”', dica: 'estalado, no meio' },
  hat: { som: '“ts”, “t”', dica: 'agudo e bem curto, com os dentes' },
  crash: { som: '“tssshhh”', dica: 'agudo e LONGO, solte o ar' },
};

export function GuiaBateria() {
  const treinados = useEstado((e) => PECAS.filter((k) => e.ajustes.sonsBateria[k]?.length).length);
  return (
    <section class="painel guia-bateria">
      <div class="guia-grade">
        {PECAS.map((k) => (
          <div class="guia-item">
            <b>{NOMES_PECAS[k]}</b>
            <span>{GUIA[k].som}</span>
            <small>{GUIA[k].dica}</small>
          </div>
        ))}
      </div>
      <button class="acao" onClick={() => set({ modal: { tipo: 'ensinar' } })}>
        <Ic.ensinar />
        Ensinar meus sons {treinados ? `(${treinados}/4 aprendidos)` : ''}
      </button>
    </section>
  );
}

/** Reaplica a classificação (com o treino atual) aos ataques da camada selecionada. */
function reclassificarCamada(): number {
  const c = camada(get().camadaSel);
  if (!c || !perfil(c.instrumento).bateria || c.travada) return 0;
  const treino = get().ajustes.sonsBateria;
  let mudou = 0;
  const hits = c.hits.map((h) => {
    if (h.centroide == null || h.grave == null || h.decaimento == null) return h;
    const kind = classificarComTreino({ centroide: h.centroide, grave: h.grave, decaimento: h.decaimento }, treino);
    if (kind !== h.kind) mudou++;
    return { ...h, kind };
  });
  if (mudou) setCamada(c.id, { hits });
  return mudou;
}

export function ModalEnsinar() {
  const sons = useEstado((e) => e.ajustes.sonsBateria);
  const temBateriaSel = useEstado((e) => {
    const c = e.projeto.camadas.find((x) => x.id === e.camadaSel);
    return !!c && !!perfil(c.instrumento).bateria;
  });
  const [gravando, setGravando] = useState<DrumKind | null>(null);
  const fechar = () => set({ modal: null });
  const ensinar = async (k: DrumKind) => {
    setGravando(k);
    try {
      const ex = await gravarExemplos(4);
      if (!ex.length) set({ aviso: `Não ouvi nenhum ${NOMES_PECAS[k].toLowerCase()}. Chegue mais perto do microfone.` });
      else setAjustes({ sonsBateria: { ...get().ajustes.sonsBateria, [k]: ex } });
    } catch (e) {
      set({ erro: e instanceof Error ? e.message : String(e) });
    } finally {
      setGravando(null);
    }
  };
  return (
    <div class="modal-fundo" onClick={fechar}>
      <div class="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>Ensinar meus sons</h2>
        <p>
          Cada pessoa faz o beatbox de um jeito. Toque em uma peça e repita o som dela <b>4 a 6 vezes</b> nos 4 segundos seguintes. Ensine pelo
          menos 2 peças; as que faltarem usam as regras padrão.
        </p>
        <ul class="ensinar">
          {PECAS.map((k) => (
            <li>
              <span>
                <b>{NOMES_PECAS[k]}</b> <small>{GUIA[k].som}</small>
              </span>
              <span class="dica">{sons[k]?.length ? `${sons[k]!.length} ok` : '—'}</span>
              <button class={`acao ${gravando === k ? 'gravando' : ''}`} disabled={!!gravando} onClick={() => ensinar(k)}>
                {gravando === k ? 'Ouvindo…' : sons[k]?.length ? 'Regravar' : 'Gravar'}
              </button>
            </li>
          ))}
        </ul>
        <div class="acoes" style={{ marginTop: '12px' }}>
          <button class="acao perigo" disabled={!!gravando} onClick={() => setAjustes({ sonsBateria: {} })}>
            Esquecer
          </button>
          {temBateriaSel && (
            <button
              class="acao"
              disabled={!!gravando}
              onClick={() => {
                const n = reclassificarCamada();
                set({ aviso: n ? `${n} ataque(s) reclassificado(s).` : 'Nada mudou nesta camada.' });
              }}
            >
              Aplicar à camada
            </button>
          )}
          <button class="acao destaque" disabled={!!gravando} onClick={fechar}>
            Pronto
          </button>
        </div>
      </div>
    </div>
  );
}
