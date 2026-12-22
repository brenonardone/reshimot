import { useState } from 'preact/hooks';
import { gravarNotasExemplo } from '../engine/sessao';
import { aprender, medirReferencia } from '../audio/calibrar';
import { nomeArt, SIMBOLO_ART } from '../midi/articulacao';
import type { Art, Profile } from '../midi/types';
import { perfil } from '../profiles';
import { get, set, setAjustes, useEstado } from '../store/store';
import { Ic } from './Icone';

/** Sílaba "normal" de cada instrumento (como se canta a nota sem técnica). */
export function silaba(prof: Profile): string {
  if (prof.categoria === 'Graves') return 'dum';
  if (prof.id === 'violao' || prof.id === 'guitarra' || prof.id === 'harpa') return 'ná';
  if (prof.categoria === 'Sopros') return 'du';
  if (prof.categoria === 'Teclas' || prof.categoria === 'Percussão') return 'tá';
  return 'la';
}

/** Como cantar cada técnica (`S` = sílaba do instrumento). */
const COMO: Record<Art, { faca: (s: string) => string; segundos: number }> = {
  vibrato: { faca: (s) => `Segure a nota e ondule a voz: “${s}uuu~~~”`, segundos: 4 },
  slide: { faca: (s) => `Escorregue de uma nota para outra sem parar a voz: “${s}uuu↗iii”`, segundos: 4 },
  bend: { faca: (s) => `Comece mais grave e suba até a nota: “↗${s}”`, segundos: 4 },
  ghost: { faca: (s) => `Alterne forte e quase sussurrado: “${s.toUpperCase()} ${s} ${s.toUpperCase()} ${s}”`, segundos: 5 },
  acento: { faca: (s) => `Alterne normal e bem forte: “${s} ${s} ${s.toUpperCase()}! ${s}”`, segundos: 5 },
  staccato: { faca: () => `Curto e solto, com consoante dura: “ta . ta . ta . ta”`, segundos: 4 },
  legato: { faca: (s) => `Mude de nota sem nova sílaba: “${s}aaa-aaa” (sem repetir a consoante)`, segundos: 0 },
  fall: { faca: (s) => `Deixe a nota cair no fim: “${s}ááu↘”`, segundos: 4 },
  crescendo: { faca: () => `Comece bem fraco e cresça numa nota só: “aaaAAA”`, segundos: 4 },
};

function usePerfilEmFoco(): Profile {
  return perfil(
    useEstado((e) => {
      const c = e.projeto.camadas.find((x) => x.id === e.camadaSel);
      return c?.instrumento ?? e.ajustes.instrumento;
    }),
  );
}

/** Guia "Como cantar" do instrumento em foco (recolhível). */
export function GuiaTecnicas() {
  const prof = usePerfilEmFoco();
  const aprendidas = useEstado((e) => e.ajustes.tecnicasVoz?.aprendidas ?? {});
  const fonte = useEstado((e) => e.ajustes.fonte ?? 'voz');
  const arts = prof.articulacoes ?? [];
  if (prof.bateria || !arts.length || fonte === 'instrumento') return null;
  const s = silaba(prof);
  const nAprendidas = arts.filter((a) => aprendidas[a]).length;
  return (
    <details class="painel guia-tecnicas">
      <summary>
        Como cantar no <b>{prof.nome}</b> <small>{arts.length} técnicas</small>
      </summary>
      <p class="dica">
        Normal: “{s}”. O app reconhece sozinho; ajuste a sensibilidade em Expressão → Realismo.
      </p>
      <ul class="guia-lista">
        {arts.map((a) => (
          <li>
            <span class="sim">{SIMBOLO_ART[a]}</span>
            <b>{nomeArt(a, prof)}</b>
            <span>{COMO[a].faca(s)}</span>
            {aprendidas[a] && <small class="ok">Aprendido</small>}
          </li>
        ))}
      </ul>
      <button class="acao" onClick={() => set({ modal: { tipo: 'tecnicas' } })}>
        <Ic.ensinar />
        Ensinar meu jeito {nAprendidas ? `(${nAprendidas} aprendidas)` : ''}
      </button>
    </details>
  );
}

