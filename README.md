# Solfejo 🎙️→🎹

PWA mobile-first que transforma voz cantada (solfejo, "la la la", beatbox) em MIDI.
Tudo roda no aparelho: sem servidor, funciona offline depois da primeira visita.

## Rodar

```bash
npm install
npm run dev        # http://localhost:5173 (e na rede local com --host)
npm test           # testes rápidos (inclui as amostras com YIN)
npm run test:ia    # amostras com basic-pitch (IA) — ~1 min
npm run build      # gera dist/
```

O microfone só funciona em **HTTPS** ou `localhost`.

## Estrutura

```
src/
  audio/     gravador (AudioWorklet), YIN, basic-pitch, onsets/bateria, análise de tom/BPM, WAV
  midi/      tipos, teoria (escalas), render (perfil → escala → quantização → swing → dinâmica), exportação .mid
  profiles/  perfis de instrumento em JSON
  engine/    Tone.js: transporte (relógio único), sintetizadores, sessão de gravação
  store/     estado (Zustand), modelo do projeto, IndexedDB (Dexie)
  ui/        telas e componentes (Preact)
amostras/    áudios de teste + notas esperadas (.json)
tests/       vitest + teste de fumaça no navegador (tests/e2e)
```
