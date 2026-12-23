// Sincronização com o GitHub, com a API simulada (page.route). Cada "aparelho" é um contexto separado.
// Uso: npm run build && npx vite preview --port 4173 &  node tests/e2e/sync.cjs
const { chromium } = require('playwright');
const crypto = require('crypto');
const URL_APP = process.env.URL_APP || 'http://localhost:4173/';
const SHOT = process.env.SHOT_DIR || '/tmp';
const TOKEN = 'github_pat_TOKEN_SECRETO_123';

// ── GitHub de mentira ─────────────────────────────────────────────────
const gh = {
  repos: {
    'eu/ideias': { private: true, default: 'main', refs: { main: 'c0' }, files: {} },
    'eu/publico': { private: false, default: 'main', refs: { main: 'c1' }, files: {} },
  },
  offline: false,
  conflitoUmaVez: false,
  log: [], // { metodo, caminho, corpo }
};
const novoSha = () => crypto.randomBytes(8).toString('hex');
const arquivo = (repo, branch, p) => (gh.repos[repo].files[branch] ?? {})[p];
const dados = (repo = 'eu/ideias', branch = 'dados') => {
  const f = arquivo(repo, branch, 'dados.json');
  return f ? JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')) : null;
};

async function rota(route) {
  const req = route.request();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (gh.offline) return route.abort('internetdisconnected');
  const u = new URL(req.url());
  const corpo = req.postData();
  gh.log.push({ metodo: req.method(), caminho: u.pathname + u.search, corpo, auth: req.headers()['authorization'] });
  const json = (status, obj, extra = {}) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...extra }, body: JSON.stringify(obj) });
  if (req.headers()['authorization'] !== `Bearer ${TOKEN}`) return json(401, { message: 'Bad credentials' });
  const m = u.pathname.match(/^\/repos\/([^/]+\/[^/]+)(\/.*)?$/);
  const repo = m && gh.repos[m[1]];
  if (!repo) return json(404, { message: 'Not Found' });
  const resto = decodeURIComponent(m[2] ?? '');
  if (!resto) return json(200, { private: repo.private, default_branch: repo.default });
  let r;
  if ((r = resto.match(/^\/git\/ref\/heads\/(.+)$/))) return repo.refs[r[1]] ? json(200, { object: { sha: repo.refs[r[1]] } }) : json(404, { message: 'Not Found' });
  if (resto === '/git/refs' && req.method() === 'POST') {
    const b = JSON.parse(corpo);
    repo.refs[b.ref.replace('refs/heads/', '')] = b.sha;
    return json(201, {});
  }
  if ((r = resto.match(/^\/contents\/(.+)$/))) {
    const p = r[1];
    if (req.method() === 'GET') {
      const branch = u.searchParams.get('ref');
      if (!repo.refs[branch]) return json(404, { message: 'No commit found for the ref' });
      const f = (repo.files[branch] ?? {})[p];
      if (!f) return json(404, { message: 'Not Found' });
      if ((req.headers()['accept'] ?? '').includes('raw')) return route.fulfill({ status: 200, headers: cors, body: Buffer.from(f.content, 'base64') });
      return json(200, { sha: f.sha, encoding: 'base64', content: f.content.replace(/(.{60})/g, '$1\n') });
    }
    if (req.method() === 'PUT') {
      const b = JSON.parse(corpo);
      if (!repo.refs[b.branch]) return json(404, { message: 'Branch not found' });
      const pasta = (repo.files[b.branch] ??= {});
      const atual = pasta[p];
      if (gh.conflitoUmaVez && p === 'dados.json') {
        gh.conflitoUmaVez = false;
        return json(409, { message: 'is at x but expected y' });
      }
      if (atual && !b.sha) return json(422, { message: '"sha" wasn\'t supplied.' });
      if (atual && b.sha !== atual.sha) return json(409, { message: 'does not match' });
      if (!atual && b.sha) return json(409, { message: 'does not match' });
      pasta[p] = { sha: novoSha(), content: b.content };
      return json(atual ? 200 : 201, { content: { sha: pasta[p].sha } });
    }
  }
  return json(404, { message: 'Not Found' });
}

