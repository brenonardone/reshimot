import * as Tone from 'tone';
import { gravador, ErroMicrofone } from '../audio/recorder';
import { ataquesParaBatidas, detectarMelodia, paraBatidas } from '../audio/detect';
import { detectarAtaques } from '../audio/onsets';
import { detectarBpm, detectarTom } from '../audio/analise';
import { novoId } from '../audio/dsp';
import { guardarAudio } from '../store/audios';
import { get, set, setProjeto } from '../store/store';
import type { Camada } from '../store/model';
import { perfil } from '../profiles';
import { cliquesEntre, iniciarAudio, iniciarTransporteEm, parar, pararTransporte, piscarTela, tocar, tocarClique } from './player';
import { removerCliques } from '../audio/dsp';
import { juntarTomada } from '../midi/tomadas';
import { criarInstrumento } from './instruments';
import { avaliar, FRASE, type Avaliacao } from '../audio/precisao';
import { medirLatencia, type ResultadoLatencia } from '../audio/latencia';
import { corrigirAfinacao } from '../midi/theory';

/** Correlação a partir da qual o tom detectado é confiável o bastante para ligar "ajustar à escala". */
const TOM_CLARO = 0.75;

interface Sessao {
  tInicio: number;
  fixo: boolean;
  timer?: ReturnType<typeof setTimeout>;
  substituir?: string;
}
let sessao: Sessao | null = null;

export function nomeAutomatico(d = new Date()): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `Ideia ${dd}/${mm} ${hh}:${mi}`;
}

export interface OpcoesGravar {
  /** Regravar esta camada (mantém instrumento e volume). */
  substituir?: string;
}

/** Compensação de latência em uso: a calibrada, ou a estimativa do aparelho. */
export function latenciaEmUso(): number {
  const aj = get().ajustes;
  return aj.latenciaCalibrada || aj.latenciaMs > 0 ? aj.latenciaMs : gravador.latenciaEstimadaMs();
}

/** Inicia a gravação: contagem de 1 compasso → grava (sozinha até o fim do loop, se fixo). */
export async function gravar(o: OpcoesGravar = {}): Promise<void> {
  const e = get();
  if (e.fase !== 'pronto') return;
  set({ erro: null, aviso: null });
  try {
    await iniciarAudio();
    await gravador.abrir();
  } catch (err) {
    set({ erro: err instanceof ErroMicrofone ? err.message : `Erro de áudio: ${String(err)}` });
    return;
  }
  parar();
  const p = e.projeto;
  const aj = e.ajustes;
  const outras = p.camadas.filter((c) => c.id !== o.substituir);
  const fixo = p.travarLoop || outras.length > 0;
  const batida = 60 / p.bpm;
  const nContagem = aj.contagem ? p.compasso : 0;
  const t0 = Tone.now() + 0.15;
  const tInicio = t0 + nContagem * batida;
  for (let i = 0; i < nContagem; i++) {
    const t = t0 + i * batida;
    tocarClique(t, i === 0);
    Tone.getDraw().schedule(() => set({ contagem: nContagem - i }), t);
  }
  Tone.getDraw().schedule(() => {
    if (sessao) set({ fase: 'gravando', contagem: 0 });
  }, tInicio);
  gravador.iniciar();
  // com camadas existentes, elas tocam em loop enquanto você grava
  if (o.substituir) setProjeto({ camadas: p.camadas.map((c) => (c.id === o.substituir ? { ...c, mudo: true } : c)) });
  iniciarTransporteEm(tInicio, aj.metronomo, fixo);
  sessao = { tInicio, fixo, substituir: o.substituir };
  set({ fase: nContagem ? 'contagem' : 'gravando', contagem: nContagem });
  if (fixo) {
    const dur = p.compassos * p.compasso * batida;
    const espera = (tInicio + dur - Tone.now() + latenciaEmUso() / 1000 + 0.15) * 1000;
    sessao.timer = setTimeout(() => finalizar(tInicio + dur), espera);
  }
}

/** Botão parar. Na contagem ou com loop fixo, cancela; gravando livre, finaliza. */
export function pararGravacao() {
  if (!sessao) return;
  if (get().fase === 'contagem' || sessao.fixo) return cancelar();
  finalizar(Tone.now());
}

