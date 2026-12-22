import { GRADES } from '../midi/theory';
import { presetAtual, proximoPreset, PRESETS_GROOVE, SWING_MAX, SWING_MIN } from '../midi/groove';
import { set, setGroove, useEstado } from '../store/store';
import type { GridId } from '../midi/types';
import { Ic } from './Icone';

/** "Surpreenda-me": swing e humanização aleatórios (vale para todas as camadas). */
export function surpreenda() {
  const swings = [50, 54, 56, 58, 60, 62, 64, 66, 68];
  const swing = swings[Math.floor(Math.random() * swings.length)];
  const swingGrade: 8 | 16 = Math.random() < 0.35 ? 16 : 8;
  const humanizar = {
    tempoMs: Math.round(3 + Math.random() * 9),
    velocity: Math.round(4 + Math.random() * 14),
    seed: Math.floor(Math.random() * 2 ** 31),
  };
  setGroove({ swing, swingGrade, humanizar });
  const p = presetAtual(swing, swingGrade);
  set({ aviso: `${p ? p.nome : `Swing ${swing}%`} ${swingGrade === 16 ? '(16)' : ''} + humanizar ±${humanizar.tempoMs} ms` });
}

/** Botão SHUFFLE em destaque + intensidade. Troca na hora, inclusive tocando em loop. */
/** Botão SHUFFLE (cicla os presets) + "surpreenda-me". Fica em destaque no estúdio. */
export function BotaoShuffle() {
  const g = useEstado((e) => e.projeto.groove);
  const preset = presetAtual(g.swing, g.swingGrade);
  return (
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
        <button class="surpresa" onClick={surpreenda} aria-label="Surpreenda-me">
          <Ic.dado size={22} />
          Surpreenda-me
        </button>
    </div>
  );
}

export function PainelGroove() {
  const g = useEstado((e) => e.projeto.groove);
  return (
    <section class="painel">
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
        <span class="toggle-led" aria-hidden="true" />
        Ajustar à escala
      </button>
    </section>
  );
}

export function PainelDinamica() {
  const g = useEstado((e) => e.projeto.groove);
  const h = g.humanizar;
  const r = g.realismo ?? 1;
  return (
    <section class="painel">
      <div class="rotulo">
        Realismo <small>— vibrato, slide, bend, ghost e acento conforme você canta</small>
      </div>
      <div class="segmentado" role="radiogroup" aria-label="Realismo">
        {(['Desligado', 'Médio', 'Total'] as const).map((nome, i) => (
          <button role="radio" aria-checked={r === i} class={r === i ? 'on' : ''} onClick={() => setGroove({ realismo: i as 0 | 1 | 2 })}>
            {nome}
          </button>
        ))}
      </div>
      <p class="dica">{['Notas limpas, sem técnicas.', 'Só o que ficou claro na voz.', 'Pega até variações sutis.'][r]}</p>
      <label class="slider">
        <span>
          Expressão <b>{g.expressao}%</b> <small>{g.expressao < 30 ? '— mais uniforme' : g.expressao > 70 ? '— mais contraste' : '— como cantado'}</small>
        </span>
        <input type="range" min={0} max={100} value={g.expressao} onInput={(e) => setGroove({ expressao: Number((e.target as HTMLInputElement).value) })} />
      </label>
      <label class="slider">
        <span>
          Humanizar tempo <b>±{h.tempoMs} ms</b>
        </span>
        <input type="range" min={0} max={30} value={h.tempoMs} onInput={(e) => setGroove({ humanizar: { ...h, tempoMs: Number((e.target as HTMLInputElement).value) } })} />
      </label>
      <label class="slider">
        <span>
          Humanizar força <b>±{h.velocity}</b>
        </span>
        <input type="range" min={0} max={30} value={h.velocity} onInput={(e) => setGroove({ humanizar: { ...h, velocity: Number((e.target as HTMLInputElement).value) } })} />
      </label>
    </section>
  );
}
