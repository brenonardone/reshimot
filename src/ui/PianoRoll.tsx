import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { notasDaCamada } from '../midi/projeto';
import { GRADES, nomeNota } from '../midi/theory';
import { MAPA_GM, NOMES_PECAS } from '../midi/render';
import { perfil } from '../profiles';
import { posicaoBatidas } from '../engine/player';
import { mediana, novoId } from '../audio/dsp';
import { batidasLoop, type Camada } from '../store/model';
import { get, set, setCamada, setProjeto, useEstado } from '../store/store';
import { PECAS, type DrumKind, type MidiNote } from '../midi/types';

const ALTURA = 260;
const REGUA = 22; // régua dos compassos (toque para travar trecho)
const ESQ = 54; // coluna com nomes das notas / peças

export type Ferramenta = 'ver' | 'mover' | 'apagar' | 'desenhar';
const FERRAMENTAS: [Ferramenta, string, string][] = [
  ['ver', '👁', 'Ver'],
  ['mover', '✥', 'Mover'],
  ['apagar', '⌫', 'Apagar'],
  ['desenhar', '✏', 'Desenhar'],
];
const DICAS: Record<Ferramenta, string> = {
  ver: 'Só ouvir: toque nos números para repetir um trecho.',
  mover: 'Arraste a nota para mover · puxe a borda direita para mudar a duração.',
  apagar: 'Toque nas notas para apagar.',
  desenhar: 'Toque num espaço vazio para criar nota · arraste para alongar.',
};

/** Linhas do piano roll, de baixo para cima (alturas MIDI) e seus rótulos. */
interface Layout {
  w: number;
  linhas: number[];
  rotulo: (p: number) => string;
  total: number;
  bateria: boolean;
}

const geo = (L: Layout) => {
  const h = (ALTURA - REGUA) / L.linhas.length;
  const idx = (p: number) => {
    const i = L.linhas.indexOf(p);
    if (i >= 0) return i;
    return p < L.linhas[0] ? 0 : L.linhas.length - 1;
  };
  return {
    h,
    xb: (b: number) => ESQ + (b / L.total) * (L.w - ESQ),
    bx: (x: number) => ((x - ESQ) / (L.w - ESQ)) * L.total,
    yp: (p: number) => ALTURA - (idx(p) + 1) * h,
    py: (y: number) => L.linhas[Math.max(0, Math.min(L.linhas.length - 1, Math.floor((ALTURA - y) / h)))],
  };
};

// ── Edição: altera as notas detectadas (RawNote / DrumHit) a partir do que se vê na tela ──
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

const mapaDe = (c: Camada) => ({ ...MAPA_GM, ...perfil(c.instrumento).mapaBateria });
const pecaDe = (c: Camada, pitch: number) => (Object.keys(mapaDe(c)) as DrumKind[]).find((k) => mapaDe(c)[k] === pitch);

function apagarNota(c: Camada, id: string) {
  if (perfil(c.instrumento).bateria) editar(c, { hits: c.hits.filter((h) => h.id !== id) });
  else editar(c, { notas: c.notas.filter((n) => n.id !== id) });
}

function moverNota(c: Camada, n: MidiNote, start: number, pitch: number, dur: number) {
  const prof = perfil(c.instrumento);
  if (prof.bateria) {
    const kind = pecaDe(c, pitch);
    editar(c, { hits: c.hits.map((h) => (h.id === n.id ? { ...h, start, kind: kind ?? h.kind } : h)) });
    return;
  }
  editar(c, {
    notas: c.notas.map((r) =>
      r.id === n.id ? { ...r, start, dur: dur / prof.gate, pitch: pitch - prof.oitava * 12, manual: r.manual || pitch !== n.pitch } : r,
    ),
  });
}

function criarNota(c: Camada, start: number, pitch: number, dur: number): string {
  const prof = perfil(c.instrumento);
  const id = novoId(prof.bateria ? 'h' : 'n');
  if (prof.bateria) {
    const kind = pecaDe(c, pitch) ?? 'snare';
    const rms = mediana(c.hits.map((h) => h.rms)) || 0.1;
    editar(c, { hits: [...c.hits, { id, kind, start, dur: 0.25, rms }] });
  } else {
    const rms = mediana(c.notas.map((n) => n.rms)) || 0.1;
    editar(c, { notas: [...c.notas, { id, pitch: pitch - prof.oitava * 12, start, dur: dur / prof.gate, rms, manual: true }] });
  }
  return id;
}

/** Grade usada para editar: a da quantização, ou 1/16 se estiver livre. */
function passo(): number {
  return GRADES[get().projeto.groove.grade].batidas || 0.25;
}
const snap = (b: number) => Math.round(b / passo()) * passo();
const snapBaixo = (b: number) => Math.floor(b / passo() + 1e-9) * passo();

