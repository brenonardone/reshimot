import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { acordesDoProjeto, notasDaCamada, perfilDaCamada } from '../midi/projeto';
import { GRADES, nomeNota } from '../midi/theory';
import { MAPA_GM, NOMES_PECAS } from '../midi/render';
import { perfil } from '../profiles';
import { parar, posicaoBatidas, tocar } from '../engine/player';
import { mediana, novoId } from '../audio/dsp';
import { batidasLoop, type Camada } from '../store/model';
import { get, set, setCamada, setProjeto, useEstado } from '../store/store';
import { PECAS, type Art, type DrumHit, type DrumKind, type MidiNote, type RawNote } from '../midi/types';
import { nomeArt, SIMBOLO_ART } from '../midi/articulacao';
import type { TrechoAcorde } from '../midi/acordes';
import { Ic } from './Icone';

const ALTURA_NORMAL = 260;
/** Cores do piano roll (mesmos valores dos tokens de styles.css). */
const C = {
  linha: '#17191b',
  linhaAlt: '#141618',
  preta: '#121315',
  regua: '#101112',
  texto: '#ecebe7',
  texto2: '#a6a49e',
  texto3: '#6e6d69',
  tinta: '#0c1d1b',
  acento: '#5cc3b5',
  aviso: '#e3a94f',
  trecho: 'rgba(227,169,79,0.9)',
  trechoFundo: 'rgba(227,169,79,0.06)',
  gradeForte: '#3a3d41',
  grade: '#26292c',
  gradeFraca: '#1d1f22',
  selecaoFundo: 'rgba(92,195,181,0.14)',
  cursor: '#e5484d',
};
const REGUA = 22; // régua dos compassos (toque para travar trecho)
const FAIXA_CIFRA = 18; // faixa com o nome dos acordes
const ESQ = 54; // coluna com nomes das notas / peças

export type Ferramenta = 'ver' | 'selecionar' | 'mover' | 'apagar' | 'desenhar' | 'articular' | 'colar';
const FERRAMENTAS: [Ferramenta, keyof typeof Ic, string][] = [
  ['ver', 'ver', 'Ver'],
  ['selecionar', 'selecionar', 'Selec.'],
  ['mover', 'mover', 'Mover'],
  ['apagar', 'apagar', 'Apagar'],
  ['desenhar', 'desenhar', 'Criar'],
  ['articular', 'tecnica', 'Técnica'],
];
const DICAS: Record<Ferramenta, string> = {
  ver: 'Só ouvir: toque nos números para repetir um trecho.',
  selecionar: 'Toque nas notas ou arraste um retângulo para selecionar.',
  mover: 'Arraste para mover (as selecionadas vão juntas) · borda direita = duração.',
  apagar: 'Toque nas notas para apagar.',
  desenhar: 'Toque num espaço vazio para criar nota · arraste para alongar.',
  articular: 'Toque numa nota para ligar/desligar vibrato, slide, ghost…',
  colar: 'Toque onde a cópia deve começar.',
};

/** Linhas do piano roll, de baixo para cima (alturas MIDI) e seus rótulos. */
interface Layout {
  w: number;
  altura: number;
  linhas: number[];
  rotulo: (p: number) => string;
  total: number;
  bateria: boolean;
  /** Onde começam as linhas de notas (régua + faixa de cifras). */
  topo: number;
}

