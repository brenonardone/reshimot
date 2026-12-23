/** Cliente mínimo da API REST do GitHub (conteúdo de arquivos e branches). */
import { base64ParaTexto } from './base64';

export interface Conexao {
  repo: string; // usuario/repositorio
  branch: string;
  token: string;
}

export type TipoErro = 'token' | 'permissao' | 'limite' | 'nao-encontrado' | 'rede' | 'conflito' | 'outro';

export class ErroGitHub extends Error {
  constructor(public tipo: TipoErro, public status: number, mensagem: string) {
    super(mensagem);
  }
}

const API = 'https://api.github.com';

async function erroDe(r: Response): Promise<ErroGitHub> {
  if (r.status === 401) return new ErroGitHub('token', 401, 'Token inválido ou expirado.');
  if (r.status === 403 || r.status === 429) {
    if (r.headers.get('x-ratelimit-remaining') === '0' || r.status === 429)
      return new ErroGitHub('limite', r.status, 'Limite de uso da API do GitHub atingido. Tento de novo mais tarde.');
    return new ErroGitHub('permissao', 403, 'O token não tem permissão de escrita neste repositório (Contents: Read and write).');
  }
  if (r.status === 404) return new ErroGitHub('nao-encontrado', 404, 'Repositório não encontrado ou o token não tem acesso a ele.');
  if (r.status === 409 || r.status === 422) {
    let msg = '';
    try {
      msg = (await r.clone().json()).message ?? '';
    } catch {
      /* corpo vazio */
    }
    return new ErroGitHub('conflito', r.status, msg || 'Versão desatualizada no GitHub.');
  }
  return new ErroGitHub('outro', r.status, `O GitHub respondeu com erro ${r.status}.`);
}

async function chamar(c: Conexao, caminho: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(API + caminho, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: accept,
        Authorization: `Bearer ${c.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new ErroGitHub('rede', 0, 'Sem conexão. Tento de novo depois.');
  }
  if (!r.ok) throw await erroDe(r);
  return r;
}

const caminhoArquivo = (c: Conexao, arquivo: string) =>
  `/repos/${c.repo}/contents/${arquivo.split('/').map(encodeURIComponent).join('/')}`;
const ref = (c: Conexao) => `?ref=${encodeURIComponent(c.branch)}`;

export async function infoRepo(c: Conexao): Promise<{ privado: boolean; padrao: string }> {
  const j = await (await chamar(c, `/repos/${c.repo}`)).json();
  return { privado: !!j.private, padrao: String(j.default_branch ?? 'main') };
}

/** Cria a branch a partir da branch padrão, se ainda não existir. */
export async function garantirBranch(c: Conexao, padrao: string): Promise<void> {
  try {
    await chamar(c, `/repos/${c.repo}/git/ref/heads/${encodeURIComponent(c.branch)}`);
    return;
  } catch (e) {
    if (!(e instanceof ErroGitHub) || e.tipo !== 'nao-encontrado') throw e;
  }
  let sha: string;
  try {
    const j = await (await chamar(c, `/repos/${c.repo}/git/ref/heads/${encodeURIComponent(padrao)}`)).json();
    sha = j.object.sha;
  } catch (e) {
    if (e instanceof ErroGitHub && e.tipo === 'nao-encontrado')
      throw new ErroGitHub('nao-encontrado', 404, 'O repositório está vazio: crie um primeiro arquivo (ex.: README) no GitHub.');
    throw e;
  }
  await chamar(c, `/repos/${c.repo}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${c.branch}`, sha }) });
}

/** Lê um arquivo de texto. null = não existe na branch. */
export async function lerTexto(c: Conexao, arquivo: string): Promise<{ sha: string; texto: string } | null> {
  let j: { sha: string; content?: string; encoding?: string; size?: number };
  try {
    j = await (await chamar(c, caminhoArquivo(c, arquivo) + ref(c))).json();
  } catch (e) {
    if (e instanceof ErroGitHub && e.tipo === 'nao-encontrado') return null;
    throw e;
  }
  // acima de 1 MB a API não traz o conteúdo: pede o arquivo cru
  if (!j.content || j.encoding !== 'base64') {
    const texto = await (await chamar(c, caminhoArquivo(c, arquivo) + ref(c), {}, 'application/vnd.github.raw')).text();
    return { sha: j.sha, texto };
  }
  return { sha: j.sha, texto: base64ParaTexto(j.content) };
}

export async function lerBinario(c: Conexao, arquivo: string): Promise<ArrayBuffer | null> {
  try {
    return await (await chamar(c, caminhoArquivo(c, arquivo) + ref(c), {}, 'application/vnd.github.raw')).arrayBuffer();
  } catch (e) {
    if (e instanceof ErroGitHub && e.tipo === 'nao-encontrado') return null;
    throw e;
  }
}

/** Cria ou atualiza um arquivo; devolve o novo sha. */
export async function gravar(c: Conexao, arquivo: string, base64: string, sha: string | null, mensagem: string): Promise<string> {
  const corpo = JSON.stringify({ message: mensagem, content: base64, branch: c.branch, ...(sha ? { sha } : {}) });
  const r = await chamar(c, caminhoArquivo(c, arquivo), { method: 'PUT', body: corpo, keepalive: corpo.length < 60000 });
  return (await r.json()).content.sha;
}
