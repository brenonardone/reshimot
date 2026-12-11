import { useEffect, useMemo, useRef } from 'preact/hooks';
import { notasDaCamada } from '../midi/projeto';
import { nomeNota } from '../midi/theory';
import { perfil } from '../profiles';
import { posicaoBatidas } from '../engine/player';
import { batidasLoop } from '../store/model';
import { useEstado } from '../store/store';
import type { MidiNote } from '../midi/types';

const ALTURA = 240;
const ESQ = 30; // coluna com nomes das notas

export function PianoRoll() {
  const projeto = useEstado((e) => e.projeto);
  const sel = useEstado((e) => e.camadaSel);
  const canvas = useRef<HTMLCanvasElement>(null);

  const camadas = useMemo(
    () =>
      projeto.camadas
        .filter((c) => !c.mudo || c.id === sel)
        .map((c) => ({ c, notas: notasDaCamada(c, projeto), cor: perfil(c.instrumento).cor })),
    [projeto, sel],
  );

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    let raf = 0;
    const desenhar = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth;
      if (cv.width !== Math.round(w * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(ALTURA * dpr);
      }
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, ALTURA);
      const total = batidasLoop(projeto);
      const todas: MidiNote[] = camadas.flatMap((x) => x.notas);
      const lo = todas.length ? Math.min(...todas.map((n) => n.pitch)) - 2 : 55;
      const hi = todas.length ? Math.max(...todas.map((n) => n.pitch)) + 2 : 72;
      const linhas = Math.max(12, hi - lo + 1);
      const h = ALTURA / linhas;
      const xb = (b: number) => ESQ + (b / total) * (w - ESQ);
      const yp = (p: number) => ALTURA - (p - lo + 1) * h;
      // fundo: teclas pretas mais escuras
      for (let p = lo; p < lo + linhas; p++) {
        const preta = [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
        g.fillStyle = preta ? '#14171d' : '#1a1e26';
        g.fillRect(ESQ, yp(p), w - ESQ, h);
        if (p % 12 === 0 || linhas <= 24) {
          g.fillStyle = '#6b7385';
          g.font = '9px system-ui';
          if (h >= 8 || p % 12 === 0) g.fillText(nomeNota(p), 2, yp(p) + h - 2);
        }
      }
      // trecho travado
      if (projeto.trecho) {
        g.fillStyle = 'rgba(255,209,102,0.08)';
        const a = xb(projeto.trecho[0] * projeto.compasso);
        g.fillRect(a, 0, xb((projeto.trecho[1] + 1) * projeto.compasso) - a, ALTURA);
      }
      // grade
      for (let b = 0; b <= total; b++) {
        g.strokeStyle = b % projeto.compasso === 0 ? '#3a4150' : '#252a34';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(Math.round(xb(b)) + 0.5, 0);
        g.lineTo(Math.round(xb(b)) + 0.5, ALTURA);
        g.stroke();
      }
      // notas
      for (const { c, notas, cor } of camadas) {
        const ativa = !sel || c.id === sel;
        for (const n of notas) {
          g.globalAlpha = ativa ? 0.35 + (n.velocity / 127) * 0.65 : 0.22;
          g.fillStyle = cor;
          const x = xb(n.start);
          const ww = Math.max(3, xb(n.start + n.dur) - x - 1);
          g.beginPath();
          g.roundRect(x, yp(n.pitch) + 1, ww, Math.max(3, h - 2), 3);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      // cursor de reprodução
      const pos = posicaoBatidas();
      if (pos >= 0) {
        g.strokeStyle = '#ff5c5c';
        g.lineWidth = 2;
        const x = xb(pos % total);
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, ALTURA);
        g.stroke();
      }
      raf = requestAnimationFrame(desenhar);
    };
    desenhar();
    return () => cancelAnimationFrame(raf);
  }, [camadas, projeto, sel]);

  return (
    <div class="pianoroll">
      <canvas ref={canvas} style={{ width: '100%', height: `${ALTURA}px` }} />
    </div>
  );
}