export function ModalTecnicas() {
  const prof = usePerfilEmFoco();
  const tv = useEstado((e) => e.ajustes.tecnicasVoz ?? { limiares: {}, aprendidas: {} });
  const [gravando, setGravando] = useState<Art | 'normal' | null>(null);
  const [msg, setMsgLocal] = useState<string>('');
  const setMsg = (m: string) => {
    setMsgLocal(m);
    if (m) set({ aviso: m });
  };
  const s = silaba(prof);
  const arts = (prof.articulacoes ?? []).filter((a) => COMO[a].segundos > 0);
  const fechar = () => set({ modal: null });

  const gravarNormal = async () => {
    setGravando('normal');
    setMsg('');
    try {
      const ref = medirReferencia(await gravarNotasExemplo(5));
      if (!ref) setMsg('Não ouvi nada. Cante mais perto do microfone.');
      else {
        setAjustes({ tecnicasVoz: { ...get().ajustes.tecnicasVoz, referencia: ref } });
        setMsg('Voz normal registrada.');
      }
    } catch (e) {
      set({ erro: e instanceof Error ? e.message : String(e) });
    } finally {
      setGravando(null);
    }
  };

  const ensinar = async (a: Art) => {
    setGravando(a);
    setMsg('');
    try {
      const notas = await gravarNotasExemplo(COMO[a].segundos);
      const atual = get().ajustes.tecnicasVoz;
      const r = aprender(a, notas, atual.referencia ?? null);
      if (!r.ok) setMsg(`${nomeArt(a, prof)}: ${r.motivo}`);
      else {
        setAjustes({ tecnicasVoz: { ...atual, limiares: { ...atual.limiares, ...r.limiares }, aprendidas: { ...atual.aprendidas, [a]: r.resumo } } });
        setMsg(`${nomeArt(a, prof)} aprendido (${r.resumo}). Já vale para as camadas.`);
      }
    } catch (e) {
      set({ erro: e instanceof Error ? e.message : String(e) });
    } finally {
      setGravando(null);
    }
  };

  return (
    <div class="modal-fundo" onClick={fechar}>
      <div class="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>Ensinar meu jeito</h2>
        <p>
          Cada pessoa canta as técnicas de um jeito. Comece pela <b>voz normal</b> (a referência) e depois grave as técnicas que quiser. O que você
          ensinar vale para todos os instrumentos.
        </p>
        <ul class="ensinar">
          <li>
            <span>
              <b>Voz normal</b> <small>“{s} {s} {s}aaaa”, sem técnica, 5 s</small>
            </span>
            <span class="dica">{tv.referencia ? <Ic.ok size={16} /> : '—'}</span>
            <button class={`acao ${gravando === 'normal' ? 'gravando' : ''}`} disabled={!!gravando} onClick={gravarNormal}>
              {gravando === 'normal' ? 'Ouvindo…' : tv.referencia ? 'Regravar' : 'Gravar'}
            </button>
          </li>
          {arts.map((a) => (
            <li>
              <span>
                <b>
                  {SIMBOLO_ART[a]} {nomeArt(a, prof)}
                </b>{' '}
                <small>{COMO[a].faca(s)}</small>
              </span>
              <span class="dica">{tv.aprendidas[a] ? <Ic.ok size={16} /> : '—'}</span>
              <button class={`acao ${gravando === a ? 'gravando' : ''}`} disabled={!!gravando} onClick={() => ensinar(a)}>
                {gravando === a ? 'Ouvindo…' : tv.aprendidas[a] ? 'Regravar' : 'Gravar'}
              </button>
            </li>
          ))}
        </ul>
        {msg && (
          <p class="dica" role="status">
            {msg}
          </p>
        )}
        <div class="acoes" style={{ marginTop: '12px' }}>
          <button
            class="acao perigo"
            disabled={!!gravando}
            onClick={() => {
              setAjustes({ tecnicasVoz: { limiares: {}, aprendidas: {} } });
              setMsg('Voltei aos limites padrão.');
            }}
          >
            Esquecer
          </button>
          <button class="acao destaque" disabled={!!gravando} onClick={fechar}>
            Pronto
          </button>
        </div>
      </div>
    </div>
  );
}
