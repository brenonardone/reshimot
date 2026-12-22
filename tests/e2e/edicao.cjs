// Piano roll: modo Ver não edita; Apagar, Mover, Desenhar, desfazer; régua trava trecho.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { Midi } = require('@tonejs/midi');
(async () => {
  const wav = path.resolve(__dirname, '../../amostras/01-escala-do-maior.wav');
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav] });
  const c = await b.newContext({ permissions: ['microphone'], viewport: { width: 390, height: 844 }, acceptDownloads: true, hasTouch: true });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => localStorage.setItem('solfejo:ajustes', JSON.stringify({ detector: 'yin' })));
  await p.goto(process.env.URL_APP || 'http://localhost:4173/');
  await p.getByRole('button', { name: 'Gravar', exact: true }).click();
  await p.waitForTimeout(6500);
  await p.getByRole('button', { name: 'Parar gravação' }).click();
  await p.getByRole('button', { name: /Baixar/ }).waitFor();
  await p.getByRole('button', { name: 'Parar', exact: true }).click();
  // grade 1/16 com força 100% para a nota cair exatamente na grade
  const baixar = async () => {
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Baixar/ }).click()]);
    const f = path.resolve('/tmp', 'ed-' + Date.now() + '.mid');
    await dl.saveAs(f);
    return new Midi(fs.readFileSync(f)).tracks[0].notes.map((n) => ({ midi: n.midi, b: n.ticks / 480, d: n.durationTicks / 480 }));
  };
  const antes = await baixar();
  const cv = await p.locator('.pianoroll canvas').boundingBox();
  const compassos = Number(await p.locator('.loop .segmentado button.on').innerText());
  const total = compassos * 4;
  const lo = Math.min(...antes.map((n) => n.midi)) - 2;
  const hi = Math.max(...antes.map((n) => n.midi)) + 2;
  const linhas = Math.max(12, hi - lo + 1);
  const h = (260 - 22) / linhas;
  const ESQ = 54;
  const pos = (n) => ({ x: cv.x + ESQ + ((n.b + n.d * 0.3) / total) * (cv.width - ESQ), y: cv.y + 260 - (n.midi - lo + 1) * h + h / 2 });
  // 0) no modo Ver, tocar na nota não apaga
  let q = pos(antes[0]);
  await p.mouse.click(q.x, q.y);
  const emVer = await baixar();
  // 1) Apagar: toque apaga a 1ª nota
  await p.getByRole('radio', { name: /Apagar/ }).click();
  await p.mouse.click(q.x, q.y);
  await p.waitForTimeout(200);
  const depoisApagar = await baixar();
  // 2) desfazer
  await p.getByRole('button', { name: 'Desfazer', exact: true }).click();
  const depoisDesfazer = await baixar();
  // 3) Mover: arrastar a 2ª nota 2 semitons para cima
  await p.getByRole('radio', { name: /Mover/ }).click();
  q = pos(antes[1]);
  await p.mouse.move(q.x, q.y);
  await p.mouse.down();
  await p.mouse.move(q.x + 3, q.y - h, { steps: 4 });
  await p.mouse.move(q.x + 3, q.y - 2 * h, { steps: 4 });
  await p.mouse.up();
  const depoisMover = await baixar();
  // 3b) Desenhar: toque num espaço vazio (no topo, última batida) cria uma nota
  await p.getByRole('radio', { name: /Criar/ }).click();
  await p.mouse.click(cv.x + ESQ + ((total - 0.9) / total) * (cv.width - ESQ), cv.y + 22 + h / 2);
  const depoisDesenhar = await baixar();
  // 4) régua: trava o compasso 2
  await p.mouse.click(cv.x + ESQ + (4.5 / total) * (cv.width - ESQ), cv.y + 10);
  const trecho = await p.locator('.pr-barra .dica').innerText();
  await p.getByRole('button', { name: 'Soltar trecho' }).click();
  // 5) Selecionar as 2 primeiras notas com um retângulo e Duplicar
  await p.getByRole('radio', { name: /Selec/ }).click();
  const cv2 = await p.locator('.pianoroll canvas').boundingBox();
  const x0 = cv2.x + ESQ + 2, x1 = cv2.x + ESQ + ((antes[1].b + antes[1].d * 0.6) / total) * (cv2.width - ESQ);
  await p.mouse.move(x0, cv2.y + 24);
  await p.mouse.down();
  await p.mouse.move((x0 + x1) / 2, cv2.y + 130, { steps: 4 });
  await p.mouse.move(x1, cv2.y + 258, { steps: 4 });
  await p.mouse.up();
  const selTxt = await p.locator('.sel-barra .dica').innerText();
  await p.getByRole('button', { name: 'Duplicar' }).click();
  const depoisDuplicar = await baixar();
  // 6) Copiar + Colar no fim do compasso 1
  await p.getByRole('button', { name: 'Copiar' }).click();
  await p.getByRole('button', { name: 'Colar', exact: true }).click();
  const cv3 = await p.locator('.pianoroll canvas').boundingBox();
  await p.mouse.click(cv3.x + ESQ + ((total / 2 + 0.05) / total) * (cv3.width - ESQ), cv3.y + 120);
  const depoisColar = await baixar();
  // 7) Expandir
  await p.getByRole('button', { name: 'Expandir piano roll' }).click();
  const exp = await p.locator('.pianoroll-wrap.expandido canvas').boundingBox();
  await p.getByRole('button', { name: 'Mais zoom' }).click();
  await p.screenshot({ path: process.env.SHOT || '/tmp/ed.png' });
  await p.getByRole('button', { name: 'Recolher piano roll' }).click();
  const r = {
    antes: antes.length,
    emVer: emVer.length,
    depoisDesenhar: depoisMover.length + '→' + depoisDesenhar.length,
    depoisApagar: depoisApagar.length,
    depoisDesfazer: depoisDesfazer.length,
    nota2: [antes[1].midi, depoisMover.find((n) => Math.abs(n.b - antes[1].b) < 0.3)?.midi],
    trecho,
    selTxt,
    duplicar: depoisDesenhar.length + '→' + depoisDuplicar.length + '→' + depoisColar.length,
    altExpandido: exp && exp.height,
    errs,
  };
  console.log(JSON.stringify(r));
  await b.close();
  const ok = emVer.length === antes.length && depoisDesenhar.length === depoisMover.length + 1 && r.depoisApagar === r.antes - 1 && r.depoisDesfazer === r.antes && r.nota2[1] === r.nota2[0] + 2 && trecho.includes('compasso 2') && !errs.length && selTxt.startsWith('2 sel') && depoisDuplicar.length === depoisDesenhar.length + 2 && depoisColar.length === depoisDuplicar.length + 2 && exp && exp.height > 500;
  if (!ok) process.exit(1);
})();