type Arrasto = { tipo: 'mover' | 'duracao' | 'desenhar'; nota: MidiNote; x0: number; y0: number; moveu: boolean; prev: MidiNote };

let ferramentaAtual: Ferramenta = 'ver';

export function PianoRoll() {
  const projeto = useEstado((e) => e.projeto);
  const sel = useEstado((e) => e.camadaSel);
  const podeDesfazer = useEstado((e) => e.podeDesfazer);
  const [ferramenta, setFerramentaLocal] = useState<Ferramenta>(ferramentaAtual);
  const setFerramenta = (f: Ferramenta) => setFerramentaLocal((ferramentaAtual = f));
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = useRef<Layout>({ w: 300, linhas: [60], rotulo: nomeNota, total: 16, bateria: false });
  const arrasto = useRef<Arrasto | null>(null);
  const [, forcar] = useState(0);

  // camada editável: a selecionada, ou a única
  const editavel = projeto.camadas.find((c) => c.id === sel) ?? (projeto.camadas.length === 1 ? projeto.camadas[0] : undefined);
  const ehBat = (c: Camada) => !!perfil(c.instrumento).bateria;
  // modo bateria: linhas com o nome das peças; senão, teclado
  const modoBateria = editavel ? ehBat(editavel) : projeto.camadas.length > 0 && projeto.camadas.every(ehBat);

  const camadas = useMemo(
    () =>
      projeto.camadas
        .filter((c) => (!c.mudo || c.id === editavel?.id) && ehBat(c) === modoBateria)
        .map((c) => ({ c, notas: notasDaCamada(c, projeto, { semGroove: true }), cor: perfil(c.instrumento).cor })),
    [projeto, editavel?.id, modoBateria],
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
      // as linhas só mudam quando não estou arrastando (evita "pular")
      if (!arrasto.current) {
        if (modoBateria) {
          const m = editavel ? mapaDe(editavel) : MAPA_GM;
          const linhas = PECAS.map((k) => m[k]).sort((a, b) => a - b);
          const nomes = new Map(PECAS.map((k) => [m[k], NOMES_PECAS[k]]));
          layout.current = { w, linhas, rotulo: (p) => nomes.get(p) ?? String(p), total, bateria: true };
        } else {
          const todas = camadas.flatMap((x) => x.notas);
          const lo = todas.length ? Math.min(...todas.map((n) => n.pitch)) - 2 : 55;
          const hi = Math.max(todas.length ? Math.max(...todas.map((n) => n.pitch)) + 2 : 72, lo + 11);
          layout.current = { w, linhas: Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), rotulo: nomeNota, total, bateria: false };
        }
      }
      layout.current.w = w;
      const L = layout.current;
      const { h, xb, yp } = geo(L);
      for (const p of L.linhas) {
        const preta = !L.bateria && [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
        g.fillStyle = L.bateria ? (L.linhas.indexOf(p) % 2 ? '#1a1e26' : '#161a21') : preta ? '#14171d' : '#1a1e26';
        g.fillRect(ESQ, yp(p), w - ESQ, h);
        if (L.bateria || h >= 9 || p % 12 === 0) {
          g.fillStyle = L.bateria ? '#c9d0dd' : '#6b7385';
          g.font = L.bateria ? 'bold 12px system-ui' : '9px system-ui';
          g.fillText(L.rotulo(p), 4, yp(p) + h / 2 + 4);
        }
      }
      // régua de compassos + trecho travado
      g.fillStyle = '#11141a';
      g.fillRect(0, 0, w, REGUA);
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
      // grade: batidas + subdivisão de edição (mais clara)
      const sub = ferramentaAtual === 'ver' ? 1 : passo();
      for (let b = 0; b <= total + 1e-9; b += sub) {
        const inteiro = Math.abs(b - Math.round(b)) < 1e-6;
        g.strokeStyle = inteiro && Math.round(b) % projeto.compasso === 0 ? '#3a4150' : inteiro ? '#262b35' : '#1f232b';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(Math.round(xb(b)) + 0.5, REGUA);
        g.lineTo(Math.round(xb(b)) + 0.5, ALTURA);
        g.stroke();
      }
      // notas (a camada editável por cima)
      const ordem = [...camadas].sort((a, b) => Number(a.c.id === editavel?.id) - Number(b.c.id === editavel?.id));
      const ar = arrasto.current;
      for (const { c, notas, cor } of ordem) {
        const ativa = !editavel || c.id === editavel.id;
        const lista = ar && ativa && ar.tipo === 'desenhar' && !notas.some((n) => n.id === ar.nota.id) ? [...notas, ar.nota] : notas;
        for (const n0 of lista) {
          const n = ar && ativa && ar.nota.id === n0.id ? ar.nota : n0;
          g.globalAlpha = ativa ? 0.35 + (n.velocity / 127) * 0.65 : 0.2;
          g.fillStyle = cor;
          const x = xb(n.start);
          const ww = Math.max(4, xb(n.start + n.dur) - x - 1);
          g.beginPath();
          g.roundRect(x, yp(n.pitch) + 1, ww, Math.max(3, h - 2), 3);
          g.fill();
          if (ativa && ferramentaAtual === 'mover' && ww > 14) {
            g.fillStyle = 'rgba(0,0,0,0.4)';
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
  }, [camadas, projeto, editavel?.id, modoBateria]);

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
      if (x >= x0 - 6 && x <= x1 + 6 && y >= y0 - 4 && y <= y0 + h + 4) return { nota: n, borda: x > x1 - Math.max(12, (x1 - x0) * 0.25) };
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
    if (ferramenta === 'ver') return;
    if (!editavel) return set({ aviso: 'Toque numa camada da lista para escolher qual editar.' });
    if (editavel.travada) return set({ aviso: '🔒 Camada travada: destrave para editar.' });
    const alvo = notaEm(x, y);
    if (ferramenta === 'apagar') {
      if (alvo) apagarNota(editavel, alvo.nota.id);
      return;
    }
    const { bx, py } = geo(layout.current);
    if (ferramenta === 'desenhar') {
      if (alvo) return; // já tem nota aqui
      const start = Math.max(0, Math.min(layout.current.total - passo(), snapBaixo(bx(x))));
      const nota: MidiNote = { id: novoId('tmp'), pitch: py(y), start, dur: modoBateria ? 0.25 : passo(), velocity: 100 };
      (e.target as Element).setPointerCapture(e.pointerId);
      arrasto.current = { tipo: 'desenhar', nota, prev: nota, x0: x, y0: y, moveu: false };
      forcar((k) => k + 1);
      return;
    }
    if (!alvo) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    arrasto.current = { tipo: alvo.borda && !modoBateria ? 'duracao' : 'mover', nota: { ...alvo.nota }, prev: alvo.nota, x0: x, y0: y, moveu: false };
  };

  const move = (e: PointerEvent) => {
    const a = arrasto.current;
    if (!a) return;
    const { x, y } = ponto(e);
    if (!a.moveu && Math.hypot(x - a.x0, y - a.y0) < 7) return;
    a.moveu = true;
    const { bx, py } = geo(layout.current);
    const db = bx(x) - bx(a.x0);
    const total = layout.current.total;
    if (a.tipo === 'mover') {
      const start = Math.max(0, Math.min(total - passo(), snap(a.prev.start + db)));
      a.nota = { ...a.prev, start, pitch: py(y) };
    } else if (!modoBateria) {
      // 'duracao' e 'desenhar' alongam pela borda direita
      const fim = Math.max(a.prev.start + passo(), Math.min(total, snap(a.prev.start + a.prev.dur + db)));
      a.nota = { ...a.prev, dur: fim - a.prev.start };
    }
    forcar((k) => k + 1);
  };

  const up = () => {
    const a = arrasto.current;
    arrasto.current = null;
    if (!a || !editavel) return;
    if (a.tipo === 'desenhar') criarNota(editavel, a.nota.start, a.nota.pitch, a.nota.dur);
    else if (a.moveu) moverNota(editavel, a.prev, a.nota.start, a.nota.pitch, a.nota.dur);
    forcar((k) => k + 1);
  };

  const editando = ferramenta !== 'ver';
  return (
    <div class="pianoroll-wrap">
      <div class="ferramentas" role="radiogroup" aria-label="Modo de edição">
        {FERRAMENTAS.map(([id, ic, nome]) => (
          <button role="radio" aria-checked={ferramenta === id} class={ferramenta === id ? 'on' : ''} onClick={() => setFerramenta(id)}>
            <span>{ic}</span> {nome}
          </button>
        ))}
        <button class="desfazer" aria-label="Desfazer" disabled={!podeDesfazer} onClick={desfazerEdicao}>
          ↶
        </button>
      </div>
      <div class={`pianoroll ${editando ? 'editando' : ''}`}>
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
            : DICAS[ferramenta]}
          {editando && editavel && <b> · {editavel.nome}</b>}
        </span>
        {projeto.trecho && (
          <button class="mini" aria-label="Soltar trecho" onClick={() => setProjeto({ trecho: null })}>
            ✕
          </button>
        )}
      </div>
    </div>
  );
}
