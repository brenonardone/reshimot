// Fluxo de camadas: 1ª livre, 2ª com aviso de fones e parada automática no fim do loop.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const wav = path.resolve(__dirname, '../../amostras/01-escala-do-maior.wav');
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav] });
  const c = await b.newContext({ permissions: ['microphone'], viewport: { width: 390, height: 844 } });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('dialog', (d) => d.accept());
  await p.addInitScript(() => localStorage.setItem('solfejo:ajustes', JSON.stringify({ detector: 'yin', avisoFonesVisto: false })));
  await p.goto(process.env.URL_APP || 'http://localhost:4173/');
  await p.getByRole('button', { name: 'Gravar', exact: true }).click();
  await p.waitForTimeout(2400 + 4000);
  await p.getByRole('button', { name: 'Parar gravação' }).click();
  await p.getByRole('button', { name: /Baixar/ }).waitFor();
  const compassos = await p.locator('.loop .segmentado button.on').innerText();
  await p.getByRole('tab', { name: 'Graves' }).click();
  await p.getByRole('radio', { name: 'Baixo', exact: true }).click(); // instrumento da próxima camada / camada selecionada
  await p.getByRole('button', { name: 'Gravar', exact: true }).click(); // "+ Camada"
  await p.getByText('Use fones de ouvido').waitFor();
  await p.getByRole('button', { name: 'Entendi, gravar' }).click();
  const t0 = Date.now();
  await p.waitForFunction(() => document.querySelectorAll('.camada').length === 2, null, { timeout: 30000 });
  const dur = (Date.now() - t0) / 1000;
  await p.locator('.camada-nome').first().click();
  await p.getByRole('button', { name: 'Travar camada' }).first().click();
  const regravarDesab = await p.getByRole('button', { name: /Gravar outra tomada/ }).isDisabled();
  await p.screenshot({ path: process.env.SHOT || '/tmp/camadas.png', fullPage: true });
  const nomes = await p.locator('.camada-nome .txt').allInnerTexts();
  console.log(JSON.stringify({ compassos, nomes, duracaoSegundaCamada: dur.toFixed(1), regravarDesabilitadoComTrava: regravarDesab, errs }));
  await b.close();
  if (errs.length || nomes.length !== 2 || !regravarDesab) process.exit(1);
})();
