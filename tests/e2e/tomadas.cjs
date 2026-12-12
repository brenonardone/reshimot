// Tomadas: regravar guarda a anterior; escolher/esvaziar compassos muda as notas.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { Midi } = require('@tonejs/midi');
(async () => {
  const wav = path.resolve(__dirname, '../../amostras/01-escala-do-maior.wav');
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav] });
  const c = await b.newContext({ permissions: ['microphone'], viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => localStorage.setItem('solfejo:ajustes', JSON.stringify({ detector: 'yin', avisoFonesVisto: true, testeDispensado: true })));
  await p.goto(process.env.URL_APP || 'http://localhost:4173/');
  const gravarUma = async (botao) => {
    await botao.click();
    await p.waitForTimeout(6500);
    await p.getByRole('button', { name: 'Parar gravação' }).click();
    await p.getByRole('button', { name: /Baixar \.mid/ }).waitFor({ timeout: 60000 });
    await p.waitForTimeout(500);
  };
  const notas = async () => {
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Baixar \.mid/ }).click()]);
    const f = path.resolve('/tmp', 'tm-' + Date.now() + '.mid');
    await dl.saveAs(f);
    return new Midi(fs.readFileSync(f)).tracks[0].notes.length;
  };
  await gravarUma(p.getByRole('button', { name: 'Gravar', exact: true }));
  const n1 = await notas();
  await gravarUma(p.getByRole('button', { name: /Gravar outra tomada/ }));
  const linhas = await p.locator('.tomadas-grade .rot').count(); // Última, Tom. 1, —
  await p.getByRole('button', { name: 'Compasso 1 vazio' }).click();
  const semC1 = await notas();
  await p.getByRole('button', { name: 'Compasso 1 da tomada 1' }).click();
  const comT1 = await notas();
  await p.locator('.tomadas').scrollIntoViewIfNeeded();
  await p.screenshot({ path: process.env.SHOT || '/tmp/tomadas.png' });
  console.log(JSON.stringify({ n1, linhas, semC1, comT1, errs }));
  const ok = linhas === 3 && semC1 < n1 && comT1 > semC1 && !errs.length;
  await b.close();
  process.exit(ok ? 0 : 1);
})();