export function cancelar() {
  if (sessao?.timer) clearTimeout(sessao.timer);
  const sub = sessao?.substituir;
  sessao = null;
  gravador.parar(0, 0);
  pararTransporte();
  if (sub) setProjeto({ camadas: get().projeto.camadas.map((c) => (c.id === sub ? { ...c, mudo: false } : c)) });
  set({ fase: 'pronto', contagem: 0 });
}

async function finalizar(tFim: number) {
  const s = sessao;
  if (!s) return;
  sessao = null;
  if (s.timer) clearTimeout(s.timer);
  const lat = latenciaEmUso() / 1000;
  // espera o áudio da latência chegar antes de recortar
  const falta = tFim + lat + 0.1 - Tone.now();
  if (falta > 0) await new Promise((r) => setTimeout(r, falta * 1000));
  const bruto = gravador.parar(s.tInicio + lat, tFim + lat);
  // o clique do metrônomo que vazou pelo alto-falante sai da gravação
  const audio = removerCliques(bruto, gravador.sampleRate, cliquesEntre(s.tInicio - 0.3, tFim).map((t) => t - s.tInicio));
  pararTransporte();
  set({ fase: 'convertendo', progresso: 0 });
  try {
    await processar(audio, gravador.sampleRate, s);
  } catch (err) {
    console.error(err);
    set({ erro: `Falha ao converter: ${String(err)}` });
  } finally {
    set({ fase: 'pronto', progresso: 0 });
  }
}

/** Converte o áudio em uma camada nova (ou substitui uma) e toca o resultado. */
export async function processar(audio: Float32Array, sr: number, s: { fixo: boolean; substituir?: string }) {
  if (audio.length < sr * 0.3) {
    set({ erro: 'Gravação muito curta. Segure um pouco mais antes de parar.' });
    if (s.substituir) restaurarMudo(s.substituir);
    return;
  }
  const { ajustes: aj, projeto: p } = get();
  const antiga = s.substituir ? p.camadas.find((c) => c.id === s.substituir) : undefined;
  const instrumento = antiga?.instrumento ?? aj.instrumento;
  const ehBateria = !!perfil(instrumento).bateria;
  // detecta as duas coisas: assim dá para trocar entre bateria e instrumentos melódicos depois
  const ataques = detectarAtaques(audio, sr, aj.sonsBateria);
  const tocado = aj.fonte === 'instrumento' && !ehBateria;
  const det = await detectarMelodia(audio, sr, ehBateria ? 'yin' : aj.detector, (x) => set({ progresso: x }), { instrumento: tocado });
  // Cantou sem metrônomo na 1ª camada? Detecta BPM e tom e alinha o tempo 1 ao primeiro ataque.
  const outras = p.camadas.filter((c) => c.id !== s.substituir);
  let bpm = p.bpm;
  let offset = 0;
  let tom: ReturnType<typeof detectarTom> = null;
  const auto = !aj.metronomo && aj.autoDetectar && !outras.length && !p.travarLoop;
  if (auto) {
    const andamento = detectarBpm(ehBateria ? ataques.map((a) => a.t) : det.notas.map((n) => n.inicio));
    if (andamento) {
      bpm = Math.max(40, Math.min(240, andamento.bpm));
      offset = andamento.offset;
    }
  }
  // 1ª camada cantada/tocada: detecta o tom (com a afinação de quem canta já descontada)
  const primeira = !outras.length && !ehBateria;
  if (primeira) {
    const brutas = det.notas.map((n) => ({ pitch: n.pitch, dur: n.fim - n.inicio, start: n.inicio }));
    const corrigidas = corrigirAfinacao(brutas);
    tom = detectarTom(brutas.map((n, i) => ({ pitch: corrigidas[i], dur: n.dur })));
  }
  // tom claro → "ajustar à escala" ligado (corrige as notas que escaparam da escala)
  const ligarEscala = !!tom && tom.confianca >= TOM_CLARO && !p.groove.ajustarEscala;
  const notas = paraBatidas(det.notas, bpm, offset);
  const hits = ataquesParaBatidas(ataques, bpm, offset);
  if (ehBateria ? !hits.length : !notas.length) {
    set({
      erro: ehBateria
        ? 'Não ouvi nenhum ataque. Faça o beatbox mais perto do microfone ("tum", "pá", "tss").'
        : tocado
          ? 'Não ouvi nenhuma nota. Toque mais perto do microfone.'
          : 'Não ouvi nenhuma nota. Cante mais perto do microfone, com sílabas claras ("la la la").',
    });
    if (s.substituir) restaurarMudo(s.substituir);
    return;
  }
  const audioId = novoId('a');
  guardarAudio(audioId, audio, sr);
  const tom_ = juntarTomada(antiga, { id: novoId('t'), notas, hits, audioId, quando: Date.now() });
  const camada: Camada = {
    id: antiga?.id ?? novoId('c'),
    nome: antiga?.nome ?? `${perfil(instrumento).nome} ${p.camadas.length + 1}`,
    instrumento,
    notas,
    hits,
    volume: antiga?.volume ?? 0,
    mudo: false,
    solo: antiga?.solo ?? false,
    travada: false,
    audioId,
    bpmGravacao: bpm,
    voz: false,
    ...(tocado ? { fonte: 'instrumento' as const } : {}),
    tomadas: tom_.tomadas,
    escolha: tom_.escolha,
  };
  const camadas = antiga ? p.camadas.map((c) => (c.id === antiga.id ? camada : c)) : [...p.camadas, camada];
  let compassos = p.compassos;
  if (!s.fixo) {
    compassos = compassosPara(ehBateria ? hits : notas, p.compasso);
  }
  const mudTom = tom ? { key: tom.key, scale: tom.scale } : {};
  setProjeto({
    camadas,
    compassos,
    bpm,
    ...mudTom,
    ...(ligarEscala ? { groove: { ...p.groove, ajustarEscala: true } } : {}),
    nome: p.nome || nomeAutomatico(),
  });
  set({
    camadaSel: camada.id,
    aviso: det.aviso ?? null,
    deteccao:
      (auto && bpm !== p.bpm) || tom
        ? {
            bpm,
            offset,
            tom: tom ? { key: tom.key, scale: tom.scale } : null,
            anterior: { bpm: p.bpm, key: p.key, scale: p.scale, ajustarEscala: p.groove.ajustarEscala },
            soTom: !auto,
            escalaLigada: ligarEscala,
          }
        : null,
  });
  await tocar();
}

