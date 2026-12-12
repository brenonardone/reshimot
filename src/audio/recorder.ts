import * as Tone from 'tone';
import workletUrl from './recorder-worklet.js?url';

/** Bloco de áudio capturado; `frame` é o quadro do AudioContext do 1º sample. */
interface Bloco {
  frame: number;
  data: Float32Array;
}

export class ErroMicrofone extends Error {}

/** Traduz erros do getUserMedia em mensagens claras. */
export function mensagemErroMic(e: unknown): string {
  const nome = (e as { name?: string })?.name ?? '';
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
    return 'O microfone só funciona em conexão segura (HTTPS) ou em localhost. Abra o app pelo endereço https://.';
  if (nome === 'NotAllowedError' || nome === 'SecurityError')
    return 'Permissão do microfone negada. Toque no ícone de cadeado/“aA” da barra de endereço, permita o microfone e tente de novo.';
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Nenhum microfone encontrado neste aparelho.';
  if (nome === 'NotReadableError' || nome === 'AbortError')
    return 'O microfone está sendo usado por outro app (ligação, gravador…). Feche-o e tente de novo.';
  return `Não foi possível abrir o microfone (${nome || String(e)}).`;
}

/**
 * Gravador ligado ao MESMO AudioContext do Tone.js: cada bloco vem com o número
 * do quadro, então dá para recortar exatamente o trecho que corresponde ao loop.
 * Usa AudioWorklet; se não houver, cai para ScriptProcessorNode.
 */
export class Gravador {
  private stream?: MediaStream;
  private fonte?: MediaStreamAudioSourceNode;
  private no?: AudioNode;
  private blocos: Bloco[] = [];
  private capturando = false;
  /** Nível atual (RMS 0–1), para o medidor de volume. */
  nivel = 0;
  onNivel?: (n: number) => void;
  get aberto() {
    return !!this.stream;
  }
  get sampleRate() {
    return Tone.getContext().sampleRate;
  }

  async abrir(): Promise<void> {
    if (this.stream) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new ErroMicrofone(mensagemErroMic(null));
    // iOS 17+: mantém a saída no alto-falante/fone enquanto grava
    const sess = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (sess) sess.type = 'play-and-record';
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    } catch (e) {
      throw new ErroMicrofone(mensagemErroMic(e));
    }
    const ctx = Tone.getContext();
    const raw = ctx.rawContext as unknown as AudioContext;
    this.fonte = raw.createMediaStreamSource(this.stream);
    const receber = (b: Bloco) => {
      let s = 0;
      for (let i = 0; i < b.data.length; i++) s += b.data[i] * b.data[i];
      this.nivel = Math.sqrt(s / b.data.length);
      this.onNivel?.(this.nivel);
      if (this.capturando) this.blocos.push(b);
    };
    const mudo = raw.createGain();
    mudo.gain.value = 0;
    mudo.connect(raw.destination);
    try {
      await ctx.addAudioWorkletModule(workletUrl);
      const node = ctx.createAudioWorkletNode('solfejo-recorder', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      node.port.onmessage = (ev: MessageEvent<Bloco>) => receber(ev.data);
      this.fonte.connect(node as unknown as AudioNode);
      (node as unknown as AudioNode).connect(mudo);
      this.no = node as unknown as AudioNode;
    } catch {
      // Fallback: ScriptProcessorNode (obsoleto, mas presente em navegadores antigos)
      const sp = raw.createScriptProcessor(2048, 1, 1);
      sp.onaudioprocess = (ev) => {
        const data = new Float32Array(ev.inputBuffer.getChannelData(0));
        receber({ frame: Math.round(ev.playbackTime * raw.sampleRate), data });
      };
      this.fonte.connect(sp);
      sp.connect(mudo);
      this.no = sp;
    }
  }

  /**
   * Atraso estimado entre o som programado e a voz chegando ao microfone (ms):
   * saída (alto-falante) + processamento + entrada (microfone), como o aparelho informa.
   */
  latenciaEstimadaMs(): number {
    const raw = Tone.getContext().rawContext as unknown as AudioContext & { outputLatency?: number };
    const saida = raw.outputLatency || 0;
    const base = raw.baseLatency || 0;
    const track = this.stream?.getAudioTracks()[0];
    const entrada = (track?.getSettings() as { latency?: number } | undefined)?.latency ?? 0;
    // sem informação do aparelho, um valor típico de celular
    const total = saida + base + entrada || 0.12;
    return Math.round(Math.max(20, Math.min(350, total * 1000)));
  }

  iniciar() {
    this.blocos = [];
    this.capturando = true;
  }

  /** Para de capturar e devolve o áudio entre os tempos t0 e t1 (segundos do AudioContext). */
  parar(t0: number, t1: number): Float32Array {
    this.capturando = false;
    return this.recortar(t0, t1);
  }

  recortar(t0: number, t1: number): Float32Array {
    const sr = this.sampleRate;
    const f0 = Math.round(t0 * sr);
    const f1 = Math.round(t1 * sr);
    const out = new Float32Array(Math.max(0, f1 - f0));
    for (const b of this.blocos) {
      const a = Math.max(f0, b.frame);
      const z = Math.min(f1, b.frame + b.data.length);
      if (z <= a) continue;
      out.set(b.data.subarray(a - b.frame, z - b.frame), a - f0);
    }
    return out;
  }

  fechar() {
    this.capturando = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.fonte?.disconnect();
    this.no?.disconnect();
    this.stream = undefined;
    this.blocos = [];
  }
}

export const gravador = new Gravador();
