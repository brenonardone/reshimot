import { useState } from 'preact/hooks';
import { set } from '../store/store';
import {
  conectar,
  desconectar,
  escolherVersao,
  exportarDados,
  importarBackup,
  restaurarCopia,
  sincronizar,
  sugerirRepo,
  useSync,
  type EstadoSync,
} from '../sync/sync';
import { baixarArquivo } from './acoes';
import { Ic } from './Icone';

const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'sem data';
const ideias = (n: number) => (n === 1 ? '1 ideia' : `${n} ideias`);

export function textoStatus(e: EstadoSync): string {
  switch (e.fase) {
    case 'em-dia':
      return e.ultimaSync ? `Em dia, última sincronização às ${hora(e.ultimaSync)}` : 'Em dia';
    case 'pendente':
      return 'Aguardando envio';
    case 'sincronizando':
      return 'Sincronizando…';
    case 'escolher':
      return 'Escolha qual versão manter';
    case 'erro':
      return e.erro ?? 'Erro na sincronização';
    default:
      return 'Desconectado';
  }
}

function Formulario() {
  const [repo, setRepo] = useState(sugerirRepo);
  const [branch, setBranch] = useState('dados');
  const [token, setToken] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const enviar = async (ev: Event) => {
    ev.preventDefault();
    setOcupado(true);
    setErro('');
    try {
      await conectar(repo, branch, token);
      setToken('');
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <form class="form-sync" onSubmit={enviar}>
      <p class="dica">
        Guarda as ideias num arquivo <span class="num">dados.json</span> de um repositório seu no GitHub. Assim nada se perde ao limpar o navegador
        ou trocar de aparelho.
      </p>
      <label class="campo">
        <span>Repositório</span>
        <input type="text" value={repo} onInput={(e) => setRepo(e.currentTarget.value)} placeholder="usuario/repositorio" autocapitalize="off" autocorrect="off" spellcheck={false} required />
      </label>
      <label class="campo">
        <span>Branch</span>
        <input type="text" value={branch} onInput={(e) => setBranch(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
        <small>Não use a branch que publica o site. Se não existir, é criada.</small>
      </label>
      <label class="campo">
        <span>Token de acesso</span>
        <input type="password" value={token} onInput={(e) => setToken(e.currentTarget.value)} autocomplete="off" placeholder="github_pat_…" required />
      </label>
      <details class="ajuda-token">
        <summary>Como criar o token</summary>
        <ol>
          <li>No github.com: Settings › Developer settings › Personal access tokens › Fine-grained tokens › Generate new token.</li>
          <li>Em “Repository access”, escolha “Only select repositories” e marque só este repositório.</li>
          <li>Em “Permissions › Repository permissions”, ponha “Contents” em “Read and write”.</li>
          <li>Gere, copie e cole aqui. O token fica só neste aparelho.</li>
        </ol>
      </details>
      {erro && (
        <p class="msg-erro" role="alert">
          {erro}
        </p>
      )}
      <button class="acao destaque" type="submit" disabled={ocupado}>
        {ocupado ? 'Conectando…' : 'Conectar'}
      </button>
    </form>
  );
}

function Escolha({ e }: { e: EstadoSync }) {
  if (!e.comparacao) return <p class="dica">Comparando as versões…</p>;
  const { local, remoto } = e.comparacao;
  return (
    <div class="escolha-sync" role="group" aria-label="Qual versão manter">
      <p>
        <b>Este aparelho e o GitHub têm dados diferentes.</b> Qual versão manter? A outra fica guardada em “Cópias de segurança”.
      </p>
      <dl class="medidas">
        <dt>Neste aparelho</dt>
        <dd>
          {ideias(local.ideias)}
          <small>{dataHora(local.quando)}</small>
        </dd>
        <dt>No GitHub</dt>
        <dd>
          {ideias(remoto.ideias)}
          <small>{dataHora(remoto.quando)}</small>
        </dd>
      </dl>
      <div class="acoes">
        <button class="acao" onClick={() => escolherVersao('github')}>
          Usar os do GitHub
        </button>
        <button class="acao" onClick={() => escolherVersao('local')}>
          Enviar os deste aparelho
        </button>
      </div>
    </div>
  );
}

function Copias() {
  const copias = useSync((e) => e.copias);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  if (!copias.length) return null;
  return (
    <details class="copias">
      <summary>
        Cópias de segurança <small class="num">{copias.length}</small>
      </summary>
      <p class="dica">Versões substituídas pela sincronização ou por uma importação. Restaurar guarda antes a versão atual.</p>
      <ul class="lista-copias">
        {copias.map((c) => (
          <li key={c.id}>
            <span>
              <b>
                {c.origem} · {ideias(c.dados.projetos.length)}
              </b>
              <small>
                {dataHora(c.quando)} · {c.motivo}
              </small>
            </span>
            {confirmar === c.id ? (
              <button class="acao" onClick={() => (setConfirmar(null), restaurarCopia(c.id))}>
                Confirmar
              </button>
            ) : (
              <button class="acao" onClick={() => setConfirmar(c.id)}>
                <Ic.historico size={16} />
                Restaurar
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

async function baixarBackup() {
  const b = await exportarDados();
  const nome = `reshimot-backup-${new Date().toISOString().slice(0, 10)}.json`;
  baixarArquivo(new File([JSON.stringify(b, null, 1)], nome, { type: 'application/json' }));
}

async function importar(ev: Event) {
  const input = ev.currentTarget as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  try {
    await importarBackup(await f.text());
    set({ aviso: 'Backup importado. A versão anterior ficou em “Cópias de segurança”.' });
  } catch (e) {
    set({ erro: `Não consegui importar: ${(e as Error).message}` });
  }
}

export function PainelSincronizacao() {
  const e = useSync((x) => x);
  const conectado = e.fase !== 'desconectado';
  return (
    <section class="painel" aria-labelledby="titulo-sync">
      <h2 id="titulo-sync">Sincronização</h2>
      {!conectado ? (
        <Formulario />
      ) : (
        <>
          <div class={`status-sync ${e.fase}`} role="status">
            <span class="ponto-status" aria-hidden="true" />
            <span>
              <b>{textoStatus(e)}</b>
              <small class="num">
                {e.repo} · {e.branch}
              </small>
            </span>
          </div>
          {!e.privado && (
            <p class="aviso-publico" role="note">
              Este repositório é <b>público</b>: qualquer pessoa pode ver suas ideias em github.com. Para mantê-las privadas, mude o repositório para
              privado ou use outro.
            </p>
          )}
          {e.fase === 'escolher' && <Escolha e={e} />}
          <div class="acoes">
            <button class="acao" disabled={e.fase === 'sincronizando' || e.fase === 'escolher'} onClick={() => sincronizar()}>
              <Ic.sincronizar size={16} />
              Sincronizar agora
            </button>
            <button class="acao" onClick={desconectar}>
              <Ic.semNuvem size={16} />
              Desconectar
            </button>
          </div>
        </>
      )}
      <Copias />
      <div class="acoes">
        <button class="acao" onClick={baixarBackup}>
          <Ic.baixar size={16} />
          Baixar backup
        </button>
        <label class="acao">
          <Ic.enviarArquivo size={16} />
          Importar backup
          <input type="file" accept="application/json,.json" class="sr-only" onChange={importar} />
        </label>
      </div>
    </section>
  );
}

/** Faixa discreta no Estúdio quando a sincronização falhou. */
export function FaixaSync() {
  const fase = useSync((x) => x.fase);
  const erro = useSync((x) => x.erro);
  if (fase !== 'erro') return null;
  return (
    <div class="faixa-sync" role="status">
      <Ic.semNuvem size={16} />
      <span>Sincronização falhou: {erro}</span>
      <button class="link" onClick={() => set({ tela: 'ajustes' })}>
        Ver ajustes
      </button>
    </div>
  );
}
