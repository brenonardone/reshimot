// Teste de fumaça no Chromium com microfone falso (toca um .wav de /amostras).
// Uso: npm run build && npx vite preview --port 4173 &  node tests/e2e/smoke.cjs [amostra] [detector]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const amostra = process.argv[2] || '01-escala-do-maior';
const detector = process.argv[3] || 'yin';
const URL_APP = process.env.URL_APP || 'http://localhost:4173/';
(async () => {
  const wav = path.resolve(__dirname, '../../amostras', amostra + '.wav');
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ permissions: ['microphone'], acceptDownloads: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  await page.addInitScript((d) => localStorage.setItem('solfejo:ajustes', JSON.stringify({ detector: d, avisoFonesVisto: true })), detector);
  await page.goto(URL_APP);
  await page.getByRole('button', { name: 'Gravar', exact: true }).click();
  await page.waitForTimeout(2600 + 6000); // contagem + gravação
  await page.getByRole('button', { name: 'Parar gravação' }).click();
  await page.getByRole('button', { name: /Baixar \.mid/ }).waitFor({ timeout: 60000 });
  await page.waitForTimeout(800);
  const shot = process.env.SHOT || path.resolve(__dirname, '../../../smoke.png');
  await page.screenshot({ path: shot, fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Baixar \.mid/ }).click()]);
  const destino = path.resolve(path.dirname(shot), dl.suggestedFilename());
  await dl.saveAs(destino);
  const { Midi } = require('@tonejs/midi');
  const midi = new Midi(fs.readFileSync(destino));
  const notas = midi.tracks.flatMap((t) => t.notes.map((n) => `${n.name}@${n.time.toFixed(2)}`));
  console.log(JSON.stringify({ arquivo: dl.suggestedFilename(), trilhas: midi.tracks.length, bpm: midi.header.tempos[0]?.bpm, notas, erros }, null, 1));
  await browser.close();
  if (!notas.length || erros.length) process.exit(1);
})();
