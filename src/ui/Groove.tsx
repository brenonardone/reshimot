import { GRADES } from '../midi/theory';
import { presetAtual, proximoPreset, PRESETS_GROOVE, SWING_MAX, SWING_MIN } from '../midi/groove';
import { setGroove, useEstado } from '../store/store';
import type { GridId } from '../midi/types';

/** Botão SHUFFLE em destaque + intensidade. Troca na hora, inclusive tocando em loop. */
export function PainelGroove() {
  const g = useEstado((e) => e.projeto.groove);
  const preset = presetAtual(g.swing, g.swingGrade);
  return (
    <section class="painel">
      <div class="shuffle-linha">
        <button
          class={`shuffle ${g.swing > 50 ? 'on' : ''}`}
          onClick={() => {
            const p = proximoPreset(g.swing, g.swingGrade);
            setGroove({ swing: p.swing, swingGrade: p.grade });
          }}
          aria-label="Trocar groove"
        >
          <small>SHUFFLE</small>
          <b>{preset ? preset.nome : 'Personalizado'}</b>
          <span class="pontos">
            {PRESETS_GROOVE.map((p) => (
              <i class={p === preset ? 'on' : ''} />
            ))}
          </span>
        </button>
      </div>
      <label class="slider">
        <span>
          Intensidade <b>{g.swing}%</b> {g.swingGrade === 16 ? '(semicolcheias)' : '(colcheias)'}
        </span>
        <input
          type="range"
          min={SWING_MIN}
          max={SWING_MAX}
          step={1}
          value={g.swing}
          onInput={(e) => setGroove({ swing: Number((e.target as HTMLInputElement).value) })}
        />
      </label>
    </section>
  );
}

const GRADES_UI: GridId[] = ['off', '1/4', '1/8', '1/16', '1/8T'];

export function PainelQuantizacao() {
  const g = useEstado((e) => e.projeto.groove);
  return (
    <section class="painel">
      <div class="segmentado" role="radiogroup" aria-label="Grade de quantização">
        {GRADES_UI.map((id) => (
          <button role="radio" aria-checked={g.grade === id} class={g.grade === id ? 'on' : ''} onClick={() => setGroove({ grade: id })}>
            {GRADES[id].nome}
          </button>
        ))}
      </div>
      <label class="slider">
        <span>
          Força <b>{Math.round(g.forca * 100)}%</b>
        </span>
        <input type="range" min={0} max={100} value={Math.round(g.forca * 100)} disabled={g.grade === 'off'} onInput={(e) => setGroove({ forca: Number((e.target as HTMLInputElement).value) / 100 })} />
      </label>
      <button class={`toggle ${g.ajustarEscala ? 'on' : ''}`} aria-pressed={g.ajustarEscala} onClick={() => setGroove({ ajustarEscala: !g.ajustarEscala })}>
        🎯 Ajustar à escala
      </button>
    </section>
  );
}
