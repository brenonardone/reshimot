import { useState } from 'preact/hooks';
import { testePrecisao, type FaseTeste, type ResultadoTeste } from '../engine/sessao';
import { NOMES_NOTAS } from '../midi/theory';

/** Acertos se a nota for puxada para a escala maior da frase (o que 'Ajustar à escala' faz). */
function acertosNaEscala(notas: { esperada: number; cents?: number }[], base: number) {
  const graus = [0, 2, 4, 5, 7, 9, 11];
  return notas.filter((n) => {
    if (n.cents === undefined) return false;
    const alt = n.esperada + n.cents / 100;
    let melhor = 0, dist = Infinity;
    for (let o = -2; o <= 2; o++)
      for (const g of graus) {
        const c = base + 12 * o + g;
        if (Math.abs(alt - c) < dist) [melhor, dist] = [c, Math.abs(alt - c)];
      }
    return melhor === n.esperada;
  }).length;
}

const nome = (m: number) => NOMES_NOTAS[((Math.round(m) % 12) + 12) % 12];
import { set, setAjustes, useEstado } from '../store/store';
import { arquivoWav, enviarArquivo } from './acoes';
import { Ic } from './Icone';

const TEXTO: Record<FaseTeste, string> = {
  contagem: 'Prepare-se…',
  ouvir: 'Ouça a frase',
  prepare: 'Agora você! Em…',
  cantar: 'Cante a mesma frase (“lá lá lá…”)',
  analisando: 'Analisando…',
};

/** Card no estúdio enquanto o teste não foi feito. */
export function ConviteTeste() {
  const feito = useEstado((e) => !!e.ajustes.ultimoTeste?.v2 || !!e.ajustes.testeDispensado);
  if (feito) return null;
  return (
    <section class="painel convite-teste">
      <b>Ajuste o app ao seu aparelho e à sua voz</b>
      <span class="dica num">25 s</span>
      <p class="dica">O app toca uma frase curta e você repete. Ele mede o atraso do aparelho e a sua afinação, e se ajusta sozinho.</p>
      <div class="acoes">
        <button class="acao" onClick={() => setAjustes({ testeDispensado: true })}>
          Agora não
        </button>
        <button class="acao destaque" onClick={() => set({ modal: { tipo: 'precisao' } })}>
          Fazer o teste
        </button>
      </div>
    </section>
  );
}

