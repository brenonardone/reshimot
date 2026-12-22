// Abas Progressões e Arpejador: cifra livre, progressões, tocar, tom/inversão, arpejo, .mid e Estúdio.
// Uso: npm run build && npx vite preview --port 4173 &  node tests/e2e/harmonia.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { Midi } = require('@tonejs/midi');
const URL_APP = process.env.URL_APP || 'http://localhost:4173/';
const SHOT = process.env.SHOT_DIR || '/tmp';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, deviceScaleFactor: 1 });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.addInitScript(() => localStorage.setItem('solfejo:ajustes', JSON.stringify({ avisoFonesVisto: true, testeDispensado: true })));
  await p.goto(URL_APP);
  const r = {};
  const baixar = async (botao) => {
    const [dl] = await Promise.all([p.waitForEvent('download'), botao.click()]);
    const f = path.resolve('/tmp', 'h-' + Date.now() + '.mid');
    await dl.saveAs(f);
    return new Midi(fs.readFileSync(f));
  };

  // 1) Progressões: cifra digitada de forma livre
  await p.getByRole('button', { name: /Progressões/ }).click();
  await p.getByRole('textbox', { name: 'Acorde' }).fill('Eb7m 5+');
  r.notas = await p.locator('.notas-acorde').innerText();
  await p.locator('.cartao-prog').first().waitFor();
  r.cartoes = await p.locator('.cartao-prog').count();
  r.primeira = await p.locator('.cartao-prog').first().locator('.compassos-prog').innerText();
  await p.screenshot({ path: `${SHOT}/prog-topo.png` });
  // artista: progressões dele primeiro e o jeito de tocar (BPM) dele
  await p.getByRole('radio', { name: 'Miles Davis' }).click();
  await p.waitForFunction(() => document.querySelector('.cartao-prog .selo')?.textContent === 'Miles Davis', null, { timeout: 3000 }).catch(() => {});
  r.climaPrimeira = await p.locator('.cartao-prog .selo').first().innerText();
  r.bpmArtista = await p.getByRole('spinbutton', { name: 'BPM' }).inputValue();
  await p.screenshot({ path: `${SHOT}/prog-artista.png` });
  // tocar / tom / inversão
  const card = p.locator('.cartao-prog').first();
  await card.getByRole('button', { name: 'Tocar', exact: true }).click();
  await p.waitForTimeout(1500);
  r.agora = await card.locator('.compasso.agora').count();
  const tomAntes = await card.locator('.tom b').innerText();
  await card.getByRole('button', { name: 'Tom meio tom acima' }).click();
  r.tom = [tomAntes, await card.locator('.tom b').innerText()];
  await card.getByRole('button', { name: /Inversão/ }).click();
  r.inversao = await card.getByRole('button', { name: /Inversão/ }).innerText();
  await p.waitForTimeout(800);
  await card.locator('.compassos-prog').scrollIntoViewIfNeeded();
  await p.screenshot({ path: `${SHOT}/prog-card.png` });
  await card.getByRole('button', { name: 'Parar', exact: true }).click();
  const m1 = await baixar(card.getByRole('button', { name: '.mid' }));
  r.midProg = { faixas: m1.tracks.length, notas: m1.tracks[0].notes.length, bpm: Math.round(m1.header.tempos[0].bpm), marcadores: m1.header.meta.filter((x) => x.type === 'marker').map((x) => x.text) };
  // gerar outra
  const antes = await p.locator('.cartao-prog').first().locator('.compassos-prog').innerText();
  await p.getByRole('button', { name: /Gerar outra/ }).click();
  r.gerarOutraMudou = antes !== (await p.locator('.cartao-prog').first().locator('.compassos-prog').innerText());

  // 2) Arpejar a progressão
  await p.locator('.cartao-prog').first().getByRole('button', { name: /Arpejar/ }).click();
  await p.getByRole('radio', { name: '1-3-5-7' }).click();
  await p.getByRole('radio', { name: '1/16', exact: true }).click();
  await p.getByRole('button', { name: /Tocar em loop/ }).click();
  await p.waitForTimeout(1500);
  r.arpAgora = await p.locator('.compasso.agora').count();
  await p.getByRole('radio', { name: '3', exact: true }).click(); // muda oitavas tocando
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${SHOT}/arp.png`, fullPage: true });
  await p.getByRole('button', { name: 'Parar', exact: true }).click();
  const m2 = await baixar(p.getByRole('button', { name: 'Baixar .mid' }));
  r.midArp = { canais: m2.tracks.map((t) => t.channel), notas: m2.tracks.map((t) => t.notes.length) };

  // 3) Para o Estúdio
  await p.getByRole('button', { name: 'Levar ao Estúdio' }).click();
  await p.waitForTimeout(800);
  r.estudio = await p.locator('.camada .txt').allInnerTexts();
  const m3 = await baixar(p.getByRole('button', { name: /Baixar \.mid/ }));
  r.midEstudio = m3.tracks.map((t) => t.notes.length);
  await p.screenshot({ path: `${SHOT}/estudio-harmonia.png` });

  console.log(JSON.stringify({ ...r, errs }, null, 1));
  const ok =
    r.cartoes >= 6 && r.notas.includes('Ebm7(#5)') && r.notas.includes('Eb · Gb · B · Db') && r.climaPrimeira === 'Miles Davis' && r.bpmArtista === '132' && r.agora === 1 && r.tom[0] !== r.tom[1] &&
    r.midProg.faixas === 1 && r.midProg.bpm === 132 && r.midProg.marcadores.length >= 4 && r.gerarOutraMudou && r.arpAgora === 1 &&
    r.midArp.canais.join() === '0,1' && r.midArp.notas[1] === 64 && r.estudio.length === 2 && r.midEstudio[1] === r.midArp.notas[1] && !errs.length;
  await b.close();
  process.exit(ok ? 0 : 1);
})();