function restaurarMudo(id: string) {
  setProjeto({ camadas: get().projeto.camadas.map((c) => (c.id === id ? { ...c, mudo: false } : c)) });
}

/**
 * Calibração: toca 8 cliques pelo alto-falante e mede quando chegam no microfone.
 * (Sem fones! O som precisa sair do aparelho e voltar pelo microfone.)
 */
export async function calibrarLatencia(): Promise<ResultadoLatencia | null> {
  await iniciarAudio();
  await gravador.abrir();
  parar();
  const synth = new Tone.Synth({ oscillator: { type: 'square' }, envelope: { attack: 0.001, decay: 0.03, sustain: 0, release: 0.01 } }).toDestination();
  const N = 8;
  const passo = 0.5;
  const t0 = Tone.now() + 0.4;
  const rel = Array.from({ length: N }, (_, i) => 0.1 + i * passo);
  gravador.iniciar();
  rel.forEach((r) => synth.triggerAttackRelease(2000, 0.02, t0 + r));
  const fim = t0 + rel[N - 1] + 0.6;
  await new Promise((r) => setTimeout(r, (fim - Tone.now() + 0.15) * 1000));
  const audio = gravador.parar(t0, fim);
  synth.dispose();
  return medirLatencia(audio, gravador.sampleRate, rel);
}

function compassosPara(itens: { start: number; dur: number }[], compasso: number): number {
  const fim = Math.max(0, ...itens.map((n) => n.start + n.dur));
  return Math.max(1, Math.min(64, Math.ceil(fim / compasso - 0.02)));
}

