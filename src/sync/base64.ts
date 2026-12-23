/** Base64 de bytes/texto UTF-8 sem quebrar acentos (btoa sozinho só aceita Latin-1). */
export function bytesParaBase64(b: Uint8Array): string {
  let s = '';
  const PASSO = 0x8000;
  for (let i = 0; i < b.length; i += PASSO) s += String.fromCharCode(...b.subarray(i, i + PASSO));
  return btoa(s);
}

export function base64ParaBytes(b64: string): Uint8Array {
  const s = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export const textoParaBase64 = (t: string) => bytesParaBase64(new TextEncoder().encode(t));
export const base64ParaTexto = (b64: string) => new TextDecoder().decode(base64ParaBytes(b64));
