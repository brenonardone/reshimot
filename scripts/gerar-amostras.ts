/**
 * Gera os 5 áudios de teste em /amostras (+ .json com as notas esperadas).
 * Rode: npm run amostras
 * Você também pode colocar gravações reais suas na pasta, com um .json no mesmo formato.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { codificarWav } from '../src/audio/wav';
import { cantar, beatbox, type NotaEsperada } from './sintese';

const SR = 44100;
const dir = resolve(process.cwd(), 'amostras');
mkdirSync(dir, { recursive: true });

/** Constrói notas a partir de [pitch, batidas] em um BPM, com pequena pausa entre sílabas. */
function frase(bpm: number, seq: [number, number][], inicio = 0.3, pausa = 0.045): NotaEsperada[] {
  const b = 60 / bpm;
  let t = inicio;
  const out: NotaEsperada[] = [];
  for (const [p, d] of seq) {
    if (p > 0) out.push({ pitch: p, inicio: +t.toFixed(4), fim: +(t + d * b - pausa).toFixed(4) });
    t += d * b;
  }
  return out;
}

function salvar(nome: string, audio: Float32Array, meta: object) {
  writeFileSync(resolve(dir, `${nome}.wav`), codificarWav(audio, SR));
  writeFileSync(resolve(dir, `${nome}.json`), JSON.stringify(meta, null, 2) + '\n');
  console.log('✓', nome);
}

// 1) Escala de Dó maior subindo, 100 BPM, semínimas
{
  const bpm = 100;
  const notas = frase(bpm, [60, 62, 64, 65, 67, 69, 71, 72].map((p) => [p, 1] as [number, number]));
  salvar('01-escala-do-maior', cantar(notas, notas[notas.length - 1].fim + 0.5, { seed: 11 }), { bpm, tom: 'C maior', tipo: 'melodia', notas });
}
// 2) Notas repetidas "la la la" na mesma altura (testa rearticulação), 120 BPM, colcheias
{
  const bpm = 120;
  const seq: [number, number][] = [[67, 0.5], [67, 0.5], [67, 0.5], [67, 0.5], [69, 1], [67, 0.5], [67, 0.5], [65, 2]];
  const notas = frase(bpm, seq, 0.25, 0.06);
  salvar('02-la-la-la-repetido', cantar(notas, notas[notas.length - 1].fim + 0.5, { seed: 22 }), { bpm, tom: 'C maior', tipo: 'melodia', notas });
}
// 3) Melodia com saltos e pausas, voz grave (masculina), 90 BPM
{
  const bpm = 90;
  const seq: [number, number][] = [[48, 1], [55, 1], [0, 1], [53, 0.5], [52, 0.5], [50, 1], [0, 0.5], [43, 1.5], [47, 1], [48, 2]];
  const notas = frase(bpm, seq);
  salvar('03-saltos-voz-grave', cantar(notas, notas[notas.length - 1].fim + 0.5, { seed: 33, desafinacao: 25 }), { bpm, tom: 'C maior', tipo: 'melodia', notas });
}
// 4) Riff em Lá menor com swing, voz aguda, 110 BPM, ruído maior
{
  const bpm = 110;
  const b = 60 / bpm;
  const pos = [0, 0.62, 1, 1.62, 2, 2.62, 3, 4, 4.62, 5, 6];
  const alts = [69, 72, 74, 72, 76, 74, 72, 69, 67, 69, 76];
  const durs = [0.55, 0.35, 0.55, 0.35, 0.55, 0.35, 0.9, 0.55, 0.35, 0.9, 1.6];
  const notas = pos.map((p, i) => ({ pitch: alts[i], inicio: +(0.3 + p * b).toFixed(4), fim: +(0.3 + (p + durs[i]) * b - 0.04).toFixed(4) }));
  salvar('04-riff-swing-la-menor', cantar(notas, notas[notas.length - 1].fim + 0.5, { seed: 44, ruido: 0.008 }), { bpm, tom: 'A menor', tipo: 'melodia', swing: 62, notas });
}
// 5) Beatbox: bumbo / caixa / chimbal, 100 BPM
{
  const bpm = 100;
  const b = 60 / bpm;
  const padrao: ['kick' | 'snare' | 'hat', number][] = [
    ['kick', 0], ['hat', 0.5], ['snare', 1], ['hat', 1.5], ['kick', 2], ['kick', 2.5], ['snare', 3], ['hat', 3.5],
    ['kick', 4], ['hat', 4.5], ['snare', 5], ['hat', 5.5], ['kick', 6], ['hat', 6.5], ['snare', 7], ['snare', 7.5],
  ];
  const hits = padrao.map(([kind, p]) => ({ kind, t: +(0.3 + p * b).toFixed(4) }));
  salvar('05-beatbox', beatbox(hits, 0.3 + 8 * b + 0.5), { bpm, tipo: 'bateria', hits });
}