/** Ajusta o resultado da detecção: ½× ou 2× no BPM, ou desfazer (volta ao BPM/tom anteriores). */
export function ajustarDeteccao(acao: 'metade' | 'dobro' | 'desfazer') {
  const { deteccao: d, projeto: p } = get();
  if (!d) return;
  // batida_nova = (seg − offset)·bpm/60 → transformação linear a·b + c
  let a: number, c: number, bpm: number;
  if (acao === 'desfazer') {
    a = d.anterior.bpm / p.bpm;
    c = (d.offset * d.anterior.bpm) / 60;
    bpm = d.anterior.bpm;
  } else {
    const f = acao === 'metade' ? 0.5 : 2;
    bpm = Math.round(p.bpm * f);
    if (bpm < 40 || bpm > 240) return set({ aviso: 'Fora da faixa de 40 a 240 BPM.' });
    a = f;
    c = 0;
  }
  const camadas = p.camadas.map((cam) => ({
    ...cam,
    bpmGravacao: bpm,
    notas: cam.notas.map((n) => ({ ...n, start: Math.max(0, n.start * a + c), dur: n.dur * a })),
    hits: cam.hits.map((h) => ({ ...h, start: Math.max(0, h.start * a + c) })),
  }));
  const ehBat = camadas[0] && perfil(camadas[0].instrumento).bateria;
  const compassos = compassosPara(camadas.flatMap((x): { start: number; dur: number }[] => (ehBat ? x.hits : x.notas)), p.compasso);
  if (acao === 'desfazer') {
    setProjeto({ camadas, bpm, compassos, key: d.anterior.key, scale: d.anterior.scale, groove: { ...p.groove, ajustarEscala: !!d.anterior.ajustarEscala } });
    set({ deteccao: null });
  } else {
    setProjeto({ camadas, bpm, compassos });
    set({ deteccao: { ...d, bpm } });
  }
}

/** "Ensinar meus sons": grava alguns segundos de UMA peça e devolve o timbre de cada ataque. */
/** Grava alguns segundos de microfone, sem transporte nem metrônomo (para exemplos). */
async function gravarTrecho(segundos: number): Promise<Float32Array> {
  await iniciarAudio();
  await gravador.abrir();
  parar();
  const t0 = Tone.now() + 0.1;
  gravador.iniciar();
  await new Promise((r) => setTimeout(r, (segundos + 0.25) * 1000));
  return gravador.parar(t0, t0 + segundos);
}

/** Exemplo cantado → notas com as medidas de expressão (para "Ensinar meu jeito"). */
export async function gravarNotasExemplo(segundos = 4) {
  const audio = await gravarTrecho(segundos);
  const { detectarMelodia } = await import('../audio/detect');
  return (await detectarMelodia(audio, gravador.sampleRate, 'yin')).notas;
}

export async function gravarExemplos(segundos = 4): Promise<import('../audio/onsets').Timbre[]> {
  const audio = await gravarTrecho(segundos);
  return detectarAtaques(audio, gravador.sampleRate)
    .sort((a, b) => b.rms - a.rms)
    .slice(0, 8)
    .map(({ centroide, grave, decaimento }) => ({ centroide, grave, decaimento }));
}

export type FaseTeste = 'contagem' | 'ouvir' | 'prepare' | 'cantar' | 'analisando';

export interface ResultadoTeste {
  ia: Avaliacao | null;
  rapido: Avaliacao;
  melhor: 'ia' | 'yin';
  /** Atraso do aparelho medido pelo próprio microfone ouvindo o piano (null = não ouviu: fone?). */
  aparelhoMs: number | null;
  /** Atraso que fica valendo para as gravações. */
  latenciaMs: number;
  /** Quanto você cantou depois (+) ou antes (−) do tempo, já descontado o aparelho. */
  vozMs: number;
  /** Diagnóstico da IA neste aparelho. */
  iaInfo: { notas: number; backend: string; autoteste: boolean | null; erro?: string };
  audio: Float32Array;
  sampleRate: number;
}

/**
 * Teste de precisão (≈ 25 s): contagem → o app toca a frase → contagem → você repete com o clique.
 * A gravação cobre o teste inteiro: o piano captado pelo microfone mede o atraso real do aparelho
 * (sem depender de quando a pessoa reage); o canto mede afinação e acertos.
 */