export function ModalPrecisao() {
  const ultimo = useEstado((e) => e.ajustes.ultimoTeste);
  const [voz, setVoz] = useState<48 | 60>(60);
  const [fase, setFase] = useState<{ f: FaseTeste; n?: number } | null>(null);
  const [res, setRes] = useState<ResultadoTeste | null>(null);
  const rodando = !!fase && !res;
  const fechar = () => !rodando && set({ modal: null });

  const comecar = async () => {
    setRes(null);
    setFase({ f: 'contagem', n: 4 });
    try {
      const r = await testePrecisao(voz, (f, n) => setFase({ f, n }));
      setRes(r);
      const a = r.melhor === 'ia' && r.ia ? r.ia : r.rapido;
      // aplica na hora: atraso medido e o detector que acertou mais
      // o atraso aplicado é o do APARELHO (piano ouvido pelo microfone), não o da sua reação
      setAjustes({
        ...(r.aparelhoMs !== null ? { latenciaMs: Math.min(400, r.aparelhoMs), latenciaCalibrada: true } : {}),
        ...(a.acertos >= 4 ? { detector: r.melhor } : {}),
        ultimoTeste: { acertos: a.acertos, total: a.total, atrasoMs: r.latenciaMs, afinacaoCents: a.afinacaoCents, detector: r.melhor, quando: Date.now(), v2: true },
      });
    } catch (e) {
      set({ erro: e instanceof Error ? e.message : String(e) });
      setFase(null);
    }
  };

  const a = res ? (res.melhor === 'ia' && res.ia ? res.ia : res.rapido) : null;
  return (
    <div class="modal-fundo" onClick={fechar}>
      <div class="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>Teste de precisão</h2>
        {!fase && (
          <>
            <p>
              O app toca <b>8 notas</b> (Dó Ré Mi Fá Sol Fá Mi Ré). Depois de uma contagem, <b>repita igual</b>, uma nota por clique,
              com “lá”. Faça <b>sem fone</b> e com o volume alto: o microfone precisa ouvir o piano para medir o atraso do aparelho.
            </p>
            <div class="segmentado" role="radiogroup" aria-label="Sua voz">
              <button role="radio" aria-checked={voz === 48} class={voz === 48 ? 'on' : ''} onClick={() => setVoz(48)}>
                Voz grave
              </button>
              <button role="radio" aria-checked={voz === 60} class={voz === 60 ? 'on' : ''} onClick={() => setVoz(60)}>
                Voz aguda
              </button>
            </div>
            {ultimo && (
              <p class="dica">
                Último teste: {ultimo.acertos}/{ultimo.total} notas, atraso {ultimo.atrasoMs} ms.
              </p>
            )}
          </>
        )}
        {rodando && (
          <div class="teste-fase" aria-live="polite">
            <span>{TEXTO[fase!.f]}</span>
            {fase!.n !== undefined && fase!.f !== 'analisando' && <b>{fase!.n}</b>}
          </div>
        )}
        {res && a && (
          <div class="teste-resultado">
            <p class="placar">
              <b>
                {a.acertos}/{a.total}
              </b>{' '}
              notas certas
              {acertosNaEscala(a.notas, voz) > a.acertos && (
                <>
                  <br />
                  <small>
                    com “Ajustar à escala”: <b>{acertosNaEscala(a.notas, voz)}/{a.total}</b> (o app liga sozinho quando reconhece o tom)
                  </small>
                </>
              )}
            </p>
            <ul class="teste-notas">
              {a.notas.map((n) => (
                <li class={n.ok ? 'ok' : 'erro'}>
                  {nome(n.esperada)}
                  <small>{n.ok ? 'ok' : n.entendida !== undefined ? `→ ${nome(n.entendida)}` : 'não ouvi'}</small>
                  {n.cents !== undefined && <small class="cents">{n.cents > 0 ? '+' : ''}{n.cents}</small>}
                </li>
              ))}
            </ul>
            <p class="dica">
              O número embaixo de cada nota é a distância da sua voz até a nota certa, em cents (100 = 1 semitom), já descontada a sua afinação geral. Acima de ±50, a nota
              vira a vizinha.
            </p>
            <dl class="medidas">
              <dt>Atraso do aparelho</dt>
              <dd>
                <b class="num">{res.latenciaMs} ms</b>
                <small>{res.aparelhoMs !== null ? 'medido pelo microfone, aplicado' : 'estimado: o microfone não ouviu o piano (fone?)'}</small>
              </dd>
              <dt>Seu tempo</dt>
              <dd>
                <b class="num">{Math.abs(res.vozMs) <= 60 ? 'no tempo' : `${Math.abs(res.vozMs)} ms ${res.vozMs > 0 ? 'atrasado' : 'adiantado'}`}</b>
                {Math.abs(res.vozMs) > 60 && <small>a quantização corrige</small>}
              </dd>
              <dt>Sua afinação</dt>
              <dd>
                <b class="num">
                  {a.afinacaoCents > 0 ? '+' : ''}
                  {a.afinacaoCents} cents
                </b>
                <small>{Math.abs(a.afinacaoCents) >= 20 ? 'o app desconta sozinho' : 'ótima'}</small>
              </dd>
              <dt>Melhor detector</dt>
              <dd>
                <b>{res.melhor === 'ia' ? 'IA' : 'Rápido'}</b>
                <small class="num">{`IA ${res.ia ? `${res.ia.acertos}/8` : '—'} · rápido ${res.rapido.acertos}/8`}</small>
              </dd>
              {a.extras > 0 && (
                <>
                  <dt>Notas a mais</dt>
                  <dd>
                    <b class="num">{a.extras}</b>
                    <small>ruído ou nota “quebrada”</small>
                  </dd>
                </>
              )}
            </dl>
            <p class="diag num">
              IA: {res.iaInfo.notas} notas · {res.iaInfo.backend} · autoteste {res.iaInfo.autoteste === null ? '?' : res.iaInfo.autoteste ? 'ok' : 'falhou'}
              {res.iaInfo.erro ? ` · ${res.iaInfo.erro}` : ''}
            </p>
            {a.acertos < 4 && (
              <p class="dica erro-txt">
                Poucas notas reconhecidas. Tente mais perto do microfone, num lugar silencioso, com “lá” bem claro em cada luz. Se repetir, mande a
                gravação abaixo para analisarmos.
              </p>
            )}
          </div>
        )}
        <div class="acoes" style={{ marginTop: '12px' }}>
          {res && (
            <button class="acao" onClick={() => enviarArquivo(arquivoWav(res.audio, res.sampleRate, 'teste-precisao'), 'Teste de precisão do Reshimot')}>
              <Ic.baixar />
              Gravação (.wav)
            </button>
          )}
          {!rodando && (
            <button class="acao" onClick={fechar}>
              Fechar
            </button>
          )}
          <button class="acao destaque" disabled={rodando} onClick={comecar}>
            {res ? 'Repetir' : rodando ? '…' : 'Começar'}
          </button>
        </div>
      </div>
    </div>
  );
}
