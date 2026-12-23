import { describe, expect, it } from 'vitest';
import { base64ParaTexto, textoParaBase64, bytesParaBase64, base64ParaBytes } from '../src/sync/base64';
import { mesmoConteudo, montarBackup, normalizarBackup } from '../src/sync/backup';
import { novoProjeto, type Ajustes } from '../src/store/model';

const ajustes = { metronomo: true, latenciaMs: 176, detector: 'yin', instrumento: 'baixo', sonsBateria: {}, tecnicasVoz: { limiares: {}, aprendidas: {} } } as unknown as Ajustes;

describe('Base64 UTF-8', () => {
  it('não quebra acentos nem emoji', () => {
    const t = 'Canção de ninar · refrão ♭♯ 🎵';
    expect(base64ParaTexto(textoParaBase64(t))).toBe(t);
  });
  it('aceita quebras de linha (formato da API do GitHub)', () => {
    const b = textoParaBase64('olá mundo, ação');
    expect(base64ParaTexto(b.slice(0, 6) + '\n' + b.slice(6))).toBe('olá mundo, ação');
  });
  it('binário grande', () => {
    const b = new Uint8Array(200000).map((_, i) => (i * 7) & 255);
    expect(base64ParaBytes(bytesParaBase64(b))).toEqual(b);
  });
});

describe('Backup', () => {
  it('leva só preferências pessoais (nada do aparelho) e sobrevive à normalização', () => {
    const b = montarBackup([novoProjeto({ nome: 'Ideia ç' })], ajustes);
    expect(b.ajustes).toEqual({ metronomo: true, instrumento: 'baixo', sonsBateria: {}, tecnicasVoz: { limiares: {}, aprendidas: {} } });
    const n = normalizarBackup(JSON.stringify(b));
    expect(n.projetos[0].nome).toBe('Ideia ç');
    expect(mesmoConteudo(b, n)).toBe(true);
  });
  it('recusa arquivos inválidos com mensagem clara', () => {
    expect(() => normalizarBackup('{oops')).toThrow(/JSON/);
    expect(() => normalizarBackup({ app: 'outro', projetos: [] })).toThrow(/Reshimot/);
    expect(() => normalizarBackup({ projetos: [{ nome: 'sem id', camadas: [] }] })).toThrow(/identificador/);
    expect(() => normalizarBackup({ projetos: [{ id: 'a', camadas: [{ id: 'c' }] }] })).toThrow(/camada/);
  });
  it('completa campos que faltam', () => {
    const n = normalizarBackup({ projetos: [{ id: 'a', camadas: [] }] });
    expect(n.projetos[0].groove.grade).toBeDefined();
    expect(n.projetos[0].tags).toEqual([]);
  });
  it('mesmoConteudo ignora a ordem das ideias e das chaves', () => {
    const p1 = novoProjeto({ nome: 'A' });
    const p2 = novoProjeto({ nome: 'B' });
    const a = montarBackup([p1, p2], ajustes);
    const b = montarBackup([p2, Object.fromEntries(Object.entries(structuredClone(p1)).reverse()) as typeof p1], ajustes);
    expect(mesmoConteudo(a, b)).toBe(true);
    b.projetos[0].nome = 'B2';
    expect(mesmoConteudo(a, b)).toBe(false);
  });
});
