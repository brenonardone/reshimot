import { useRef, useState } from 'preact/hooks';
import { setProjeto, useEstado } from '../store/store';

export const BPM_MIN = 40;
export const BPM_MAX = 240;
export const limitarBpm = (b: number) => Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(b)));

/** Calcula o BPM a partir dos últimos toques (média dos intervalos, descarta pausas longas). */
export function bpmDeToques(toques: number[]): number | null {
  const ts = toques.slice(-8);
  const iv: number[] = [];
  for (let i = 1; i < ts.length; i++) iv.push(ts[i] - ts[i - 1]);
  const validos = iv.filter((d) => d > 60000 / BPM_MAX / 1.05 && d < 60000 / BPM_MIN * 1.05);
  if (validos.length < 2) return null;
  const media = validos.reduce((a, b) => a + b, 0) / validos.length;
  return limitarBpm(60000 / media);
}

export function ControleBpm() {
  const bpm = useEstado((e) => e.projeto.bpm);
  const toques = useRef<number[]>([]);
  const [piscar, setPiscar] = useState(false);
  const repetidor = useRef<ReturnType<typeof setInterval> | null>(null);

  const segurar = (d: number) => {
    let atual = bpm;
    const passo = () => {
      atual = limitarBpm(atual + d);
      setProjeto({ bpm: atual });
    };
    passo();
    repetidor.current = setInterval(passo, 110);
  };
  const soltar = () => {
    if (repetidor.current) clearInterval(repetidor.current);
    repetidor.current = null;
  };
  const tap = () => {
    const agora = performance.now();
    const t = toques.current;
    if (t.length && agora - t[t.length - 1] > 2000) t.length = 0;
    t.push(agora);
    const b = bpmDeToques(t);
    if (b) setProjeto({ bpm: b });
    setPiscar(true);
    setTimeout(() => setPiscar(false), 90);
  };

  return (
    <div class="bpm">
      <button class="bpm-btn" aria-label="Diminuir BPM" onPointerDown={() => segurar(-1)} onPointerUp={soltar} onPointerLeave={soltar} onPointerCancel={soltar}>
        −
      </button>
      <label class="bpm-valor">
        <input
          type="number"
          inputMode="numeric"
          min={BPM_MIN}
          max={BPM_MAX}
          value={bpm}
          onChange={(e) => setProjeto({ bpm: limitarBpm(Number((e.target as HTMLInputElement).value) || bpm) })}
          aria-label="BPM"
        />
        <span>BPM</span>
      </label>
      <button class="bpm-btn" aria-label="Aumentar BPM" onPointerDown={() => segurar(1)} onPointerUp={soltar} onPointerLeave={soltar} onPointerCancel={soltar}>
        +
      </button>
      <button class={`tap ${piscar ? 'piscar' : ''}`} onPointerDown={tap} aria-label="Tap tempo: toque no ritmo">
        TAP
      </button>
    </div>
  );
}
