/** Peças comuns das abas Progressões e Arpejador. */
import { useEffect, useState } from 'preact/hooks';
import { lerCifra, lerNota, nomeCifra, nomesDasNotas, QUALIDADES, TENSOES, type Cifra, type Tensao } from '../harmonia/cifra';
import { getH, setH, useH } from '../harmonia/estado';
import { notasDosAcordes, saidasMidi, SONS, temWebMidi, projetoDaHarmonia } from '../harmonia/midi';
import { tocarAgora, posicaoLoop } from '../harmonia/tocador';
import { nomeArquivo } from '../midi/export';
import { get, set, store } from '../store/store';
import { podeSair, salvar } from './projeto-acoes';
import { baixarArquivo } from './acoes';
import { Ic } from './Icone';

const LETRAS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/** Sufixo da cifra (tudo depois da raiz). */
const sufixo = (c: Cifra) => nomeCifra(c).slice(c.raizNome.length);

export function definirAcorde(texto: string) {
  setH({ texto, acorde: lerCifra(texto) });
}

/** Campo de texto + teclado de acordes + notas + ouvir. */
export function EntradaAcorde({ compacta = false }: { compacta?: boolean }) {
  const texto = useH((e) => e.texto);
  const acorde = useH((e) => e.acorde);
  const [teclado, setTeclado] = useState(!compacta);
  const raiz = acorde ? lerNota(acorde.raizNome) : null;
  const letra = raiz ? LETRAS[raiz.letra] : 'C';
  const acc = acorde?.raizNome.slice(1) ?? '';
  const trocarRaiz = (l: string, a: string) => definirAcorde(l + a + (acorde ? sufixo(acorde) : ''));
  const qualidade = (q: string) => definirAcorde((acorde?.raizNome ?? letra + acc) + q + (acorde?.baixo ? `/${acorde.baixo.nome}` : ''));
  const alternarTensao = (t: Tensao) => {
    if (!acorde) return;
    const tem = acorde.tensoes.includes(t);
    const tensoes = TENSOES.filter((x) => (x === t ? !tem : acorde.tensoes.includes(x)));
    definirAcorde(nomeCifra({ ...acorde, tensoes }));
  };
  const ouvir = () => {
    const e = getH();
    if (!e.acorde) return;
    void tocarAgora(notasDosAcordes([{ cifra: e.acorde, inicio: 0, dur: 3 }], { ritmo: 'longo', inversao: 0, swing: 50 }), e.som, e.bpm, e.saidaMidi, e.somInterno);
  };
  return (
    <section class="painel entrada-acorde">
      <div class="linha-acorde">
        <input
          type="text"
          class="campo-cifra"
          value={texto}
          aria-label="Acorde"
          placeholder="Ex.: Ebm7(#5), G7(b9), Cmaj7"
          autocapitalize="off"
          autocomplete="off"
          spellcheck={false}
          onInput={(e) => definirAcorde((e.target as HTMLInputElement).value)}
        />
        <button class="acao destaque ouvir-acorde" disabled={!acorde} onClick={ouvir} aria-label="Ouvir o acorde" title="Ouvir o acorde">
          <Ic.tocar fill="currentColor" />
        </button>
      </div>
      <p class={`dica notas-acorde ${acorde ? '' : 'erro-txt'}`}>
        {acorde ? (
          <>
            <b>{nomeCifra(acorde)}</b> · {nomesDasNotas(acorde).join(' · ')}
          </>
        ) : texto.trim() ? (
          'Não entendi essa cifra. Ex.: Eb7m 5+, Ebm7#5, G7(b9), F#m7b5, C/E'
        ) : (
          'Digite ou monte um acorde'
        )}
      </p>
      {compacta && (
        <button class="link" onClick={() => setTeclado(!teclado)}>
          {teclado ? 'Esconder teclado de acordes' : 'Mostrar teclado de acordes'}
        </button>
      )}
      {teclado && (
        <div class="teclado-acordes">
          <div class="teclas-raiz">
            {LETRAS.map((l) => (
              <button class={`tecla ${l === letra ? 'on' : ''}`} aria-pressed={l === letra} onClick={() => trocarRaiz(l, acc)}>
                {l}
              </button>
            ))}
          </div>
          <div class="segmentado" role="radiogroup" aria-label="Acidente">
            {[
              ['b', '♭'],
              ['', '♮'],
              ['#', '♯'],
            ].map(([a, r]) => (
              <button role="radio" aria-checked={acc === a} class={acc === a ? 'on' : ''} onClick={() => trocarRaiz(letra, a)}>
                {r}
              </button>
            ))}
          </div>
          <div class="chips quebra" role="group" aria-label="Qualidade">
            {QUALIDADES.map(([rot, q]) => {
              const alvo = lerCifra('C' + q);
              const on = !!alvo && !!acorde && nomeCifra({ ...acorde, baixo: undefined }).slice(acorde.raizNome.length) === nomeCifra(alvo).slice(1);
              return (
                <button class={`chip ${on ? 'on' : ''}`} onClick={() => qualidade(q)}>
                  {rot}
                </button>
              );
            })}
          </div>
          <div class="chips quebra" role="group" aria-label="Extensões">
            {TENSOES.map((t) => (
              <button class={`chip mini-chip ${acorde?.tensoes.includes(t) ? 'on' : ''}`} disabled={!acorde} onClick={() => alternarTensao(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** BPM (−/+), swing, som e saída MIDI. */
export function ControlesTempo({ ritmo = false }: { ritmo?: boolean }) {
  const bpm = useH((e) => e.bpm);
  const swing = useH((e) => e.swing);
  const som = useH((e) => e.som);
  const r = useH((e) => e.ritmo);
  const mudarBpm = (v: number) => setH({ bpm: Math.max(40, Math.min(240, Math.round(v))) });
  return (
    <section class="painel controles-tempo">
      <div class="bpm-compacto">
        <button class="acao" aria-label="Diminuir BPM" onClick={() => mudarBpm(bpm - 2)}>
          −
        </button>
        <label>
          <input type="number" inputMode="numeric" min={40} max={240} value={bpm} aria-label="BPM" onChange={(e) => mudarBpm(Number((e.target as HTMLInputElement).value) || bpm)} />
          <small>BPM</small>
        </label>
        <button class="acao" aria-label="Aumentar BPM" onClick={() => mudarBpm(bpm + 2)}>
          +
        </button>
      </div>
      <label class="slider">
        <span>
          Swing <b>{swing === 50 ? 'reto' : `${swing}%`}</b>
        </span>
        <input type="range" min={50} max={75} value={swing} onInput={(e) => setH({ swing: Number((e.target as HTMLInputElement).value) })} />
      </label>
      {ritmo && (
        <div class="segmentado" role="radiogroup" aria-label="Ritmo dos acordes">
          {(
            [
              ['longo', 'Sustentado'],
              ['charleston', 'Swing'],
              ['bossa', 'Bossa'],
            ] as const
          ).map(([id, nome]) => (
            <button role="radio" aria-checked={r === id} class={r === id ? 'on' : ''} onClick={() => setH({ ritmo: id })}>
              {nome}
            </button>
          ))}
        </div>
      )}
      <div class="segmentado" role="radiogroup" aria-label="Som">
        {SONS.map(([id, nome]) => (
          <button role="radio" aria-checked={som === id} class={som === id ? 'on' : ''} onClick={() => setH({ som: id })}>
            {nome}
          </button>
        ))}
      </div>
      <SaidaMidi />
    </section>
  );
}

/** Saída para instrumento externo (Web MIDI). */
function SaidaMidi() {
  const saida = useH((e) => e.saidaMidi);
  const interno = useH((e) => e.somInterno);
  const [lista, setLista] = useState<{ id: string; nome: string }[] | null>(null);
  if (!temWebMidi()) return <p class="dica">MIDI externo: este navegador não tem Web MIDI (no iPhone, o Safari não oferece). Use “Baixar .mid”.</p>;
  const conectar = async () => {
    try {
      const l = await saidasMidi();
      setLista(l);
      if (!l.length) set({ aviso: 'Nenhuma saída MIDI encontrada. Conecte o instrumento (USB/Bluetooth) e tente de novo.' });
    } catch {
      set({ erro: 'O navegador não deixou usar o MIDI.' });
    }
  };
  return (
    <div class="saida-midi">
      {!lista ? (
        <button class="acao" onClick={conectar}>
          <Ic.piano />
          Enviar para instrumento MIDI externo
        </button>
      ) : (
        <>
          <select value={saida ?? ''} aria-label="Saída MIDI" onChange={(e) => setH({ saidaMidi: (e.target as HTMLSelectElement).value || null })}>
            <option value="">Sem MIDI externo</option>
            {lista.map((o) => (
              <option value={o.id}>{o.nome}</option>
            ))}
          </select>
          <button class={`toggle ${interno ? 'on' : ''}`} aria-pressed={interno} onClick={() => setH({ somInterno: !interno })}>
            {interno ? <Ic.som /> : <Ic.mudo />}
            {interno ? 'Som do app' : 'Só MIDI'}
          </button>
        </>
      )}
    </div>
  );
}

/** Batida atual do loop (para destacar o compasso tocando). */
export function usePosicao(ativo: boolean): number {
  const [b, setB] = useState(-1);
  useEffect(() => {
    if (!ativo) return setB(-1);
    let id = 0;
    const passo = () => {
      setB(posicaoLoop());
      id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [ativo]);
  return b;
}

/** Baixa o .mid. */
export function baixarMidiHarmonia(bytes: Uint8Array, nome: string) {
  baixarArquivo(new File([bytes as BlobPart], nomeArquivo(nome), { type: 'audio/midi' }));
}

/** Abre no Estúdio como nova ideia (camadas "Acordes" e "Arpejo") e salva na Biblioteca. */
export async function levarParaEstudio(p: ReturnType<typeof projetoDaHarmonia>) {
  if (!podeSair()) return;
  store.setState({ projeto: p, camadaSel: p.camadas[0]?.id ?? null, salvo: false, sujo: true, deteccao: null, tela: 'estudio' });
  await salvar(true);
  if (get().salvo) set({ aviso: 'Virou uma ideia no Estúdio (salva na Biblioteca). Dá para editar no piano roll.' });
}
