// AudioWorklet que captura o microfone. Envia blocos com o número do quadro
// (currentFrame) para alinhar a gravação ao relógio do Tone.Transport.
class SolfejoRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
    this.frame0 = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      if (this.n === 0) this.frame0 = currentFrame;
      if (this.n + ch.length > this.buf.length) this.flush();
      if (this.n === 0) this.frame0 = currentFrame;
      this.buf.set(ch, this.n);
      this.n += ch.length;
      if (this.n >= this.buf.length) this.flush();
    }
    return true;
  }
  flush() {
    if (!this.n) return;
    const data = this.buf.slice(0, this.n);
    this.port.postMessage({ frame: this.frame0, data }, [data.buffer]);
    this.n = 0;
  }
}
registerProcessor('solfejo-recorder', SolfejoRecorder);
