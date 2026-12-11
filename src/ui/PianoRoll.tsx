import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { notasDaCamada } from '../midi/projeto';
import { GRADES, nomeNota } from '../midi/theory';
import { perfil } from '../profiles';
import { posicaoBatidas } from '../engine/player';
import { batidasLoop, type Camada } from '../store/model';
import { get, set, setCamada, setProjeto, useEstado } from '../store/store';
import type { DrumKind, MidiNote } from '../midi/types';

const ALTURA = 260;
const REGUA = 22; // régua dos compassos (toque para travar trecho)
const ESQ = 30; // coluna com nomes das notas

interface Layout {
  w: number;
  lo: number;
  linhas: number;
  total: number;
}

const geo = (L: Layout) => {
  const h = (ALTURA - REGUA) / L.linhas;
  return {
    h,
    xb: (b: number) => ESQ + (b / L.total) * (L.w - ESQ),
    bx: (x: number) => ((x - ESQ) / (L.w - ESQ)) * L.total,
    yp: (p: number) => ALTURA - (p - L.lo + 1) * h,
    py: (y: number) => Math.floor((ALTURA - y) / h) + L.lo,
  };
};

// ── Edição: altera as notas detectadas (RawNote) a partir do que se vê na tela ──
const desfazer: { camadaId: string; antes: Camada }[] = [];

function editar(c: Camada, mud: Partial<Camada>) {
  desfazer.push({ camadaId: c.id, antes: c });
  if (desfazer.length > 50) desfazer.shift();
  setCamada(c.id, mud);
  set({ podeDesfazer: true });
}

export function desfazerEdicao() {
  const u = desfazer.pop();
  if (u) setCamada(u.camadaId, u.antes);
  set({ podeDesfazer: desfazer.length > 0 });
}

function apagarNota(c: Camada, id: string) {
  if (perfil(c.instrumento).bateria) editar(c, { hits: c.hits.filter((h) => h.id !== id) });
  else editar(c, { notas: c.notas.filter((n) => n.id !== id) });
}

function moverNota(c: Camada, n: MidiNote, start: number, pitch: number, dur: number) {
  const prof = perfil(c.instrumento);
  if (prof.bateria) {
    const mapa = prof.mapaBateria ?? { kick: 36, snare: 38, hat: 42 };
    const kind = (Object.keys(mapa) as DrumKind[]).find((k) => mapa[k] === pitch);
    editar(c, { hits: c.hits.map((h) => (h.id === n.id ? { ...h, start, kind: kind ?? h.kind } : h)) });
    return;
  }
  editar(c, {
    notas: c.notas.map((r) =>
      r.id === n.id ? { ...r, start, dur: dur / prof.gate, pitch: pitch - prof.oitava * 12, manual: r.manual || pitch !== n.pitch } : r,
    ),
  });
}

/** Grade usada para arrastar: a da quantização, ou 1/16 se estiver livre. */
function passo(): number {
  return GRADES[get().projeto.groove.grade].batidas || 0.25;
}
const snap = (b: number) => Math.round(b / passo()) * passo();

type Arrasto = { tipo: 'mover' | 'duracao'; nota: MidiNote; x0: number; y0: number; t0: number; moveu: boolean; prev: MidiNote };