export async function testePrecisao(base: number, fase: (f: FaseTeste, n?: number) => void): Promise<ResultadoTeste> {
  await iniciarAudio();
  await gravador.abrir();
  parar();
  const BPM = 90;
  const bat = 60 / BPM;
  const piano = criarInstrumento(perfil('piano'));
  piano.saida.toDestination();
  const t0 = Tone.now() + 0.4;
  const em = (b: number) => t0 + b * bat;
  const ui = (t: number, f: FaseTeste, n?: number) => Tone.getDraw().schedule(() => fase(f, n), t);
  for (let i = 0; i < 4; i++) {
    tocarClique(em(i), i === 0, false);
    ui(em(i), 'contagem', 4 - i);
  }
  FRASE.forEach((g, i) => {
    piano.tocar({ id: '', pitch: base + g, start: 0, dur: 0.9, velocity: 110 }, em(4 + i), bat * 0.9);
    ui(em(4 + i), 'ouvir', i + 1);
  });
  for (let i = 0; i < 12; i++) {
    // clique também enquanto canta, como numa gravação de verdade (fraco para não virar nota)
    tocarClique(em(12 + i), i % 4 === 0, false);
    if (i >= 4) Tone.getDraw().schedule(() => piscarTela(i % 4 === 0), em(12 + i));
    ui(em(12 + i), i < 4 ? 'prepare' : 'cantar', i < 4 ? 4 - i : i - 3);
  }
  gravador.iniciar();
  const tIni = t0 - 0.2;
  const fim = em(24) + 0.7;
  await new Promise((r) => setTimeout(r, (fim - Tone.now() + 0.2) * 1000));
  fase('analisando');
  const tudo = removerCliques(gravador.parar(tIni, fim), gravador.sampleRate, cliquesEntre(tIni, fim).map((t) => t - tIni + latenciaEmUso() / 1000));
  piano.dispose();
  const sr = gravador.sampleRate;
  const trecho = (a: number, b: number) => tudo.subarray(Math.max(0, Math.round((a - tIni) * sr)), Math.round((b - tIni) * sr));

  // 1) atraso do aparelho: o piano saindo pelo alto-falante e voltando pelo microfone
  const tOuvir = em(4) - 0.3;
  const ouvido = avaliar(
    FRASE.map((g, i) => ({ pitch: base + g, inicio: 0.3 + i * bat })),
    (await detectarMelodia(trecho(tOuvir, em(12)), sr, 'yin')).notas,
    bat,
  );
  const aparelhoMs = ouvido.acertos >= 5 ? Math.max(0, ouvido.atrasoMs) : null;

  // 2) o canto
  const tCantar = em(16);
  const canto = trecho(tCantar - 0.3, fim);
  const esperadas = FRASE.map((g, i) => ({ pitch: base + g, inicio: 0.3 + i * bat }));
  const rapido = avaliar(esperadas, (await detectarMelodia(canto, sr, 'yin')).notas, bat);
  let ia: Avaliacao | null = null;
  const iaInfo: ResultadoTeste['iaInfo'] = { notas: 0, backend: '?', autoteste: null };
  try {
    const bp = await import('../audio/basicpitch');
    iaInfo.autoteste = await bp.verificarIA();
    iaInfo.backend = bp.backendIA();
    const d = await detectarMelodia(canto, sr, 'ia');
    if (d.usado === 'ia') {
      iaInfo.notas = d.notas.length;
      ia = avaliar(esperadas, d.notas, bat);
    }
  } catch (e) {
    iaInfo.erro = e instanceof Error ? e.message : String(e);
  }
  const melhor = ia && ia.acertos > rapido.acertos ? 'ia' : 'yin';
  const a = melhor === 'ia' && ia ? ia : rapido;
  const latenciaMs = aparelhoMs ?? gravador.latenciaEstimadaMs();
  return { ia, rapido, melhor, aparelhoMs, latenciaMs, vozMs: a.acertos ? a.atrasoMs - latenciaMs : 0, iaInfo, audio: tudo, sampleRate: sr };
}
