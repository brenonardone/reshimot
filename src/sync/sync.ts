/**
 * Sincronização com um arquivo dados.json numa branch de um repositório do GitHub.
 *
 * Regras (nesta ordem de importância):
 *  - nunca perder a alteração local: sem rede ou com erro, ela fica pendente;
 *  - antes de substituir qualquer versão, a perdedora vira uma cópia local recuperável;
 *  - GitHub mudou e aqui não → aplica o GitHub; os dois mudaram → vence o "atualizadoEm" mais recente;
 *  - dados inválidos vindos do GitHub nunca sobrescrevem nada.
 * Os áudios originais vão em audios/<id>.wav (enviados uma vez, nunca mudam).
 * O token fica numa chave própria do localStorage e não entra em nenhum dado.
 */
import { useEffect, useState } from 'preact/hooks';
import { db } from '../store/db';
import { get, set, setAjustes, store } from '../store/store';
import { audiosDaCamada } from '../midi/tomadas';
import { emSilencio, ouvirAlteracoes } from './alteracoes';
import { bytesParaBase64, textoParaBase64 } from './base64';
import { mesmoConteudo, montarBackup, normalizarBackup, type Backup } from './backup';
import { ErroGitHub, garantirBranch, gravar, infoRepo, lerBinario, lerTexto, type Conexao } from './github';

const K_CONFIG = 'reshimot:sync';
const K_TOKEN = 'reshimot:sync:token';
const K_COPIAS = 'reshimot:sync:copias';
const K_AUDIOS = 'reshimot:sync:audios';
const ARQUIVO = 'dados.json';
const MAX_COPIAS = 8;

interface Config {
  repo: string;
  branch: string;
  privado: boolean;
  /** sha do dados.json na última sincronização bem-sucedida. */
  sha: string | null;
  pendente: boolean;
  /** Última alteração local (ISO). */
  alteradoEm: string | null;
  ultimaSync: string | null;
  /** Ao conectar, os dois lados tinham dados diferentes: espera a escolha da pessoa. */
  escolha?: boolean;
}

export interface Copia {
  id: string;
  quando: string;
  origem: 'Este aparelho' | 'GitHub';
  motivo: string;
  dados: Backup;
}

export type Fase = 'desconectado' | 'em-dia' | 'pendente' | 'sincronizando' | 'erro' | 'escolher';

export interface EstadoSync {
  fase: Fase;
  repo: string | null;
  branch: string | null;
  privado: boolean;
  ultimaSync: string | null;
  erro: string | null;
  /** Comparação mostrada quando é preciso escolher qual versão manter. */
  comparacao: { local: Resumo; remoto: Resumo } | null;
  /** Muda sempre que dados vindos de fora são aplicados (a Biblioteca recarrega). */
  versaoDados: number;
  copias: Copia[];
}
interface Resumo {
  ideias: number;
  quando: string | null;
}

