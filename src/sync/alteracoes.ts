/**
 * Aviso de "os dados mudaram", sem dependências (evita importações circulares).
 * O banco (Dexie) e os ajustes chamam notificarAlteracao(); a sincronização escuta.
 * Enquanto a própria sincronização grava dados vindos do GitHub, os avisos ficam em silêncio.
 */
type Ouvinte = () => void;
const ouvintes = new Set<Ouvinte>();
let silencio = 0;

export function notificarAlteracao(): void {
  if (silencio > 0) return;
  for (const f of ouvintes) f();
}

export function ouvirAlteracoes(f: Ouvinte): () => void {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

/** Executa sem gerar avisos de alteração (aplicar dados vindos de fora). */
export async function emSilencio<T>(fn: () => Promise<T>): Promise<T> {
  silencio++;
  try {
    return await fn();
  } finally {
    silencio--;
  }
}