export function PianoRoll() {
  const projeto = useEstado((e) => e.projeto);
  const sel = useEstado((e) => e.camadaSel);
  const podeDesfazer = useEstado((e) => e.podeDesfazer);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = useRef<Layout>({ w: 300, lo: 55, linhas: 18, total: 16 });
  const arrasto = useRef<Arrasto | null>(null);
  const [, forcar] = useState(0);

  // camada editável: a selecionada, ou a única
  const editavel = projeto.camadas.find((c) => c.id === sel) ?? (projeto.camadas.length === 1 ? projeto.camadas[0] : undefined);

  const camadas = useMemo(
    () =>
      projeto.camadas
        .filter((c) => !c.mudo || c.id === editavel?.id)
        .map((c) => ({ c, notas: notasDaCamada(c, projeto, { semGroove: true }), cor: perfil(c.instrumento).cor })),
    [projeto, editavel?.id],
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
      const todas = camadas.flatMap((x) => x.notas);
      // a faixa de alturas só muda quando não estou arrastando (evita "pular")
      if (!arrasto.current) {
        const lo = todas.length ? Math.min(...todas.map((n) => n.pitch)) - 2 : 55;
        const hi = todas.length ? Math.max(...todas.map((n) => n.pitch)) + 2 : 72;
        layout.current = { w, lo, linhas: Math.max(12, hi - lo + 1), total };
      }
      layout.current.w = w;
      const L = layout.current;
      const { h, xb, yp } = geo(L);
      for (let p = L.lo; p < L.lo + L.linhas; p++) {
        const preta = [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
        g.fillStyle = preta ? '#14171d' : '#1a1e26';
        g.fillRect(ESQ, yp(p), w - ESQ, h);
        if (h >= 9 || p % 12 === 0) {
          g.fillStyle = '#6b7385';
          g.font = '9px system-ui';
          g.fillText(nomeNota(p), 2, yp(p) + h - 2);
        }
      }
      // régua de compassos + trecho travado
      g.fillStyle = '#11141a';
      g.fillRect(ESQ, 0, w - ESQ, REGUA);
      for (let m = 0; m < projeto.compassos; m++) {
        const a = xb(m * projeto.compasso);
        const naTrava = projeto.trecho && m >= projeto.trecho[0] && m <= projeto.trecho[1];
        if (naTrava) {
          g.fillStyle = 'rgba(255,209,102,0.85)';
          g.fillRect(a + 1, 2, xb((m + 1) * projeto.compasso) - a - 2, REGUA - 4);
        }
        g.fillStyle = naTrava ? '#000' : '#9aa3b5';
        g.font = 'bold 11px system-ui';
        g.fillText(String(m + 1), a + 5, 15);
      }
      if (projeto.trecho) {
        g.fillStyle = 'rgba(255,209,102,0.07)';
        const a = xb(projeto.trecho[0] * projeto.compasso);
        g.fillRect(a, REGUA, xb((projeto.trecho[1] + 1) * projeto.compasso) - a, ALTURA - REGUA);
      }
      for (let b = 0; b <= total; b++) {
        g.strokeStyle = b % projeto.compasso === 0 ? '#3a4150' : '#252a34';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(Math.round(xb(b)) + 0.5, REGUA);
        g.lineTo(Math.round(xb(b)) + 0.5, ALTURA);
        g.stroke();
      }
      // notas (a camada editável por cima)
      const ordem = [...camadas].sort((a, b) => Number(a.c.id === editavel?.id) - Number(b.c.id === editavel?.id));
      for (const { c, notas, cor } of ordem) {
        const ativa = !editavel || c.id === editavel.id;
        for (const n0 of notas) {
          const ar = arrasto.current;
          const n = ar && ativa && ar.nota.id === n0.id ? ar.nota : n0;
          g.globalAlpha = ativa ? 0.35 + (n.velocity / 127) * 0.65 : 0.2;
          g.fillStyle = cor;
          const x = xb(n.start);
          const ww = Math.max(4, xb(n.start + n.dur) - x - 1);
          g.beginPath();
          g.roundRect(x, yp(n.pitch) + 1, ww, Math.max(3, h - 2), 3);
          g.fill();
          if (ativa && editavel && !c.travada && ww > 14) {
            g.fillStyle = 'rgba(0,0,0,0.35)';
            g.fillRect(x + ww - 4, yp(n.pitch) + 3, 2, Math.max(1, h - 6));
          }
        }
      }
      g.globalAlpha = 1;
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
  }, [camadas, projeto, editavel?.id]);

  const ponto = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const notaEm = (x: number, y: number): { nota: MidiNote; borda: boolean } | null => {
    const vis = camadas.find((k) => k.c.id === editavel?.id);
    if (!vis) return null;
    const { xb, yp, h } = geo(layout.current);
    for (const n of [...vis.notas].reverse()) {
      const x0 = xb(n.start);
      const x1 = Math.max(x0 + 4, xb(n.start + n.dur));
      const y0 = yp(n.pitch);
      // área de toque generosa (dedo): ±6 px
      if (x >= x0 - 6 && x <= x1 + 6 && y >= y0 - 6 && y <= y0 + h + 6) return { nota: n, borda: x > x1 - Math.max(12, (x1 - x0) * 0.25) };
    }
    return null;
  };

  const tocarRegua = (x: number) => {
    const m = Math.floor(geo(layout.current).bx(x) / projeto.compasso);
    if (m < 0 || m >= projeto.compassos) return;
    const t = projeto.trecho;
    if (!t) setProjeto({ trecho: [m, m] });
    else if (t[0] === m && t[1] === m) setProjeto({ trecho: null });
    else if (m < t[0] || m > t[1]) setProjeto({ trecho: [Math.min(t[0], m), Math.max(t[1], m)] });
    else setProjeto({ trecho: [m, m] });
  };

  const down = (e: PointerEvent) => {
    const { x, y } = ponto(e);
    if (y < REGUA) return tocarRegua(x);
    if (!editavel) return set({ aviso: 'Toque numa camada da lista para editar as notas dela.' });
    const alvo = notaEm(x, y);
    if (!alvo) return;
    if (editavel.travada) return set({ aviso: '🔒 Camada travada: destrave para editar.' });
    (e.target as Element).setPointerCapture(e.pointerId);
    arrasto.current = { tipo: alvo.borda ? 'duracao' : 'mover', nota: { ...alvo.nota }, prev: alvo.nota, x0: x, y0: y, t0: performance.now(), moveu: false };
  };

  const move = (e: PointerEvent) => {
    const a = arrasto.current;
    if (!a) return;
    const { x, y } = ponto(e);
    if (!a.moveu && Math.hypot(x - a.x0, y - a.y0) < 7) return;
    a.moveu = true;
    const { bx, h } = geo(layout.current);
    const db = bx(x) - bx(a.x0);
    const total = layout.current.total;
    if (a.tipo === 'mover') {
      const start = Math.max(0, Math.min(total - passo(), snap(a.prev.start + db)));
      const pitch = a.prev.pitch + Math.round((a.y0 - y) / h);
      a.nota = { ...a.prev, start, pitch };
    } else {
      const fim = Math.max(a.prev.start + passo(), Math.min(total, snap(a.prev.start + a.prev.dur + db)));
      a.nota = { ...a.prev, dur: fim - a.prev.start };
    }
    forcar((k) => k + 1);
  };

  const up = () => {
    const a = arrasto.current;
    arrasto.current = null;
    if (!a || !editavel) return;
    if (!a.moveu) {
      // toque rápido na nota = apagar
      if (performance.now() - a.t0 < 400) apagarNota(editavel, a.prev.id);
      return;
    }
    moverNota(editavel, a.prev, a.nota.start, a.nota.pitch, a.nota.dur);
  };

  return (
    <div class="pianoroll-wrap">
      <div class="pianoroll">
        <canvas
          ref={canvas}
          style={{ width: '100%', height: `${ALTURA}px` }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => (arrasto.current = null)}
        />
      </div>
      <div class="pr-barra">
        <span class="dica">
          {projeto.trecho
            ? `🔁 Repetindo compasso${projeto.trecho[0] === projeto.trecho[1] ? ` ${projeto.trecho[0] + 1}` : `s ${projeto.trecho[0] + 1}–${projeto.trecho[1] + 1}`}`
            : 'Toque nos números para travar um trecho · toque na nota apaga · arraste move · borda = duração'}
        </span>
        {projeto.trecho && (
          <button class="mini" aria-label="Soltar trecho" onClick={() => setProjeto({ trecho: null })}>
            ✕
          </button>
        )}
        <button class="mini" aria-label="Desfazer" disabled={!podeDesfazer} onClick={desfazerEdicao}>
          ↶
        </button>
      </div>
    </div>
  );
}