// ── ajudantes ─────────────────────────────────────────────────────────
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function aparelho(b, nome) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await c.route('https://api.github.com/**', rota);
  const p = await c.newPage();
  p.erros = [];
  p.nome = nome;
  p.on('pageerror', (e) => p.erros.push(String(e)));
  p.on('dialog', (d) => d.accept()); // "ideia não salva, descartar?"
  await p.addInitScript(() => {
    localStorage.setItem('reshimot:sync:atraso', '300');
    if (!localStorage.getItem('solfejo:ajustes')) localStorage.setItem('solfejo:ajustes', JSON.stringify({ avisoFonesVisto: true, testeDispensado: true }));
  });
  await p.goto(URL_APP);
  return p;
}
async function criarIdeia(p, acorde) {
  await p.getByRole('button', { name: 'Progressões', exact: true }).click();
  await p.getByRole('textbox', { name: 'Acorde' }).fill(acorde);
  await p.locator('.cartao-prog').first().getByRole('button', { name: 'Estúdio' }).click();
  await p.waitForTimeout(300);
}
async function irAjustes(p) {
  await p.getByRole('button', { name: 'Ajustes', exact: true }).click();
}
async function conectar(p, { repo = 'eu/ideias', branch = 'dados', token = TOKEN } = {}) {
  await irAjustes(p);
  await p.getByLabel('Repositório').fill(repo);
  await p.getByLabel('Branch').fill(branch);
  await p.getByLabel('Token de acesso').fill(token);
  await p.getByRole('button', { name: 'Conectar' }).click();
}
const status = (p) => p.locator('.status-sync b').innerText().catch(() => '');
async function esperarStatus(p, re, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (re.test(await status(p))) return true;
    await esperar(100);
  }
  throw new Error(`${p.nome}: status "${await status(p)}" não casou com ${re}`);
}
async function nIdeiasLocal(p) {
  return p.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('solfejo');
        r.onupgradeneeded = () => r.transaction.abort(); // ainda não existe: não cria
        r.onerror = () => res(0);
        r.onsuccess = () => {
          if (!r.result.objectStoreNames.contains('projetos')) return res(0);
          const t = r.result.transaction('projetos').objectStore('projetos').count();
          t.onsuccess = () => res(t.result);
          r.result.close();
        };
      })
  );
}
async function esperarRemoto(n, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (dados()?.projetos.length === n) return;
    await esperar(100);
  }
  throw new Error(`GitHub com ${dados()?.projetos.length} ideias, esperado ${n}`);
}
const ok = (cond, msg) => {
  if (!cond) throw new Error('FALHOU: ' + msg);
  console.log('ok -', msg);
};