const geo = (L: Layout) => {
  const h = (L.altura - L.topo) / L.linhas.length;
  const idx = (p: number) => {
    const i = L.linhas.indexOf(p);
    if (i >= 0) return i;
    return p < L.linhas[0] ? 0 : L.linhas.length - 1;
  };
  return {
    h,
    xb: (b: number) => ESQ + (b / L.total) * (L.w - ESQ),
    bx: (x: number) => ((x - ESQ) / (L.w - ESQ)) * L.total,
    yp: (p: number) => L.altura - (idx(p) + 1) * h,
    py: (y: number) => L.linhas[Math.max(0, Math.min(L.linhas.length - 1, Math.floor((L.altura - y) / h)))],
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
const ehBat = (c: Camada) => !!perfil(c.instrumento).bateria;

function apagarNotas(c: Camada, ids: Set<string>) {
  if (ehBat(c)) editar(c, { hits: c.hits.filter((h) => !ids.has(h.id)) });
  else editar(c, { notas: c.notas.filter((n) => !ids.has(n.id)) });
}

/** Aplica novas posições (do que se vê) às notas de origem — um passo de desfazer. */
function moverNotas(c: Camada, mudancas: { de: MidiNote; para: MidiNote }[]) {
  const prof = perfilDaCamada(c);
  const por = new Map(mudancas.map((m) => [m.de.id, m]));
  if (prof.bateria) {
    editar(c, {
      hits: c.hits.map((h) => {
        const m = por.get(h.id);
        return m ? { ...h, start: m.para.start, kind: pecaDe(c, m.para.pitch) ?? h.kind } : h;
      }),
    });
    return;
  }
  editar(c, {
    notas: c.notas.map((r) => {
      const m = por.get(r.id);
      if (!m) return r;
      const mudouAltura = m.para.pitch !== m.de.pitch;
      return { ...r, start: m.para.start, dur: m.para.dur / prof.gate, pitch: mudouAltura ? m.para.pitch - prof.oitava * 12 : r.pitch, manual: r.manual || mudouAltura };
    }),
  });
}

/** Cria notas a partir do que se vê (start/altura/duração finais) — um passo de desfazer. Devolve os ids. */
function criarNotas(c: Camada, novas: { start: number; pitch: number; dur: number; velocity?: number }[]): string[] {
  const prof = perfilDaCamada(c);
  const ids: string[] = [];
  if (prof.bateria) {
    const rms = mediana(c.hits.map((h) => h.rms)) || 0.1;
    const hits: DrumHit[] = novas.map((n) => {
      const id = novoId('h');
      ids.push(id);
      return { id, kind: pecaDe(c, n.pitch) ?? 'snare', start: n.start, dur: 0.25, rms };
    });
    editar(c, { hits: [...c.hits, ...hits] });
  } else {
    const rms = mediana(c.notas.map((n) => n.rms)) || 0.1;
    const notas: RawNote[] = novas.map((n) => {
      const id = novoId('n');
      ids.push(id);
      return { id, pitch: n.pitch - prof.oitava * 12, start: n.start, dur: n.dur / prof.gate, rms, manual: true };
    });
    editar(c, { notas: [...c.notas, ...notas] });
  }
  return ids;
}

/** Liga/desliga uma articulação à mão (undefined em `a` = volta tudo para automático). */
function marcarArt(c: Camada, id: string, a?: Art, valor?: boolean) {
  editar(c, { notas: c.notas.map((r) => (r.id !== id ? r : { ...r, art: a === undefined ? undefined : { ...r.art, [a]: valor } })) });
}

/** Área de transferência do piano roll (vale entre camadas do mesmo tipo). */
let copia: { itens: { rel: number; pitch: number; dur: number }[]; span: number; bateria: boolean } | null = null;

/** Grade usada para editar: a da quantização, ou 1/16 se estiver livre. */
function passo(): number {
  return GRADES[get().projeto.groove.grade].batidas || 0.25;
}
const snap = (b: number) => Math.round(b / passo()) * passo();
const snapBaixo = (b: number) => Math.floor(b / passo() + 1e-9) * passo();

type Arrasto =
  | { tipo: 'mover' | 'duracao' | 'desenhar'; nota: MidiNote; x0: number; y0: number; moveu: boolean; prev: MidiNote; grupo: MidiNote[] }
  | { tipo: 'retangulo'; x0: number; y0: number; x1: number; y1: number; moveu: boolean };

let ferramentaAtual: Ferramenta = 'ver';
let artNotaAtual: string | null = null;

export function PianoRoll() {
  const projeto = useEstado((e) => e.projeto);
  const sel = useEstado((e) => e.camadaSel);
  const podeDesfazer = useEstado((e) => e.podeDesfazer);
  const tocando = useEstado((e) => e.tocando);
  const [ferramenta, setFerramentaLocal] = useState<Ferramenta>(ferramentaAtual);
  const setFerramenta = (f: Ferramenta) => setFerramentaLocal((ferramentaAtual = f));
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [artNota, setArtNotaLocal] = useState<string | null>(null);
  const setArtNota = (id: string | null) => setArtNotaLocal((artNotaAtual = id));
  const [temCopia, setTemCopia] = useState(!!copia);
  const [expandido, setExpandido] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [alturaTela, setAlturaTela] = useState(() => window.innerHeight);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = useRef<Layout>({ w: 300, altura: ALTURA_NORMAL, linhas: [60], rotulo: nomeNota, total: 16, bateria: false, topo: REGUA });
  const arrasto = useRef<Arrasto | null>(null);
  const [, forcar] = useState(0);

  const altura = expandido ? Math.max(300, alturaTela - 190) : ALTURA_NORMAL;
  useEffect(() => {
    const r = () => setAlturaTela(window.innerHeight);
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);
  useEffect(() => {
    document.body.classList.toggle('travar-rolagem', expandido);
    if (!expandido) setZoom(1);
  }, [expandido]);

  // camada editável: a selecionada, ou a única
  const editavel = projeto.camadas.find((c) => c.id === sel) ?? (projeto.camadas.length === 1 ? projeto.camadas[0] : undefined);
  // modo bateria: linhas com o nome das peças; senão, teclado
  const modoBateria = editavel ? ehBat(editavel) : projeto.camadas.length > 0 && projeto.camadas.every(ehBat);

  const camadas = useMemo(
    () =>
      projeto.camadas
        .filter((c) => (!c.mudo || c.id === editavel?.id) && ehBat(c) === modoBateria)
        .map((c) => ({ c, notas: notasDaCamada(c, projeto, { semGroove: true }), cor: perfil(c.instrumento).cor })),
    [projeto, editavel?.id, modoBateria],
  );
  const notasEditaveis = camadas.find((k) => k.c.id === editavel?.id)?.notas ?? [];
  const acordes = useMemo(() => (modoBateria ? [] : acordesDoProjeto(projeto, { semGroove: true })), [projeto, modoBateria]);

  // seleção só vale para a camada editável e para notas que ainda existem
  useEffect(() => {
    const ids = new Set(notasEditaveis.map((n) => n.id));
    if ([...selecao].some((id) => !ids.has(id))) setSelecao(new Set([...selecao].filter((id) => ids.has(id))));
  }, [notasEditaveis]);
  useEffect(() => setSelecao(new Set()), [editavel?.id]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    let raf = 0;
    const desenhar = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(altura * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(altura * dpr);
      }
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, altura);
      const total = batidasLoop(projeto);
      // as linhas só mudam quando não estou arrastando (evita "pular")
      if (!arrasto.current) {
        if (modoBateria) {
          const m = editavel ? mapaDe(editavel) : MAPA_GM;
          const linhas = PECAS.map((k) => m[k]).sort((a, b) => a - b);
          const nomes = new Map(PECAS.map((k) => [m[k], NOMES_PECAS[k]]));
          layout.current = { w, altura, linhas, rotulo: (p) => nomes.get(p) ?? String(p), total, bateria: true, topo: REGUA };
        } else {
          const todas = camadas.flatMap((x) => x.notas);
          const margem = expandido ? 5 : 2;
          const lo = todas.length ? Math.min(...todas.map((n) => n.pitch)) - margem : 55;
          const hi = Math.max(todas.length ? Math.max(...todas.map((n) => n.pitch)) + margem : 72, lo + (expandido ? 23 : 11));
          layout.current = {
            w,
            altura,
            linhas: Array.from({ length: hi - lo + 1 }, (_, i) => lo + i),
            rotulo: nomeNota,
            total,
            bateria: false,
            topo: REGUA + (acordes.length ? FAIXA_CIFRA : 0),
          };
        }
      }
      layout.current.w = w;
      layout.current.altura = altura;
      const L = layout.current;
      const { h, xb, yp } = geo(L);
      for (const p of L.linhas) {
        const preta = !L.bateria && [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
        g.fillStyle = L.bateria ? (L.linhas.indexOf(p) % 2 ? C.linha : C.linhaAlt) : preta ? C.preta : C.linha;
        g.fillRect(ESQ, yp(p), w - ESQ, h);
        if (L.bateria || h >= 9 || p % 12 === 0) {
          g.fillStyle = L.bateria ? C.texto : p % 12 === 0 ? C.texto : C.texto3;
          g.font = L.bateria ? '600 12px "IBM Plex Sans", system-ui' : `${Math.min(11, Math.max(9, h - 3))}px "IBM Plex Sans", system-ui`;
          g.fillText(L.rotulo(p), 4, yp(p) + h / 2 + 4);
        }
      }
      // régua de compassos + trecho travado
      g.fillStyle = C.regua;
      g.fillRect(0, 0, w, REGUA);
      for (let m = 0; m < projeto.compassos; m++) {
        const a = xb(m * projeto.compasso);
        const naTrava = projeto.trecho && m >= projeto.trecho[0] && m <= projeto.trecho[1];
        if (naTrava) {
          g.fillStyle = C.trecho;
          g.fillRect(a + 1, 2, xb((m + 1) * projeto.compasso) - a - 2, REGUA - 4);
        }
        g.fillStyle = naTrava ? C.tinta : C.texto2;
        g.font = '600 11px "IBM Plex Sans", system-ui';
        g.fillText(String(m + 1), a + 5, 15);
      }
      // faixa de cifras
      if (L.topo > REGUA) {
        g.fillStyle = C.regua;
        g.fillRect(0, REGUA, w, L.topo - REGUA);
        g.fillStyle = C.texto3;
        g.font = '10px "IBM Plex Sans", system-ui';
        g.fillText('Acorde', 4, REGUA + 13);
        for (const a of acordes) {
          const x0 = xb(a.inicio), x1 = xb(a.fim);
          g.strokeStyle = C.gradeForte;
          g.beginPath();
          g.moveTo(Math.round(x0) + 0.5, REGUA + 2);
          g.lineTo(Math.round(x0) + 0.5, L.topo - 2);
          g.stroke();
          g.save();
          g.beginPath();
          g.rect(x0, REGUA, x1 - x0 - 2, L.topo - REGUA);
          g.clip();
          g.fillStyle = C.acento;
          g.font = '600 12px "IBM Plex Sans", system-ui';
          g.fillText(a.nome, x0 + 4, REGUA + 13);
          g.restore();
        }
      }
      if (projeto.trecho) {
        g.fillStyle = C.trechoFundo;
        const a = xb(projeto.trecho[0] * projeto.compasso);
        g.fillRect(a, REGUA, xb((projeto.trecho[1] + 1) * projeto.compasso) - a, altura - REGUA);
      }
      // grade: batidas + subdivisão de edição (mais clara)
      const sub = ferramentaAtual === 'ver' ? 1 : passo();
      for (let b = 0; b <= total + 1e-9; b += sub) {
        const inteiro = Math.abs(b - Math.round(b)) < 1e-6;
        g.strokeStyle = inteiro && Math.round(b) % projeto.compasso === 0 ? C.gradeForte : inteiro ? C.grade : C.gradeFraca;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(Math.round(xb(b)) + 0.5, L.topo);
        g.lineTo(Math.round(xb(b)) + 0.5, altura);
        g.stroke();
      }
      // notas (a camada editável por cima)
      const ordem = [...camadas].sort((a, b) => Number(a.c.id === editavel?.id) - Number(b.c.id === editavel?.id));
      const ar = arrasto.current;
      const emArrasto = new Map<string, MidiNote>();
      if (ar && ar.tipo !== 'retangulo' && ar.moveu) {
        if (ar.tipo === 'mover') {
          const ds = ar.nota.start - ar.prev.start;
          const dp = ar.nota.pitch - ar.prev.pitch;
          for (const n of ar.grupo) emArrasto.set(n.id, { ...n, start: n.start + ds, pitch: moverAltura(n.pitch, dp) });
        } else emArrasto.set(ar.nota.id, ar.nota);
      }
      for (const { c, notas, cor } of ordem) {
        const ativa = !editavel || c.id === editavel.id;
        const lista = ar && ar.tipo === 'desenhar' && ativa ? [...notas, ar.nota] : notas;
        for (const n0 of lista) {
          const n = (ativa && emArrasto.get(n0.id)) || n0;
          const marcada = ativa && selecao.has(n.id);
          g.globalAlpha = ativa ? 0.35 + (n.velocity / 127) * 0.65 : 0.2;
          g.fillStyle = cor;
          const x = xb(n.start);
          const ww = Math.max(4, xb(n.start + n.dur) - x - 1);
          g.beginPath();
          g.roundRect(x, yp(n.pitch) + 1, ww, Math.max(3, h - 2), 3);
          g.fill();
          g.globalAlpha = 1;
          if (marcada) {
            g.strokeStyle = '#ffffff';
            g.lineWidth = 2;
            g.stroke();
          }
          // curva de pitch bend (vibrato/slide/bend) por cima da nota
          if (ativa && n.bends?.length && !L.bateria) {
            g.strokeStyle = 'rgba(255,255,255,0.75)';
            g.lineWidth = 1.5;
            g.beginPath();
            n.bends.forEach(([b, v], k) => {
              const px = xb(n.start + b), py = yp(n.pitch) + h / 2 - v * h;
              k ? g.lineTo(px, py) : g.moveTo(px, py);
            });
            g.stroke();
          }
          if (ativa && n.art?.length && h >= 8) {
            const txt = n.art.map((a) => SIMBOLO_ART[a]).join('');
            g.font = `600 ${Math.min(12, Math.max(9, h - 2))}px "IBM Plex Sans", system-ui`;
            g.fillStyle = ww >= g.measureText(txt).width + 4 ? C.tinta : C.texto;
            const ty = ww >= g.measureText(txt).width + 4 ? yp(n.pitch) + h / 2 + 4 : yp(n.pitch) - 2;
            g.fillText(txt, x + 3, ty);
          }
          if (ativa && artNotaAtual === n.id) {
            g.strokeStyle = C.aviso;
            g.lineWidth = 2;
            g.strokeRect(x - 1, yp(n.pitch), ww + 2, h);
          }
          if (ativa && ferramentaAtual === 'mover' && ww > 14) {
            g.fillStyle = 'rgba(0,0,0,0.4)';
            g.fillRect(x + ww - 4, yp(n.pitch) + 3, 2, Math.max(1, h - 6));
          }
        }
      }
      g.globalAlpha = 1;
      // retângulo de seleção
      if (ar && ar.tipo === 'retangulo' && ar.moveu) {
        g.fillStyle = C.selecaoFundo;
        g.strokeStyle = C.acento;
        g.lineWidth = 1;
        const x = Math.min(ar.x0, ar.x1), y = Math.min(ar.y0, ar.y1);
        g.fillRect(x, y, Math.abs(ar.x1 - ar.x0), Math.abs(ar.y1 - ar.y0));
        g.strokeRect(x + 0.5, y + 0.5, Math.abs(ar.x1 - ar.x0), Math.abs(ar.y1 - ar.y0));
      }
      const pos = posicaoBatidas();
      if (pos >= 0) {
        g.strokeStyle = C.cursor;
        g.lineWidth = 2;
        const x = xb(pos % total);
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, altura);
        g.stroke();
      }
      raf = requestAnimationFrame(desenhar);
    };
    desenhar();
    return () => cancelAnimationFrame(raf);
  }, [camadas, projeto, editavel?.id, modoBateria, selecao, altura, zoom, expandido, artNota, acordes]);

  /** Muda a altura respeitando as linhas visíveis (na bateria, pula de peça em peça). */
  function moverAltura(p: number, delta: number): number {
    const L = layout.current;
    if (!delta) return p;
    if (!L.bateria) return p + delta;
    const i = L.linhas.indexOf(p);
    return L.linhas[Math.max(0, Math.min(L.linhas.length - 1, i + delta))];
  }
  const linhaDelta = (de: number, para: number) => {
    const L = layout.current;
    return L.bateria ? L.linhas.indexOf(para) - L.linhas.indexOf(de) : para - de;
  };

  const ponto = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const notaEm = (x: number, y: number): { nota: MidiNote; borda: boolean } | null => {
    const { xb, yp, h } = geo(layout.current);
    for (const n of [...notasEditaveis].reverse()) {
      const x0 = xb(n.start);
      const x1 = Math.max(x0 + 4, xb(n.start + n.dur));
      const y0 = yp(n.pitch);
      // área de toque generosa (dedo)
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

  // ── copiar / colar ──
  const selecionadas = () => notasEditaveis.filter((n) => selecao.has(n.id));
  const copiar = () => {
    const ns = selecionadas();
    if (!ns.length) return;
    const ini = Math.min(...ns.map((n) => n.start));
    const fim = Math.max(...ns.map((n) => n.start + n.dur));
    copia = { itens: ns.map((n) => ({ rel: n.start - ini, pitch: n.pitch, dur: n.dur })), span: Math.max(passo(), fim - ini), bateria: modoBateria };
    setTemCopia(true);
    set({ aviso: `${ns.length} nota(s) copiada(s). Toque em Colar e depois no lugar.` });
  };
  const colarEm = (inicio: number) => {
    if (!copia || !editavel) return;
    if (copia.bateria !== modoBateria) return set({ aviso: copia.bateria ? 'A cópia é de bateria: escolha uma camada de bateria.' : 'A cópia é melódica: escolha uma camada melódica.' });
    const total = layout.current.total;
    const novas = copia.itens.map((i) => ({ start: inicio + i.rel, pitch: i.pitch, dur: i.dur })).filter((n) => n.start < total - 1e-6);
    if (!novas.length) return set({ aviso: 'Não cabe aqui: o loop acaba antes.' });
    const ids = criarNotas(editavel, novas);
    setSelecao(new Set(ids));
    if (novas.length < copia.itens.length) set({ aviso: `Colei ${novas.length} de ${copia.itens.length} (o resto passava do fim do loop).` });
  };
  const duplicar = () => {
    const ns = selecionadas();
    if (!ns.length) return;
    copiar();
    const ini = Math.min(...ns.map((n) => n.start));
    // cola logo depois, alinhado ao próximo tempo
    colarEm(ini + Math.ceil(copia!.span - 1e-6));
  };

  const down = (e: PointerEvent) => {
    const { x, y } = ponto(e);
    if (y < REGUA) return tocarRegua(x);
    if (y < layout.current.topo) return; // faixa de cifras
    if (ferramenta === 'ver') return;
    if (!editavel) return set({ aviso: 'Toque numa camada da lista para escolher qual editar.' });
    if (editavel.travada) return set({ aviso: 'Camada travada: destrave para editar.' });
    const alvo = notaEm(x, y);
    const { bx, py } = geo(layout.current);
    if (ferramenta === 'colar') {
      colarEm(Math.max(0, snapBaixo(bx(x))));
      setFerramenta('selecionar');
      return;
    }
    if (ferramenta === 'articular') {
      if (modoBateria) return set({ aviso: 'Na bateria, as técnicas ainda não se aplicam.' });
      if (!perfil(editavel.instrumento).articulacoes?.length) return set({ aviso: `${perfil(editavel.instrumento).nome} não usa técnicas (vibrato, slide…).` });
      setArtNota(alvo ? alvo.nota.id : null);
      return;
    }
    if (ferramenta === 'apagar') {
      if (alvo) apagarNotas(editavel, new Set(selecao.has(alvo.nota.id) ? selecao : [alvo.nota.id]));
      return;
    }
    (e.target as Element).setPointerCapture(e.pointerId);
    if (ferramenta === 'selecionar') {
      if (alvo) {
        const s = new Set(selecao);
        s.has(alvo.nota.id) ? s.delete(alvo.nota.id) : s.add(alvo.nota.id);
        setSelecao(s);
        return;
      }
      arrasto.current = { tipo: 'retangulo', x0: x, y0: y, x1: x, y1: y, moveu: false };
      return;
    }
    if (ferramenta === 'desenhar') {
      if (alvo) return; // já tem nota aqui
      const start = Math.max(0, Math.min(layout.current.total - passo(), snapBaixo(bx(x))));
      const nota: MidiNote = { id: novoId('tmp'), pitch: py(y), start, dur: modoBateria ? 0.25 : passo(), velocity: 100 };
      arrasto.current = { tipo: 'desenhar', nota, prev: nota, x0: x, y0: y, moveu: false, grupo: [] };
      forcar((k) => k + 1);
      return;
    }
    if (!alvo) return;
    const grupo = selecao.has(alvo.nota.id) ? selecionadas() : [alvo.nota];
    arrasto.current = {
      tipo: alvo.borda && !modoBateria && grupo.length === 1 ? 'duracao' : 'mover',
      nota: { ...alvo.nota },
      prev: alvo.nota,
      x0: x,
      y0: y,
      moveu: false,
      grupo,
    };
  };

  const move = (e: PointerEvent) => {
    const a = arrasto.current;
    if (!a) return;
    const { x, y } = ponto(e);
    if (!a.moveu && Math.hypot(x - a.x0, y - a.y0) < 7) return;
    a.moveu = true;
    if (a.tipo === 'retangulo') {
      a.x1 = x;
      a.y1 = y;
      forcar((k) => k + 1);
      return;
    }
    const { bx, py } = geo(layout.current);
    const db = bx(x) - bx(a.x0);
    const total = layout.current.total;
    if (a.tipo === 'mover') {
      const minIni = Math.min(...a.grupo.map((n) => n.start));
      const maxIni = Math.max(...a.grupo.map((n) => n.start));
      let ds = snap(db);
      ds = Math.max(-minIni, Math.min(total - passo() - maxIni, ds));
      const dp = linhaDelta(a.prev.pitch, py(y));
      a.nota = { ...a.prev, start: a.prev.start + ds, pitch: moverAltura(a.prev.pitch, dp) };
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
    if (a.tipo === 'retangulo') {
      if (!a.moveu) setSelecao(new Set()); // toque no vazio limpa a seleção
      else {
        const { xb, yp, h } = geo(layout.current);
        const [x0, x1] = [Math.min(a.x0, a.x1), Math.max(a.x0, a.x1)];
        const [y0, y1] = [Math.min(a.y0, a.y1), Math.max(a.y0, a.y1)];
        const dentro = notasEditaveis.filter((n) => xb(n.start + n.dur) >= x0 && xb(n.start) <= x1 && yp(n.pitch) + h >= y0 && yp(n.pitch) <= y1);
        setSelecao(new Set([...selecao, ...dentro.map((n) => n.id)]));
      }
    } else if (a.tipo === 'desenhar') {
      const [id] = criarNotas(editavel, [a.nota]);
      if (id && modoBateria) setSelecao(new Set());
    } else if (a.moveu) {
      if (a.tipo === 'mover') {
        const ds = a.nota.start - a.prev.start;
        const dp = linhaDelta(a.prev.pitch, a.nota.pitch);
        moverNotas(
          editavel,
          a.grupo.map((n) => ({ de: n, para: { ...n, start: n.start + ds, pitch: moverAltura(n.pitch, dp) } })),
        );
      } else moverNotas(editavel, [{ de: a.prev, para: a.nota }]);
    }
    forcar((k) => k + 1);
  };

  const editando = ferramenta !== 'ver';
  const nSel = selecao.size;
  return (
    <div class={`pianoroll-wrap ${expandido ? 'expandido' : ''}`}>
      <div class="ferramentas" role="radiogroup" aria-label="Modo de edição">
        {FERRAMENTAS.map(([id, ic, nome]) => {
          const I = Ic[ic];
          return (
            <button role="radio" aria-checked={ferramenta === id} class={ferramenta === id ? 'on' : ''} onClick={() => setFerramenta(id)} aria-label={nome}>
              <I size={17} />
              <small>{nome}</small>
            </button>
          );
        })}
        <button class="extra" aria-label="Desfazer" title="Desfazer" disabled={!podeDesfazer} onClick={desfazerEdicao}>
          <Ic.desfazer />
        </button>
        <button class="extra" aria-label={expandido ? 'Recolher piano roll' : 'Expandir piano roll'} title={expandido ? 'Recolher' : 'Expandir'} onClick={() => setExpandido(!expandido)}>
          {expandido ? <Ic.recolher /> : <Ic.expandir />}
        </button>
      </div>
      {ferramenta === 'articular' && editavel && artNota && <BarraArt camada={editavel} nota={notasEditaveis.find((n) => n.id === artNota)} fechar={() => setArtNota(null)} />}
      {(ferramenta === 'selecionar' || ferramenta === 'colar' || nSel > 0 || temCopia) && editando && (
        <div class="sel-barra">
          <span class="dica">{nSel ? `${nSel} selecionada${nSel > 1 ? 's' : ''}` : 'Nada selecionado'}</span>
          <button class="acao" disabled={!nSel} onClick={copiar}>
            <Ic.copiar size={16} />
            Copiar
          </button>
          <button class="acao" disabled={!nSel} onClick={duplicar}>
            Duplicar
          </button>
          <button class={`acao ${ferramenta === 'colar' ? 'on' : ''}`} disabled={!temCopia} onClick={() => setFerramenta(ferramenta === 'colar' ? 'selecionar' : 'colar')}>
            <Ic.colar size={16} />
            Colar
          </button>
          <button class="acao perigo icone" disabled={!nSel || !editavel} aria-label="Apagar selecionadas" onClick={() => editavel && apagarNotas(editavel, selecao)}>
            <Ic.lixo size={16} />
          </button>
        </div>
      )}
      <div class={`pianoroll ${editando ? 'editando' : ''}`} style={{ overflowX: zoom > 1 ? 'auto' : 'hidden' }}>
        <canvas
          ref={canvas}
          style={{ width: `${zoom * 100}%`, height: `${altura}px` }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => (arrasto.current = null)}
        />
      </div>
      {acordes.length > 0 && !expandido && <Progressao acordes={acordes} compasso={projeto.compasso} compassos={projeto.compassos} />}
      <div class="pr-barra">
        <span class="dica">
          {projeto.trecho
            ? `Repetindo compasso${projeto.trecho[0] === projeto.trecho[1] ? ` ${projeto.trecho[0] + 1}` : `s ${projeto.trecho[0] + 1}–${projeto.trecho[1] + 1}`}`
            : DICAS[ferramenta]}
          {editando && editavel && <b> · {editavel.nome}</b>}
        </span>
        {projeto.trecho && (
          <button class="mini" aria-label="Soltar trecho" onClick={() => setProjeto({ trecho: null })}>
            <Ic.fechar />
          </button>
        )}
        {expandido && (
          <>
            <button class="mini" aria-label="Menos zoom" disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom / 2))}>
              −
            </button>
            <button class="mini" aria-label="Mais zoom" disabled={zoom >= 8} onClick={() => setZoom(Math.min(8, zoom * 2))}>
              +
            </button>
            <button class="mini" aria-label={tocando ? 'Parar' : 'Tocar'} onClick={() => (tocando ? parar() : tocar())}>
              {tocando ? <Ic.parar fill="currentColor" /> : <Ic.tocar fill="currentColor" />}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Barra com as técnicas da nota tocada (só as que o instrumento aceita). */
function BarraArt({ camada, nota, fechar }: { camada: Camada; nota?: MidiNote; fechar: () => void }) {
  const prof = perfil(camada.instrumento);
  const crua = nota && camada.notas.find((r) => r.id === nota.id);
  if (!nota || !crua) return null;
  const manual = !!crua.art && Object.keys(crua.art).length > 0;
  return (
    <div class="sel-barra art-barra">
      <span class="dica">
        {nomeNota(nota.pitch)} · {manual ? 'ajustada à mão' : 'automático'}
      </span>
      {(prof.articulacoes ?? []).map((a) => {
        const on = !!nota.art?.includes(a);
        return (
          <button class={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => marcarArt(camada, crua.id, a, !on)}>
            {SIMBOLO_ART[a]} {nomeArt(a, prof)}
          </button>
        );
      })}
      <button class="chip" disabled={!manual} onClick={() => marcarArt(camada, crua.id)}>
        Auto
      </button>
      <button class="mini" aria-label="Fechar técnicas" onClick={fechar}>
        <Ic.fechar />
      </button>
    </div>
  );
}

/** Progressão por compasso: | C Am | F G | */
function Progressao({ acordes, compasso, compassos }: { acordes: TrechoAcorde[]; compasso: number; compassos: number }) {
  const porCompasso = Array.from({ length: compassos }, (_, m) => {
    const nomes = acordes.filter((a) => a.fim > m * compasso + 1e-6 && a.inicio < (m + 1) * compasso - 1e-6).map((a) => a.nome);
    return nomes.filter((n, i) => n !== nomes[i - 1]);
  });
  return (
    <div class="progressao" aria-label="Acordes por compasso">
      {porCompasso.map((nomes, m) => (
        <span class="compasso">
          <small>{m + 1}</small>
          {nomes.length ? nomes.join('  ') : '—'}
        </span>
      ))}
    </div>
  );
}
