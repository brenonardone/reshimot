# Reshimot 🎙️→🎹

PWA mobile-first que transforma voz cantada (solfejo, "la la la") e beatbox em **MIDI**.
Uso pessoal, para capturar ideias rápido no celular. Tudo roda no aparelho: sem servidor,
funciona offline depois da primeira visita.

**Da ideia ao .mid em 3 toques:** ● Gravar → ■ Parar (converte e já toca) → ⬇ Baixar .mid.

## Recursos

- **Gravação** com contagem de 1 compasso, metrônomo (som + vibração no Android) e medidor de volume da voz.
- **Detecção de notas**: [basic-pitch](https://github.com/spotify/basic-pitch-ts) (IA, roda no navegador) com
  fallback para YIN monofônico (instantâneo). Escolha em Ajustes.
- **BPM** 40–240 com +/−, tap tempo; mudar o BPM depois não exige regravar (notas são guardadas em tempos).
  Cantando **sem metrônomo**, o app detecta **BPM e tom** sozinho (com botões ½×, 2× e desfazer).
- **25 instrumentos** em JSON (`src/profiles/`), em abas por categoria (lista só com nomes):
  Teclas (Piano, Piano elétrico, Órgão, Acordeão), Cordas (Violão, Guitarra, Harpa, Violino,
  Violoncelo, Cordas), Graves (Baixo, Contrabaixo, Synth baixo), Sopros (Saxofone, Trompete,
  Trombone, Flauta, Clarinete), Synth (Pad, Synth lead), Vozes (Coral), Percussão (Marimba,
  Vibrafone, Glockenspiel, Bateria). Para criar outro, copie um JSON e adicione em `src/profiles/index.ts`.
- **Piano roll**: ferramentas Ver, Selecionar, Mover, Apagar, Desenhar e desfazer; selecione
  (toque ou retângulo) para Copiar, Duplicar, Colar e apagar em grupo; ⤢ abre em tela cheia com zoom.
- **Técnicas (Realismo)**: o app mede como cada nota foi cantada e aplica a técnica do instrumento:
  vibrato (a voz ondula), slide (desliza da nota anterior sem nova sílaba), bend/scoop (começa abaixo
  e sobe), ghost (bem mais fraca), acento (bem mais forte), staccato (curta e solta, "ta . ta"),
  legato/hammer-on (ligada sem nova sílaba), fall (a altura cai no fim) e crescendo (o volume cresce). Cada perfil lista as que aceita em
  `articulacoes`. No .mid saem como pitch bend (faixa ±12 semitons via RPN), expressão (CC11), duração e velocity. Controle
  em Expressão → Realismo (Desligado/Médio/Total); no piano roll, a ferramenta 〰 Técnica corrige nota a nota.
- **Como cantar / Ensinar meu jeito**: no estúdio, o quadro "🎤 Como cantar no …" mostra a sílaba e o jeito
  de cada técnica do instrumento. Em "🎓 Ensinar meu jeito" você grava a voz normal (referência) e um
  exemplo de cada técnica; o app guarda limites pessoais (em Ajustes locais) e reaplica às camadas na hora.
- **Fonte: Voz / Instrumento**: no modo Instrumento (violão, teclado…), a detecção usa sempre a IA
  (pega acordes), acorde batido vira um bloco só, a altura fica como tocada (sem a transposição de
  oitava pensada para a voz) e as técnicas automáticas da voz ficam desligadas. Com Bateria, vale
  para batidas em qualquer superfície. A fonte fica guardada em cada camada.
- **Acordes (cifra)**: as camadas com acordes (violão, piano…) são analisadas e o nome aparece numa
  faixa no topo do piano roll e numa linha por compasso (“1 C · 2 Am F …”). Reconhece maior, menor, 7,
  7M, m7, m7(♭5), °, °7, +, sus2, sus4, 7sus4, 6, m6, add9, 9, 7M(9), m9 e power chord (5), com baixo
  invertido (C/E) quando há uma camada de grave. A grafia segue o tom (Bb em Fá maior, G# em Mi maior).
  No .mid, as cifras saem como marcadores, visíveis na DAW.
- **Metrônomo silencioso** ("💡 Só luz"): a tela pisca no tempo, para gravar sem fone.
  "Gerar em vários instrumentos" cria trilhas separadas.
- **Bateria por beatbox** (canal 10), classificada pelo timbre de cada ataque:
  | Peça | Faça | Nota GM |
  |---|---|---|
  | Bumbo | "tum", "bum" — grave e curto | 36 |
  | Caixa | "pá", "ka", "pf" — estalado | 38 |
  | Chimbal | "ts" — agudo e curto | 42 |
  | Prato | "tssshhh" — agudo e longo | 49 |

  **Ensinar meus sons**: grave 4–6 repetições de cada peça e o app passa a reconhecer o *seu*
  beatbox (e pode reaplicar isso a uma camada já gravada). No piano roll, cada linha é uma peça:
  arraste um ataque para outra linha para trocar a peça.
- **Groove**: botão SHUFFLE (logo abaixo de Tocar/Baixar) (Reto 50%, Swing leve 58%, Swing 62%, Shuffle 66%, Groove 16 54%),
  intensidade 50–75%, "surpreenda-me". Troca ao vivo enquanto o loop toca.
- **Quantização** 1/4, 1/8, 1/16, tercina com força 0–100%; **ajustar à escala**.
- **Dinâmica**: velocity pelo volume de cada nota, expressão 0–100%, humanizar tempo/força.
- **Camadas em loop**: travar loop (1/2/4/8 compassos), gravar por cima com as outras tocando,
  cadeado por camada, mudo/solo/volume, voz original, regravar/apagar/trocar instrumento,
  calibração de latência.
- **Piano roll com modo de edição**: 👁 Ver (só ouvir; a página rola normalmente),
  ✥ Mover (arrasta; borda direita muda a duração), ⌫ Apagar (toque), ✏ Desenhar (toque cria,
  arrastar alonga) e ↶ desfazer. Edita ao vivo enquanto o loop toca. Toque nos números dos
  compassos para **travar um trecho** e repeti-lo.
- **Biblioteca** (IndexedDB): nome automático, data, instrumentos, BPM, tom, tags (refrão, riff,
  verso…), favoritos, áudio original salvo junto; renomear, apagar, regerar como variação.
- **Compartilhar** o .mid pela Web Share API (WhatsApp, Drive, e-mail…).
- Atalho do ícone **"Gravar agora"** (toque longo no ícone instalado) abre já gravando.

## Progressões e Arpejador

Duas abas na barra de baixo, para estudar harmonia e gerar acompanhamento sem gravar nada.

### Entrada de acorde
Digite a cifra do jeito que costuma escrever, ou monte no teclado (raiz, ♭/♮/♯, qualidade e extensões).
O app normaliza para um formato único — **raiz + qualidade + (alterações) / baixo** — mostra as notas e toca:

| Você digita | Vira | Notas |
|---|---|---|
| `Eb7m 5+`, `Ebm7#5`, `Ebm7(#5)`, `Eb-7(#5)` | `Ebm7(#5)` | Eb · Gb · B · Db |
| `C7M`, `CM7`, `CΔ`, `C7+` | `Cmaj7` | C · E · G · B |
| `G7 9-`, `G7(b9)` | `G7(b9)` | G · B · D · F · Ab |
| `Bø`, `Bm7(b5)` | `Bm7b5` | B · D · F · A |
| `B°7` | `Bdim7` | B · D · F · Ab |
| `F7M(9)` | `Fmaj9` | F · A · C · E · G |
| `C69` | `C6/9` | C · E · G · A · D |
| `Bbmaj7/D` | `Bbmaj7/D` | Bb · D · F · A (baixo Ré) |

Convenções: `7M`/`7+`/`Δ` = sétima maior; `7m` = m7; `5+`/`9-`/`11+` = #5/b9/#11; `ø` = m7b5; `°` = dim.

### Progressões por artista
Escolha um artista e as progressões típicas dele vêm primeiro:

- **Jazz:** John Coltrane, Bill Evans, Miles Davis, Thelonious Monk, Charlie Parker, Duke Ellington,
  Chet Baker, Herbie Hancock
- **Bossa:** Tom Jobim
- **Smooth jazz:** George Benson, Grover Washington Jr., Bob James

São ~40 progressões de 4 compassos (Giant Steps, So What, Tune Up, 'Round Midnight, Satin Doll,
Blue in Green, My Funny Valentine, Maiden Voyage, Garota de Ipanema, Wave, Just the Two of Us…).
O app acha onde o acorde cabe (como ii, V, I, vi…) e mostra de 6 a 8 com cifra, graus, tom e artista.
Escolher o artista também aplica o jeito de tocar dele (BPM, swing, ritmo e som), que dá para mudar.
Exemplo para `Cmaj7` com John Coltrane:

```
C maior · Giant Steps | Cmaj7 Eb7 | Abmaj7 B7 | Emaj7 | Bbm7 Eb7 |   Imaj7 bIII7 bVImaj7 VII7 IIImaj7 bvii7 bIII7
```

Em cada uma: **▶ Tocar** (loop), **Tom −/+**, **⟳ Inversão** (o 1º acorde muda de posição e os outros
seguem com condução de vozes suave), **〰 Arpejar**, **⬇ .mid** e **➕ Estúdio**. BPM, swing, ritmo
(sustentado, swing/Charleston, bossa) e som (Rhodes ou piano) valem na hora, sem parar. **🎲 Gerar outra**
traz variações (tensões, outras progressões).

### Arpejador
Arpeja o acorde ou a progressão inteira, em loop. Padrões: subindo, descendo, sobe-desce, aleatório,
1-3-5-7, 1-5-3-7 e notas repetidas. Controles: BPM, divisão (1/4, 1/8, 1/16, tercinas), oitavas (1–4),
gate, swing e força (velocity); "acordes junto" opcional.

### MIDI
- **.mid**: acordes no **canal 1**, arpejo no **canal 2**, com o BPM escolhido e as cifras como marcadores.
- **➕ Estúdio**: vira uma ideia nova, salva na Biblioteca, com as camadas "Acordes" e "Arpejo" — no mesmo
  formato das gravações (dá para editar no piano roll, trocar instrumento, swing etc.).
- **Instrumento externo (Web MIDI)**: "Enviar para instrumento MIDI externo" lista as saídas (Chrome/Android
  e computador; o Safari do iPhone não tem Web MIDI). Dá para tocar só pelo MIDI ou junto com o som do app.

## Rodar no computador

Requer Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173 (e na rede local, ver abaixo)
```

```bash
npm test           # testes rápidos (render, groove, dinâmica, perfis, bateria, tom/BPM, banco e amostras com YIN)
npm run test:ia    # amostras com basic-pitch (IA) no Node — ~1 min
npm run build      # gera dist/
npm run amostras   # regenera os áudios de /amostras
```

Testes no navegador (Chromium com microfone falso tocando um .wav de `/amostras`):

```bash
npm run build && npx vite preview --port 4173
node tests/e2e/smoke.cjs 01-escala-do-maior yin   # outro terminal; também: camadas.cjs, biblioteca.cjs, edicao.cjs, tomadas.cjs, recorte.cjs, harmonia.cjs
```

## Amostras e testes de precisão

`/amostras` tem 5 áudios de teste (escala, "la la la" repetido, voz grave com saltos, riff com swing
em Lá menor, beatbox com prato) e um `.json` com as notas esperadas. Os testes comparam notas esperadas ×
detectadas com tolerância de **±50 cents** e **±80 ms**. Você pode colocar gravações suas na pasta
com um `.json` no mesmo formato (`tipo: "melodia"` com `notas: [{pitch, inicio, fim}]`, ou
`tipo: "bateria"` com `hits: [{kind, t}]`) e elas entram nos testes.

## Usar no celular

O microfone **só funciona em HTTPS** (ou `localhost`). Para testar na rede local durante o
desenvolvimento, publique (abaixo) ou use um túnel HTTPS (ex.: `npx localtunnel --port 5173`).

**Instalar:**
- **Android (Chrome):** abra o endereço → menu ⋮ → **Instalar app**.
- **iPhone (Safari):** abra o endereço → Compartilhar → **Adicionar à Tela de Início**.

**Primeira coisa a fazer em cada aparelho: 🎯 Teste de precisão** (card no estúdio ou em Ajustes).
O app toca 8 notas, você repete com "lá", e ele mede o **atraso real do aparelho**, a **sua afinação**
e qual detector (IA ou rápido) acertou mais — e aplica tudo sozinho. O botão "Gravação (.wav)"
guarda o que foi cantado, para virar amostra de teste.

O que o app faz para acertar mais, sem você precisar ajustar:
- **Atraso automático:** sem calibração, usa a latência que o próprio navegador informa (antes era 0 ms,
  o que empurrava as notas para a semicolcheia seguinte).
- **Correção de afinação:** se você canta tudo um pouco acima ou abaixo (ou vai "descendo" aos poucos),
  o app mede esse desvio e desconta antes de escolher a nota.
- **Tom automático:** na primeira camada, o tom é detectado e, se estiver claro, "Ajustar à escala" é
  ligado sozinho (dá para desfazer no aviso).
- Cada camada tem **⬇ Áudio original (.wav)** para exportar o que foi gravado.

**Metrônomo fora da gravação:** o clique é um tom agudo fixo; o app sabe quando cada um tocou e
filtra essas frequências só naquele instante — dá para gravar com o metrônomo no alto-falante.

**Ficar só com os compassos bons:** "✂" abaixo do piano roll; marque, por exemplo, os compassos 2 e 5 e
eles viram 1 e 2 em todas as camadas (com "Desfazer recorte").

**Tomadas:** "⟲ Gravar outra tomada" guarda a anterior (até 5). Na camada, a grade *tomada × compasso*
deixa escolher o compasso que ficou bom de cada tomada (ou "—" para esvaziar), com o loop tocando.

Dicas: use **fones com fio** para gravar camadas por cima (Bluetooth tem atraso). **Calibrar latência**
(⏱) continua disponível para ajustar à mão.

## Publicar

### GitHub Pages
1. Faça push para a branch `main`.
2. No GitHub: **Settings → Pages → Source: GitHub Actions**.
3. O workflow `.github/workflows/pages.yml` testa, compila e publica em
   `https://<usuario>.github.io/<repositorio>/` (o app usa caminhos relativos, funciona em subpasta).

### Netlify
- Conecte o repositório (o `netlify.toml` já define `npm run build` e a pasta `dist`), ou
- arraste a pasta `dist/` em app.netlify.com/drop.

## Estrutura

```
src/
  audio/     recorder (AudioWorklet + ScriptProcessor de reserva), yin, basicpitch, onsets (bateria),
             analise (tom/BPM), latencia, wav, dsp
  midi/      types, theory (escalas), render (perfil → escala → quantização → swing → dinâmica →
             humanizar), groove (presets), export (.mid), projeto
  profiles/  piano.json, pad.json, baixo.json, guitarra.json, sopros.json, bateria.json
  engine/    player (Tone.Transport como relógio único), instruments (sintetizadores), sessao (gravação)
  store/     store (Zustand), model, db (Dexie/IndexedDB), audios
  harmonia/  cifra (leitura e normalização de cifras, notas), voicing (inversões, condução de vozes),
             progressoes (modelos de jazz por artista), arpejador, midi (.mid, Estúdio, Web MIDI),
             tocador (loop com agendador próprio), montar, estado
  ui/        Estudio, BotaoGravar, Bpm, PianoRoll, Camadas, Loop, Groove, Instrumentos, Biblioteca, Ajustes,
             Progressoes, Arpejador, Harmonia (entrada de acorde e controles comuns)
amostras/    áudios de teste + notas esperadas
tests/       vitest + tests/e2e (Playwright)
```

### Adicionar um instrumento
Crie `src/profiles/<nome>.json` com os campos de `Profile` (`src/midi/types.ts`): `program` GM,
`oitava`, `faixa`, `polifonia`, `legato`, `notaMinimaMs`, `juntarMs`, `gate`, `velocityExtra`,
`timbre` (som da prévia), `cor`, `emoji` — e inclua-o em `src/profiles/index.ts`.

## Limitações conhecidas

- A detecção de BPM pode confundir metade/dobro (ex.: 70 × 140) — use ½× / 2×.
- A prévia usa sintetizadores do Tone.js (offline); o som final depende do seu DAW/sampler.
- No iOS, vibração não é suportada pelo Safari.

## Design (detalhes em docs/DESIGN.md)
- Tokens (cores, tipografia, espaços, raios, alturas, transições, breakpoints) ficam no topo de
  `src/styles.css`; os componentes usam só esses tokens. As cores do piano roll (canvas) repetem os
  mesmos valores em `src/ui/PianoRoll.tsx`.
- Paleta: superfícies grafite, texto quente, uma cor de sinal (verde-azulado `#5cc3b5`), vermelho só
  para gravar/erro e âmbar para avisos e swing. Cada família de instrumento tem uma cor própria.
- Tipografia: IBM Plex Sans (interface) e IBM Plex Mono (números: BPM, ms, graus), empacotadas para
  funcionar offline.
- Ícones: `src/ui/Icone.tsx` (Lucide, traço fino). Não use emoji na interface.
- Layout: barra inferior no celular; barra lateral a partir de 960 px.

## Sincronização com o GitHub (opcional)
Guarda as ideias num arquivo `dados.json` de um repositório seu, para nada se perder ao limpar o
navegador ou trocar de aparelho.

1. Crie um token *fine-grained* em github.com › Settings › Developer settings › Personal access tokens ›
   Fine-grained tokens: acesso **só ao repositório escolhido** e permissão **Contents: Read and write**.
2. No app, Ajustes › Sincronização: repositório (`usuario/repositorio`; vem preenchido quando o app roda em
   `usuario.github.io/repositorio`), branch (padrão `dados`) e o token. Toque em **Conectar**.

Como funciona:
- Os dados vão para `dados.json` na branch escolhida (criada a partir da padrão, se não existir). O app
  **recusa a branch padrão**, a que publica o site. Os áudios originais vão uma única vez para
  `audios/<id>.wav` na mesma branch.
- O arquivo tem o mesmo formato do **Baixar backup** (Ajustes) mais o campo `atualizadoEm`. Vão as ideias
  e as preferências pessoais (metrônomo, sons da bateria, técnicas ensinadas…); ficam no aparelho a
  latência, o detector e o teste de precisão, que dependem do aparelho.
- Envio automático ~4 s depois de cada alteração; busca ao abrir o app, ao voltar para ele e quando a
  internet volta. Sem internet, a alteração fica pendente e vai depois.
- Ao conectar: aparelho vazio recupera tudo do GitHub; GitHub vazio recebe os dados do aparelho; se os
  dois tiverem dados diferentes, o app pergunta qual manter.
- Se os dois lados mudaram, vence a alteração mais recente. A versão que perde **nunca é apagada**: vai
  para Ajustes › Sincronização › Cópias de segurança (as últimas 8), com botão Restaurar.
- Um `dados.json` inválido no GitHub não sobrescreve nada; o erro aparece no Estúdio.
- O token fica só neste aparelho (chave própria do armazenamento local). Não entra no backup, nas cópias
  nem no arquivo do GitHub. O service worker não intercepta chamadas a `api.github.com`.

> **Atenção:** se o repositório for **público**, qualquer pessoa pode ver suas ideias em github.com. O app
> avisa quando isso acontece. Prefira um repositório privado só para os dados.

Teste da sincronização (API do GitHub simulada): `node tests/e2e/sync.cjs` com o `vite preview` rodando.
