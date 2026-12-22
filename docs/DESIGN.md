# Reshimot · decisões de design

O Reshimot é um **gravador de ideias musicais**, não um painel. As referências que importam são
do próprio segmento: gravadores e DAWs de bolso (Voice Memos, GarageBand iOS, Ableton Note,
BandLab, Koala Sampler) e, para acabamento e sistema, Linear, Stripe, Apple e Vercel.
Padrões que esses apps compartilham e que adotamos:

| Padrão do segmento | Por que | No Reshimot |
|---|---|---|
| Transporte sempre alcançável | A mão está ocupada (instrumento, fone); gravar não pode exigir rolagem | Botão grande no topo do Estúdio; quando ele sai da tela, surge a **barra de transporte** fixa (tocar, BPM/compassos, estado, gravar) |
| Vermelho só para gravar | Em estúdio, vermelho = "está gravando". Usá-lo em outro lugar gera ruído | `--rec` só em gravar, parar gravação e erros |
| Fundo escuro e neutro | Usado à noite, em ensaio, perto de outras telas; o conteúdo (notas) precisa ser a coisa mais clara | Grafite `#0e0f10`, superfícies em 3 degraus, texto branco quente |
| Uma cor de sinal | Mostra "selecionado / ativo / ação principal" sem competir com as cores das camadas | Verde-azulado `#5cc3b5`; âmbar só para swing e avisos |
| Cores por camada | Distinguir trilhas no piano roll de relance | Uma cor por família de instrumento (Teclas, Cordas, Graves…), variações de tom dentro da família |
| Números em fonte mono | BPM, ms, cents e graus mudam ao vivo; dígitos tabulares não "pulam" | IBM Plex Mono só para dados |
| Listas em vez de cartões | Biblioteca, camadas e ajustes são coleções homogêneas: listas leem mais rápido e ocupam menos | Linhas com divisores finos; cartão só onde há um objeto isolado (progressão, convite do teste) |

## Regras do sistema
- **Tokens** no topo de `src/styles.css`: cores, tipo, espaços (múltiplos de 4), raios (6/8/12),
  alturas de controle (44/48/56), sombra única de elementos flutuantes, duração de transição (120 ms).
- **Áreas de toque** ≥ 40 px (chips e botões pequenos) e ≥ 44 px nos controles principais.
- **Contraste**: texto secundário e terciário ≥ 4,5:1 sobre o fundo (WCAG AA).
- **Foco visível** em tudo que é clicável (anel na cor de sinal).
- **Movimento** só para comunicar estado: o botão de gravar vira quadrado ao gravar, o anel mostra o
  volume da voz, avisos entram com 160 ms. Respeita "reduzir movimento" do sistema.
- **Ícones**: Lucide, traço 1,75, sempre com texto ou `aria-label`. Sem emoji na interface.
- **Círculo** só no botão de gravar (é o botão de um gravador); o resto usa raios pequenos.
- **Navegação**: barra inferior no celular (alcance do polegar); barra lateral a partir de 960 px.
