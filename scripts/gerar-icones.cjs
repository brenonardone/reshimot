// Gera os PNGs do PWA a partir de public/icon.svg usando o Chromium do Playwright.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const svg = fs.readFileSync(path.resolve(__dirname, '../public/icon.svg'), 'utf8');
  const b = await chromium.launch();
  const p = await b.newPage();
  const gerar = async (nome, tam, pad) => {
    await p.setViewportSize({ width: tam, height: tam });
    await p.setContent(`<body style="margin:0;background:#0f1115"><div style="width:${tam}px;height:${tam}px;display:grid;place-items:center">
      <div style="width:${tam - 2 * pad}px;height:${tam - 2 * pad}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></div></body>`);
    await p.screenshot({ path: path.resolve(__dirname, '../public', nome) });
  };
  await gerar('icon-192.png', 192, 0);
  await gerar('icon-512.png', 512, 0);
  await gerar('icon-maskable-512.png', 512, 60);
  await gerar('apple-touch-icon.png', 180, 0);
  await b.close();
})();