(async () => {
  const b = await chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--use-file-for-fake-audio-capture=' + require('path').resolve(__dirname, '../../amostras/01-escala-do-maior.wav'),
    ],
  });
  const A = await aparelho(b, 'A');

  // 1) conectar com o GitHub vazio: cria a branch e envia os dados locais
  await conectar(A);
  await esperarStatus(A, /Em dia/);
  ok(gh.repos['eu/ideias'].refs.dados === 'c0', 'branch "dados" criada a partir da padrão');
  ok(dados()?.app === 'reshimot' && dados().projetos.length === 0 && !!dados().atualizadoEm, 'dados.json criado no GitHub');
  ok(!(await A.locator('.aviso-publico').count()), 'repositório privado: sem aviso de público');

  // 2) envio automático depois de uma alteração
  await criarIdeia(A, 'Dm7');
  await esperarRemoto(1);
  ok(true, 'alteração enviada sozinha (debounce)');
  await irAjustes(A);
  await esperarStatus(A, /Em dia, última sincronização às \d\d:\d\d/);

  // 3) outro aparelho, vazio, recupera tudo ao conectar
  const B = await aparelho(b, 'B');
  await conectar(B);
  await esperarStatus(B, /Em dia/);
  ok((await nIdeiasLocal(B)) === 1, 'aparelho vazio recupera as ideias do GitHub');

  // 4) mudança vinda de outro aparelho
  await criarIdeia(B, 'G7');
  await esperarRemoto(2);
  await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await esperarStatus(A, /Em dia/);
  await esperar(300);
  ok((await nIdeiasLocal(A)) === 2, 'A recebe a ideia criada em B (ao voltar para o app)');
  await A.getByRole('button', { name: 'Biblioteca', exact: true }).click();
  await A.locator('.ideia').nth(1).waitFor({ timeout: 3000 }).catch(() => {});
  ok((await A.locator('.ideia').count()) === 2, 'a Biblioteca mostra as 2 ideias');

  // 5) limpar o navegador e recuperar tudo conectando de novo
  await A.evaluate(async () => {
    localStorage.clear();
    await new Promise((r) => {
      const d = indexedDB.deleteDatabase('solfejo');
      d.onsuccess = d.onerror = d.onblocked = r;
    });
  });
  await A.reload();
  const A2 = A;
  A2.nome = 'A2';
  ok((await nIdeiasLocal(A2)) === 0, 'navegador limpo: nenhuma ideia local');
  await conectar(A2);
  await esperarStatus(A2, /Em dia/);
  ok((await nIdeiasLocal(A2)) === 2, 'tudo recuperado ao conectar de novo');

  // 6) os dois lados têm dados diferentes: pergunta qual manter
  const C = await aparelho(b, 'C');
  await criarIdeia(C, 'Am7');
  await conectar(C);
  await C.getByText('Este aparelho e o GitHub têm dados diferentes').waitFor({ timeout: 8000 });
  await C.screenshot({ path: `${SHOT}/sync-escolha.png`, fullPage: true });
  ok(dados().projetos.length === 2, 'nada é enviado antes da escolha');
  await C.getByRole('button', { name: 'Usar os do GitHub' }).click();
  await esperarStatus(C, /Em dia/);
  ok((await nIdeiasLocal(C)) === 2, '"Usar os do GitHub" aplica a versão remota');
  await C.getByText('Cópias de segurança').click();
  ok(/Este aparelho · 1 ideia/.test(await C.locator('.lista-copias').innerText()), 'a versão local perdedora ficou numa cópia recuperável');
  // restaurar a cópia volta a ideia local e envia
  await C.getByRole('button', { name: 'Restaurar' }).first().click();
  await C.getByRole('button', { name: 'Confirmar' }).click();
  await esperarRemoto(1);
  ok(dados().projetos[0].nome.length > 0 && (await nIdeiasLocal(C)) === 1, 'restaurar a cópia aplica e sincroniza');
  // devolve o estado anterior para os próximos passos
  await C.getByRole('button', { name: 'Restaurar' }).first().click();
  await C.getByRole('button', { name: 'Confirmar' }).click();
  await esperarRemoto(2);

  // 7) falha de rede: fica pendente, avisa no Estúdio e reenvia quando a internet volta
  await A2.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await esperarStatus(A2, /Em dia/);
  gh.offline = true;
  await criarIdeia(A2, 'Cmaj7');
  await A2.locator('.faixa-sync').waitFor({ timeout: 8000 });
  ok(/Sem conexão/.test(await A2.locator('.faixa-sync').innerText()), 'sem rede: faixa no Estúdio com o erro');
  await A2.screenshot({ path: `${SHOT}/sync-faixa.png` });
  ok(JSON.parse(await A2.evaluate(() => localStorage.getItem('reshimot:sync'))).pendente === true, 'alteração guardada como pendente');
  gh.offline = false;
  await A2.evaluate(() => window.dispatchEvent(new Event('online')));
  await esperarRemoto(3);
  ok(true, 'reenviada quando a internet volta');

  // 8) conflito: os dois lados mudaram; vence o mais recente
  await B.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await esperar(800);
  ok((await nIdeiasLocal(B)) === 3, 'B em dia antes do conflito');
  gh.offline = true;
  await criarIdeia(B, 'F7'); // B muda primeiro (fica pendente, sem rede)
  await esperar(400);
  gh.offline = false;
  await criarIdeia(A2, 'Bb7'); // A2 muda depois e envia
  await esperarRemoto(4);
  // B volta: o GitHub é mais recente → aplica o GitHub e guarda a de B em cópia
  await B.evaluate(() => window.dispatchEvent(new Event('online')));
  await esperar(1500);
  const nomesB = await B.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('solfejo');
        r.onsuccess = () => {
          const t = r.result.transaction('projetos').objectStore('projetos').getAll();
          t.onsuccess = () => res(t.result.map((x) => x.nome));
        };
      })
  );
  ok(nomesB.length === 4 && nomesB.some((n) => /Bb7/.test(n)) && !nomesB.some((n) => /F7/.test(n)), 'conflito: a versão mais recente (GitHub) vence');
  await irAjustes(B);
  await B.getByText('Cópias de segurança').click();
  ok(/Este aparelho · 4 ideias/.test(await B.locator('.lista-copias').innerText()), 'a versão de B (com F7) ficou guardada em cópia');
  // agora o contrário: o GitHub muda primeiro, a alteração local é mais recente
  await criarIdeia(A2, 'E7');
  await esperarRemoto(5);
  gh.offline = true;
  await criarIdeia(B, 'A7'); // B: 4 + A7 = 5, mais recente que o E7 de A2
  await esperar(400);
  gh.offline = false;
  await B.evaluate(() => window.dispatchEvent(new Event('online')));
  await esperar(1500);
  const nomesRemoto = dados().projetos.map((x) => x.nome);
  ok(nomesRemoto.some((n) => /A7/.test(n)) && !nomesRemoto.some((n) => /E7/.test(n)), 'conflito: a alteração local mais recente vence e é enviada');
  await irAjustes(B);
  await B.getByText('Cópias de segurança').click().catch(() => {});
  ok(/GitHub · 5 ideias/.test(await B.locator('.lista-copias').innerText()), 'a versão do GitHub perdedora ficou em cópia');

  // 9) 409 no envio: busca de novo e repete uma vez
  gh.conflitoUmaVez = true;
  await criarIdeia(B, 'D7');
  await esperarRemoto(6);
  ok(true, '409: busca de novo e repete');

  // 10) dados inválidos no GitHub não sobrescrevem nada
  const f = arquivo('eu/ideias', 'dados', 'dados.json');
  const guardado = f.content;
  f.content = Buffer.from('{"app":"reshimot","projetos":[{"nome":"sem id"}]}').toString('base64');
  f.sha = novoSha();
  await irAjustes(B);
  await B.getByRole('button', { name: 'Sincronizar agora' }).click();
  await esperarStatus(B, /inválido/);
  ok((await nIdeiasLocal(B)) === 6, 'JSON inválido no GitHub: erro e nada local alterado');
  f.content = guardado;
  f.sha = novoSha();

  // 11) token errado, branch padrão recusada, repositório público
  const D = await aparelho(b, 'D');
  await conectar(D, { token: 'errado' });
  await D.getByText('Token inválido ou expirado.').waitFor({ timeout: 5000 });
  ok(true, 'token errado: mensagem clara');
  await conectar(D, { branch: 'main' });
  await D.getByText(/branch padrão do repositório/).waitFor({ timeout: 5000 });
  ok(!gh.log.some((l) => l.metodo === 'PUT' && /\/contents\/dados\.json/.test(l.caminho) && l.corpo.includes('"branch":"main"')), 'nada gravado na branch padrão');
  await conectar(D, { repo: 'eu/inexistente' });
  await D.getByText(/Repositório não encontrado/).waitFor({ timeout: 5000 });
  ok(true, 'repositório inexistente: mensagem clara');
  await conectar(D, { repo: 'eu/publico' });
  await esperarStatus(D, /Em dia/);
  ok(/público/.test(await D.locator('.aviso-publico').innerText()), 'repositório público: aviso visível');
  await D.screenshot({ path: `${SHOT}/sync-ajustes.png`, fullPage: true });

  // 12) o token não aparece em nenhum dado salvo ou enviado
  for (const p of [A2, B, C, D]) {
    const vazou = await p.evaluate(async (tk) => {
      const ls = Object.keys(localStorage).filter((k) => k !== 'reshimot:sync:token' && (localStorage.getItem(k) ?? '').includes(tk));
      const idb = await new Promise((res) => {
        const r = indexedDB.open('solfejo');
        r.onsuccess = () => {
          const t = r.result.transaction('projetos').objectStore('projetos').getAll();
          t.onsuccess = () => res(JSON.stringify(t.result).includes(tk));
        };
      });
      return { ls, idb };
    }, TOKEN);
    ok(!vazou.ls.length && !vazou.idb, `${p.nome}: token fora do localStorage (exceto a chave dele) e do IndexedDB`);
  }
  const corpos = gh.log.filter((l) => l.corpo).map((l) => l.corpo + Buffer.from(JSON.parse(l.corpo).content ?? '', 'base64').toString('utf8'));
  ok(corpos.length > 5 && !corpos.some((c) => c.includes(TOKEN)), 'token fora de tudo o que foi enviado ao GitHub');
  ok(!JSON.stringify(dados()).includes(TOKEN), 'token fora do dados.json');

  // 13) áudio original: vai em audios/<id>.wav e volta num aparelho novo
  const E = await aparelho(b, 'E');
  await conectar(E, { repo: 'eu/publico' });
  await esperarStatus(E, /Em dia/);
  await E.getByRole('button', { name: 'Estúdio', exact: true }).click();
  await E.getByRole('button', { name: 'Gravar', exact: true }).click();
  await E.waitForTimeout(5500);
  await E.getByRole('button', { name: 'Parar gravação' }).click();
  await E.getByRole('button', { name: 'Baixar .mid' }).waitFor({ timeout: 30000 });
  await E.getByRole('button', { name: 'Salvar' }).click();
  const t0 = Date.now();
  const wavs = () => Object.keys(gh.repos['eu/publico'].files.dados ?? {}).filter((k) => k.startsWith('audios/'));
  while (!wavs().length && Date.now() - t0 < 10000) await esperar(200);
  ok(wavs().length === 1, 'áudio original enviado como audios/<id>.wav');
  const F = await aparelho(b, 'F');
  await conectar(F, { repo: 'eu/publico' });
  await esperarStatus(F, /Em dia/);
  await esperar(1000);
  const nAudios = await F.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('solfejo');
        r.onsuccess = () => {
          const t = r.result.transaction('audios').objectStore('audios').count();
          t.onsuccess = () => res(t.result);
        };
      })
  );
  ok(nAudios === 1, 'aparelho novo baixa o áudio original');
  await F.getByRole('button', { name: 'Biblioteca', exact: true }).click();
  await F.locator('.ideia-corpo').first().click();
  await F.locator('.camada').first().waitFor();
  ok(await F.getByRole('button', { name: /Ouvir voz|Voz ligada/ }).isEnabled(), '"Ouvir voz" funciona com o áudio recuperado');

  const erros = [A2, B, C, D, E, F].flatMap((p) => p.erros);
  ok(!erros.length, 'sem erros de JavaScript: ' + erros.join(' | '));
  await b.close();
  console.log('TUDO OK');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