// ── armazenamento local da configuração ──────────────────────────────
const ls = typeof localStorage !== 'undefined' ? localStorage : undefined;
function lerJson<T>(k: string, padrao: T): T {
  try {
    const v = ls?.getItem(k);
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
}
let config: Config | null = lerJson<Config | null>(K_CONFIG, null);
const salvarConfig = () => {
  try {
    if (config) ls?.setItem(K_CONFIG, JSON.stringify(config));
    else ls?.removeItem(K_CONFIG);
  } catch {
    /* modo privado */
  }
};
const token = () => ls?.getItem(K_TOKEN) ?? '';
const conexao = (): Conexao | null => (config && token() ? { repo: config.repo, branch: config.branch, token: token() } : null);

// ── estado observável (UI) ───────────────────────────────────────────
let estado: EstadoSync = {
  fase: conexao() ? (config!.escolha ? 'escolher' : config!.pendente ? 'pendente' : 'em-dia') : 'desconectado',
  repo: config?.repo ?? null,
  branch: config?.branch ?? null,
  privado: config?.privado ?? true,
  ultimaSync: config?.ultimaSync ?? null,
  erro: null,
  comparacao: null,
  versaoDados: 0,
  copias: lerJson<Copia[]>(K_COPIAS, []),
};
const ouvintes = new Set<(e: EstadoSync) => void>();
function mudar(p: Partial<EstadoSync>) {
  estado = { ...estado, ...p };
  for (const f of ouvintes) f(estado);
}
export const estadoSync = () => estado;
export function useSync<T>(sel: (e: EstadoSync) => T): T {
  const [v, setV] = useState(() => sel(estado));
  useEffect(() => {
    const f = (e: EstadoSync) => setV(() => sel(e));
    ouvintes.add(f);
    f(estado);
    return () => void ouvintes.delete(f);
  }, []);
  return v;
}
function faseOcioso(): Fase {
  if (!config) return 'desconectado';
  if (config.escolha) return 'escolher';
  return config.pendente ? 'pendente' : 'em-dia';
}

// ── dados locais ─────────────────────────────────────────────────────
export async function exportarDados(): Promise<Backup> {
  const projetos = await db.projetos.toArray();
  return montarBackup(projetos, get().ajustes);
}

/** Substitui as ideias e preferências deste aparelho pelas do backup (sem avisar alteração). */
export async function aplicarBackup(b: Backup): Promise<void> {
  await emSilencio(async () => {
    await db.transaction('rw', db.projetos, async () => {
      await db.projetos.clear();
      if (b.projetos.length) await db.projetos.bulkPut(structuredClone(b.projetos));
    });
    if (Object.keys(b.ajustes).length) setAjustes(structuredClone(b.ajustes));
  });
  // a ideia aberta no Estúdio acompanha a versão nova (se não estiver gravando)
  const e = get();
  if (e.salvo && e.fase === 'pronto') {
    const nova = b.projetos.find((p) => p.id === e.projeto.id);
    if (nova) store.setState({ projeto: structuredClone(nova), sujo: false });
    else store.setState({ salvo: false, sujo: true });
  }
  mudar({ versaoDados: estado.versaoDados + 1 });
  baixarAudiosFaltando(b).catch(() => {});
}

function resumo(b: Backup | null, quando?: string | null): Resumo {
  const ultima = Math.max(0, ...(b?.projetos ?? []).map((p) => p.atualizadoEm || 0));
  return { ideias: b?.projetos.length ?? 0, quando: quando ?? b?.atualizadoEm ?? (ultima ? new Date(ultima).toISOString() : null) };
}

// ── cópias de segurança ──────────────────────────────────────────────
export function guardarCopia(dados: Backup, origem: Copia['origem'], motivo: string): void {
  if (!dados.projetos.length && !Object.keys(dados.ajustes).length) return;
  let lista: Copia[] = [{ id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, quando: new Date().toISOString(), origem, motivo, dados }, ...estado.copias].slice(0, MAX_COPIAS);
  // sem espaço: descarta as mais antigas, mas mantém a nova
  while (lista.length) {
    try {
      ls?.setItem(K_COPIAS, JSON.stringify(lista));
      break;
    } catch {
      if (lista.length === 1) break;
      lista = lista.slice(0, -1);
    }
  }
  mudar({ copias: lista });
}

export async function restaurarCopia(id: string): Promise<void> {
  const c = estado.copias.find((x) => x.id === id);
  if (!c) return;
  guardarCopia(await exportarDados(), 'Este aparelho', 'Antes de restaurar uma cópia');
  await aplicarBackup(normalizarBackup(c.dados));
  marcarAlteracao();
  set({ aviso: 'Cópia restaurada.' });
}

/** Importar um arquivo de backup: guarda a versão atual antes. */
export async function importarBackup(texto: string): Promise<void> {
  const b = normalizarBackup(texto);
  guardarCopia(await exportarDados(), 'Este aparelho', 'Antes de importar um backup');
  await aplicarBackup(b);
  marcarAlteracao();
}

// ── alterações locais ────────────────────────────────────────────────
let geracao = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let timerRede: ReturnType<typeof setTimeout> | undefined;
const atraso = () => Number(ls?.getItem('reshimot:sync:atraso')) || 4000;

export function marcarAlteracao(): void {
  geracao++;
  if (!config) return;
  config.pendente = true;
  config.alteradoEm = new Date().toISOString();
  salvarConfig();
  if (estado.fase !== 'sincronizando' && estado.fase !== 'escolher') mudar({ fase: 'pendente', erro: null });
  clearTimeout(timer);
  timer = setTimeout(() => void sincronizar(), atraso());
}

// ── sincronização ────────────────────────────────────────────────────
interface Remoto {
  sha: string;
  dados: Backup;
}

async function lerRemoto(c: Conexao): Promise<Remoto | null> {
  const r = await lerTexto(c, ARQUIVO);
  if (!r) return null;
  try {
    return { sha: r.sha, dados: normalizarBackup(r.texto) };
  } catch (e) {
    throw new Error(`O dados.json do GitHub está inválido (${(e as Error).message}). Nada foi alterado.`);
  }
}

async function aplicarRemoto(r: Remoto): Promise<void> {
  const local = await exportarDados();
  if (!mesmoConteudo(local, r.dados)) {
    guardarCopia(local, 'Este aparelho', 'Substituída pela versão do GitHub');
    await aplicarBackup(r.dados);
  }
  config!.sha = r.sha;
  config!.alteradoEm = r.dados.atualizadoEm ?? config!.alteradoEm;
}

async function enviar(c: Conexao, sha: string | null): Promise<void> {
  const g = geracao;
  const dados: Backup = { ...(await exportarDados()), atualizadoEm: config!.alteradoEm ?? new Date().toISOString() };
  config!.sha = await gravar(c, ARQUIVO, textoParaBase64(JSON.stringify(dados, null, 1)), sha, `Reshimot: ${dados.projetos.length} ideias`);
  if (geracao === g) config!.pendente = false;
}

class Repetir extends Error {}

async function rodada(c: Conexao, tentativa: number): Promise<void> {
  const g0 = geracao;
  const remoto = await lerRemoto(c);
  if (geracao !== g0) throw new Repetir(); // houve alteração durante a leitura: decide de novo
  try {
    if (remoto && remoto.sha !== config!.sha) {
      if (!config!.pendente) return await aplicarRemoto(remoto);
      // os dois lados mudaram: vence o mais recente
      const tR = Date.parse(remoto.dados.atualizadoEm ?? '') || 0;
      const tL = Date.parse(config!.alteradoEm ?? '') || 0;
      if (tR > tL) {
        await aplicarRemoto(remoto);
        if (geracao === g0) config!.pendente = false;
        return;
      }
      guardarCopia(remoto.dados, 'GitHub', 'Substituída pela versão deste aparelho (mais recente)');
      return await enviar(c, remoto.sha);
    }
    if (config!.pendente || !remoto) await enviar(c, remoto?.sha ?? null);
  } catch (e) {
    if (e instanceof ErroGitHub && e.tipo === 'conflito' && tentativa === 0) return rodada(c, 1);
    throw e;
  }
}

let rodando: Promise<void> | null = null;
let deNovo = false;

export function sincronizar(): Promise<void> {
  if (rodando) {
    deNovo = true;
    return rodando;
  }
  rodando = (async () => {
    do {
      deNovo = false;
      await umaVez();
    } while (deNovo && config && !config.escolha);
  })().finally(() => (rodando = null));
  return rodando;
}

async function umaVez(): Promise<void> {
  const c = conexao();
  if (!c || !config) return;
  clearTimeout(timer);
  clearTimeout(timerRede);
  if (config.escolha) return prepararEscolha(c);
  mudar({ fase: 'sincronizando', erro: null });
  try {
    for (let i = 0; ; i++) {
      try {
        await rodada(c, 0);
        break;
      } catch (e) {
        if (!(e instanceof Repetir) || i >= 3) throw e;
      }
    }
    config.ultimaSync = new Date().toISOString();
    salvarConfig();
    mudar({ fase: faseOcioso(), ultimaSync: config.ultimaSync, erro: null });
    enviarAudios(c).catch(() => {});
  } catch (e) {
    salvarConfig();
    const msg = e instanceof Error ? e.message : String(e);
    mudar({ fase: 'erro', erro: msg });
    // sem rede ou limite da API: tenta de novo sozinho
    if (e instanceof ErroGitHub && (e.tipo === 'rede' || e.tipo === 'limite')) timerRede = setTimeout(() => void sincronizar(), 30000);
  }
}

// ── conectar / escolher / desconectar ─────────────────────────────────
let remotoEscolha: Remoto | null = null;

async function prepararEscolha(c: Conexao) {
  try {
    const remoto = await lerRemoto(c);
    if (!remoto) {
      // o arquivo sumiu do GitHub: envia o deste aparelho
      config!.escolha = false;
      config!.pendente = true;
      salvarConfig();
      deNovo = true;
      return;
    }
    remotoEscolha = remoto;
    const local = await exportarDados();
    mudar({ fase: 'escolher', erro: null, comparacao: { local: resumo(local, config!.alteradoEm), remoto: resumo(remoto.dados) } });
  } catch (e) {
    mudar({ fase: 'erro', erro: (e as Error).message });
  }
}

export function sugerirRepo(): string {
  if (typeof location === 'undefined') return '';
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  const pasta = location.pathname.split('/').filter(Boolean)[0];
  return m && pasta ? `${m[1]}/${pasta}` : '';
}

export async function conectar(repo: string, branch: string, tk: string): Promise<void> {
  repo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
  branch = branch.trim() || 'dados';
  tk = tk.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Use o formato usuario/repositorio.');
  if (!tk) throw new Error('Cole o token de acesso.');
  const c: Conexao = { repo, branch, token: tk };
  const info = await infoRepo(c);
  if (branch === info.padrao)
    throw new Error(`"${branch}" é a branch padrão do repositório (a que publica o site). Use outra, como "dados".`);
  await garantirBranch(c, info.padrao);
  const remoto = await lerRemoto(c);
  const local = await exportarDados();

  ls?.setItem(K_TOKEN, tk);
  config = { repo, branch, privado: info.privado, sha: null, pendente: false, alteradoEm: null, ultimaSync: null };
  salvarConfig();
  mudar({ repo, branch, privado: info.privado, erro: null, comparacao: null });

  if (!remoto) {
    config.pendente = true;
    config.alteradoEm = new Date().toISOString();
  } else if (!local.projetos.length) {
    await aplicarRemoto(remoto); // aparelho vazio: recupera tudo
  } else if (mesmoConteudo(local, remoto.dados)) {
    config.sha = remoto.sha;
    config.alteradoEm = remoto.dados.atualizadoEm ?? null;
  } else {
    config.escolha = true;
  }
  salvarConfig();
  await sincronizar();
}

/** Resposta à pergunta "qual versão manter?". */
export async function escolherVersao(qual: 'github' | 'local'): Promise<void> {
  const c = conexao();
  if (!c || !config) return;
  mudar({ fase: 'sincronizando', comparacao: null });
  try {
    const remoto = (await lerRemoto(c)) ?? remotoEscolha;
    const local = await exportarDados();
    if (qual === 'github' && remoto) {
      guardarCopia(local, 'Este aparelho', 'Trocada pela versão do GitHub (ao conectar)');
      await aplicarBackup(remoto.dados);
      config.sha = remoto.sha;
      config.pendente = false;
      config.alteradoEm = remoto.dados.atualizadoEm ?? null;
    } else {
      if (remoto) guardarCopia(remoto.dados, 'GitHub', 'Trocada pela versão deste aparelho (ao conectar)');
      config.sha = remoto?.sha ?? null;
      config.pendente = true;
      config.alteradoEm = new Date().toISOString();
    }
    config.escolha = false;
    remotoEscolha = null;
    salvarConfig();
  } catch (e) {
    mudar({ fase: 'erro', erro: (e as Error).message });
    return;
  }
  await sincronizar();
}

export function desconectar(): void {
  clearTimeout(timer);
  clearTimeout(timerRede);
  ls?.removeItem(K_TOKEN);
  config = null;
  salvarConfig();
  mudar({ fase: 'desconectado', repo: null, branch: null, erro: null, comparacao: null, ultimaSync: null });
}

// ── áudios originais (audios/<id>.wav) ────────────────────────────────
function audiosUsados(b: Backup): string[] {
  return [...new Set(b.projetos.flatMap((p) => p.camadas.flatMap(audiosDaCamada)))];
}

async function enviarAudios(c: Conexao): Promise<void> {
  const chave = `${K_AUDIOS}:${c.repo}#${c.branch}`;
  const enviados = new Set(lerJson<string[]>(chave, []));
  const faltam = audiosUsados(await exportarDados()).filter((id) => !enviados.has(id));
  for (const id of faltam.slice(0, 6)) {
    const a = await db.audios.get(id);
    if (!a) continue;
    try {
      await gravar(c, `audios/${id}.wav`, bytesParaBase64(new Uint8Array(await a.wav.arrayBuffer())), null, `Reshimot: áudio ${id}`);
    } catch (e) {
      // 422 = já existe (enviado por outro aparelho)
      if (!(e instanceof ErroGitHub && e.tipo === 'conflito')) return;
    }
    enviados.add(id);
    try {
      ls?.setItem(chave, JSON.stringify([...enviados]));
    } catch {
      /* sem espaço: reenviar depois só gera 422 */
    }
  }
  if (faltam.length > 6) setTimeout(() => void enviarAudios(c).catch(() => {}), 1000);
}

async function baixarAudiosFaltando(b: Backup): Promise<void> {
  const c = conexao();
  if (!c) return;
  const ids = audiosUsados(b);
  const tem = await db.audios.bulkGet(ids);
  for (let i = 0; i < ids.length; i++) {
    if (tem[i]) continue;
    const buf = await lerBinario(c, `audios/${ids[i]}.wav`);
    if (buf) await emSilencio(() => db.audios.put({ id: ids[i], wav: new Blob([buf], { type: 'audio/wav' }) }).then(() => {}));
  }
}

// ── quando sincronizar ────────────────────────────────────────────────
let iniciado = false;
export function iniciarSync(): void {
  if (iniciado || typeof window === 'undefined') return;
  iniciado = true;
  ouvirAlteracoes(marcarAlteracao);
  if (conexao()) void sincronizar();
  document.addEventListener('visibilitychange', () => {
    if (!conexao()) return;
    if (document.visibilityState === 'visible') void sincronizar();
    else if (config?.pendente) void sincronizar(); // envia o pendente ao sair
  });
  window.addEventListener('pagehide', () => {
    if (conexao() && config?.pendente) void sincronizar();
  });
  window.addEventListener('online', () => {
    if (conexao()) void sincronizar();
  });
}
