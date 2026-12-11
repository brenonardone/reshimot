import { afterEach, describe, expect, it } from 'vitest';
import { aprender, medirReferencia } from '../src/audio/calibrar';
import { usarLimiaresVoz } from '../src/midi/articulacao';
import { renderizar } from '../src/midi/render';
import { perfil } from '../src/profiles';
import { GROOVE_PADRAO } from '../src/store/model';
import type { NotaComExpressao } from '../src/audio/expressao';
import type { RawNote, RenderSettings } from '../src/midi/types';

const nota = (rms: number, expr: NotaComExpressao['expr'] = {}, inicio = 0): NotaComExpressao => ({ pitch: 60, inicio, fim: inicio + 0.5, rms, expr });
const S: RenderSettings = { bpm: 120, key: 0, scale: 'maior', ...GROOVE_PADRAO, grade: 'off', forca: 0, realismo: 1 };

afterEach(() => usarLimiaresVoz({}));

describe('Ensinar meu jeito', () => {
  const ref = medirReferencia([nota(0.2, { vibCents: 18, subidaMs: 70, cresDb: 1 }), nota(0.2, { vibCents: 12, subidaMs: 80 })])!;

  it('referência: vibrato natural e ataque da voz normal', () => {
    expect(ref.vibCents).toBe(18);
    expect(ref.subidaMs).toBe(75);
  });

  it('vibrato: limite fica entre o normal e o exemplo', () => {
    const r = aprender('vibrato', [nota(0.2, { vibCents: 30 })], ref);
    expect(r).toEqual({ ok: true, limiares: { vibCents: 24 }, resumo: 'vibrato de 30 cents' });
  });

  it('recusa exemplo igual à voz normal, com explicação', () => {
    const r = aprender('vibrato', [nota(0.2, { vibCents: 20 })], ref);
    expect(r.ok).toBe(false);
    expect(aprender('ghost', [nota(0.2)], ref).ok).toBe(false);
    expect(aprender('slide', [], ref)).toMatchObject({ ok: false, motivo: expect.stringContaining('Não ouvi') });
  });

  it('ghost: usa a diferença de volume do exemplo', () => {
    const r = aprender('ghost', [nota(0.2), nota(0.05), nota(0.2), nota(0.06)], ref);
    expect(r.ok && r.limiares.ghostDb).toBeLessThan(-4);
  });

  it('limite pessoal muda o render: vibrato sutil passa a valer', () => {
    const raw: RawNote[] = [{ id: 'v', pitch: 64, start: 0, dur: 2, rms: 0.2, expr: { vibCents: 28, vibHz: 5.5 } }];
    expect(renderizar(raw, perfil('violino'), S)[0].art).toBeUndefined(); // padrão médio = 35
    usarLimiaresVoz({ vibCents: 24 });
    expect(renderizar(raw, perfil('violino'), S)[0].art).toContain('vibrato');
  });

  it('staccato: ataque pessoal mais lento ainda conta como "seco"', () => {
    const raw: RawNote[] = [{ id: 's', pitch: 60, start: 0, dur: 0.4, rms: 0.2, expr: { curta: true, subidaMs: 55 } }];
    expect(renderizar(raw, perfil('piano'), S)[0].art).toBeUndefined();
    const r = aprender('staccato', [nota(0.2, { curta: true, subidaMs: 50 }), nota(0.2, { curta: true, subidaMs: 55 }, 0.6)], ref);
    expect(r.ok).toBe(true);
    if (r.ok) usarLimiaresVoz(r.limiares);
    expect(renderizar(raw, perfil('piano'), S)[0].art).toEqual(['staccato']);
  });
});
