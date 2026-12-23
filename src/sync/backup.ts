/**
 * Formato do backup do Reshimot (exportar/importar arquivo e o dados.json do GitHub).
 * Leva as ideias (MIDI, camadas, tags) e as preferências que acompanham a pessoa.
 * Fica de fora o que é do aparelho (latência, detector, teste de precisão),
 * os áudios originais (vão em arquivos próprios, ver sync.ts) e o token.
 */
import { GROOVE_PADRAO, novoProjeto, type Ajustes, type Projeto } from '../store/model';

export const CHAVES_AJUSTES_SINCRONIZADAS = [
  'metronomo',
  'silencioso',
  'vibrar',
  'contagem',
  'autoDetectar',
  'instrumento',
  'fonte',
  'avisoFonesVisto',
  'sonsBateria',
  'tecnicasVoz',
] as const satisfies readonly (keyof Ajustes)[];

export type AjustesSincronizados = Partial<Pick<Ajustes, (typeof CHAVES_AJUSTES_SINCRONIZADAS)[number]>>;

export interface Backup {
  app: 'reshimot';
  versao: 1;
  exportadoEm: string;
  /** Data da última alteração (usado pela sincronização para resolver conflitos). */
  atualizadoEm?: string;
  projetos: Projeto[];
  ajustes: AjustesSincronizados;
}

export function ajustesSincronizados(a: Ajustes): AjustesSincronizados {
  const out: Record<string, unknown> = {};
  for (const k of CHAVES_AJUSTES_SINCRONIZADAS) if (a[k] !== undefined) out[k] = structuredClone(a[k]);
  return out as AjustesSincronizados;
}

export function montarBackup(projetos: Projeto[], ajustes: Ajustes): Backup {
  return {
    app: 'reshimot',
    versao: 1,
    exportadoEm: new Date().toISOString(),
    projetos: structuredClone(projetos),
    ajustes: ajustesSincronizados(ajustes),
  };
}

const ehObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Valida e completa um backup vindo de fora. Lança erro com mensagem em português. */
export function normalizarBackup(x: unknown): Backup {
  if (typeof x === 'string') {
    try {
      x = JSON.parse(x);
    } catch {
      throw new Error('O arquivo não é um JSON válido.');
    }
  }
  if (!ehObj(x)) throw new Error('Formato desconhecido.');
  if (x.app !== undefined && x.app !== 'reshimot') throw new Error('Este arquivo não é do Reshimot.');
  if (!Array.isArray(x.projetos)) throw new Error('Arquivo sem a lista de ideias ("projetos").');
  const projetos = x.projetos.map((p, i) => {
    if (!ehObj(p) || typeof p.id !== 'string' || !p.id) throw new Error(`Ideia ${i + 1} sem identificador.`);
    if (!Array.isArray(p.camadas)) throw new Error(`Ideia ${i + 1} sem camadas.`);
    if (p.bpm !== undefined && (typeof p.bpm !== 'number' || !isFinite(p.bpm))) throw new Error(`Ideia ${i + 1} com BPM inválido.`);
    for (const c of p.camadas) {
      if (!ehObj(c) || typeof c.id !== 'string' || !Array.isArray(c.notas)) throw new Error(`Ideia ${i + 1} tem uma camada inválida.`);
    }
    const base = novoProjeto();
    return {
      ...base,
      ...(p as Partial<Projeto>),
      groove: { ...GROOVE_PADRAO, ...(ehObj(p.groove) ? (p.groove as Partial<Projeto['groove']>) : {}) },
      tags: Array.isArray(p.tags) ? p.tags.filter((t): t is string => typeof t === 'string') : [],
      favorito: !!p.favorito,
    } as Projeto;
  });
  const ids = new Set<string>();
  for (const p of projetos) {
    if (ids.has(p.id)) throw new Error('Há ideias repetidas no arquivo.');
    ids.add(p.id);
  }
  const ajustes: Record<string, unknown> = {};
  if (ehObj(x.ajustes)) for (const k of CHAVES_AJUSTES_SINCRONIZADAS) if (k in x.ajustes) ajustes[k] = x.ajustes[k];
  return {
    app: 'reshimot',
    versao: 1,
    exportadoEm: typeof x.exportadoEm === 'string' ? x.exportadoEm : new Date().toISOString(),
    ...(typeof x.atualizadoEm === 'string' ? { atualizadoEm: x.atualizadoEm } : {}),
    projetos,
    ajustes: ajustes as AjustesSincronizados,
  };
}

/** JSON com chaves em ordem: compara o conteúdo, não a ordem dos campos. */
export function jsonEstavel(x: unknown): string {
  return JSON.stringify(x, (_k, v) => (ehObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
}

/** Os dois backups têm o mesmo conteúdo (ignora datas de exportação). */
export function mesmoConteudo(a: Backup, b: Backup): boolean {
  const chave = (x: Backup) => jsonEstavel({ p: [...x.projetos].sort((m, n) => (m.id < n.id ? -1 : 1)), a: x.ajustes });
  return chave(a) === chave(b);
}
