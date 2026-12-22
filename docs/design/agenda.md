# Tela da agenda (fase 3)

- **Issue:** #9 (design: identidade visual e spec da agenda)
- **Referências:** protótipo aprovado no Figma Make (`preview-desktop.png`, `preview-celular.png`), `docs/design/identidade.md`, `docs/decisoes.md` (D-05 semana de segunda a domingo, D-11 data inválida, D-12 feriados).
- **Tokens:** só os de `app/globals.css`. Nomes de classe abaixo são sugestões já existentes no tema.
- **Diferenças em relação ao protótipo:**
  - A semana vai de **segunda a domingo** (D-05), não de domingo a sábado.
  - O checkbox "Simular falha da API" é da fase 5 e não entra.
  - O menu ⋯ é da fase 4: na fase 3 a linha só reserva o espaço do botão.
  - Ajustes de contraste e de "nada só por cor" (marca de hoje em texto, linha cancelada em `muted`, etiqueta "horário passou" mantida no celular).

## Anatomia

```
┌ shell (grid: w-sidebar | 1fr) ──────────────────────────────────────────────┐
│ sidebar          │ main (max-w-main)                                         │
│  analu [BETA]    │ ┌ cabeçalho ─────────────────────────────────────────────┐ │
│  — PAINEL        │ │ — PAINEL · AGENDA                  [‹] [Hoje] [›]      │ │
│   Agenda (atual) │ │ Agenda da semana                   14 dez – 20 dez     │ │
│                  │ └────────────────────────────────────────────────────────┘ │
│                  │ ┌ faixa de dias (7 colunas) ─────────────────────────────┐ │
│  ────────        │ │ SEG 14 · 8 consultas │ TER 15 │ … │ DOM 20             │ │
│  Clínica Lumen   │ └────────────────────────────────────────────────────────┘ │
│  America/Sao_…   │ ┌ filtros ───────────────────────────────────────────────┐ │
│                  │ │ PROFISSIONAL [select] STATUS [select] BUSCAR PACIENTE [ ]│ │
│                  │ └────────────────────────────────────────────────────────┘ │
│                  │ ┌ card da lista do dia ──────────────────────────────────┐ │
│                  │ │ Consultas · seg, 14 dez     (Confirmadas 3)(Aguardando 2)│ │
│                  │ │ 08:00 (JF) Joana Freitas      [horário passou] (Status) ▢│ │
│                  │ │ …                                                       │ │
│                  │ └────────────────────────────────────────────────────────┘ │
└──────────────────┴───────────────────────────────────────────────────────────┘
```

### 1. Sidebar (simples)

- `<aside>` com `bg-surface border-r border-line py-5 px-3.5`, largura `w-sidebar`, altura da tela, coluna flex.
- Marca: "analu" (`font-bold text-[22px] tracking-[-0.04em]`) + selo "BETA" (`font-mono text-micro text-muted border border-line rounded-tag px-1.5`).
- Eyebrow "— PAINEL" e um único item de navegação **"Agenda"**, marcado como atual: `bg-card border border-line rounded-control font-medium` + barra de 2px `bg-accent` à esquerda, e `aria-current="page"`. Os outros itens do protótipo (Visão geral, Conversas, Pacientes, Configurações) não existem no projeto e ficam de fora para não criar links mortos.
- Rodapé (`mt-auto border-t border-line pt-3.5`): avatar escuro "CL" (`bg-ink text-white`), "Clínica Lumen" em negrito e "America/Sao_Paulo" em `text-caption text-muted`. O fuso visível reforça que horários são de São Paulo.
- `<nav aria-label="Principal">` em volta do item.

### 2. Cabeçalho

- `<header>` flex, `justify-between items-end gap-4 flex-wrap`.
- Esquerda:
  - Eyebrow `— PAINEL · AGENDA`: `font-mono text-eyebrow uppercase text-muted`; o traço "—" em `text-accent` (decorativo, `aria-hidden`).
  - `<h1>` "Agenda da semana": `text-title font-bold`.
- Direita, `role="group" aria-label="Navegar entre semanas"`:
  - `‹` botão ícone `h-button w-button` (fundo transparente), `aria-label="Semana anterior"`.
  - "Hoje" botão `h-button px-3.5 bg-card border border-line rounded-control font-medium`.
  - `›` botão ícone, `aria-label="Próxima semana"`.
  - Intervalo da semana: `font-mono text-caption text-ink-2 ml-2`, ex.: "14 dez – 20 dez"; virada de mês/ano: "29 dez – 4 jan". Meses em minúsculas, 3 letras (jan, fev, mar, abr, mai, jun, jul, ago, set, out, nov, dez). É um `<p>` com `aria-live="polite"` para anunciar a nova semana quando se navega.
- Ícones `‹ ›` com `aria-hidden="true"` dentro do botão; o nome vem do `aria-label`.

### 3. Faixa de 7 dias

- Contêiner `grid grid-cols-7 gap-2 mt-5 mb-4`, ordem **SEG TER QUA QUI SEX SÁB DOM** (D-05).
- Cada dia é um `<button type="button">` `bg-card border border-line rounded-card py-2.5 px-3 text-left flex flex-col gap-0.5`:
  1. Dia da semana: `font-mono text-eyebrow uppercase text-muted` (SEG, TER, QUA, QUI, SEX, SÁB, DOM).
  2. Número: `text-day font-semibold`.
  3. Contagem: `text-caption text-muted`: "1 consulta", "8 consultas", "Nenhuma" (o protótipo usava "—"; trocamos por palavra para leitor de tela e leitura rápida). O número vem de `countByDay` (`lib/week.ts`) seguindo a D-13 (`docs/decisoes.md`): conta só as consultas que passam pelo filtro de profissional, sem as canceladas, e não muda com o filtro de status nem com a busca. A cor não muda.
- **Hoje:** o rótulo vira `SEG · HOJE` em `text-accent-ink`. A palavra "HOJE" garante que não é só cor. `aria-current="date"`.
- **Feriado** (`holidayName(day)` de `lib/holidays.ts`, D-12): fundo `bg-surface`, borda `border-dashed`, e uma 4ª linha `text-caption text-muted truncate` com o nome do feriado (ex.: "Natal"). O nome completo vai também no nome acessível.
- **Selecionado:** `bg-ink border-ink text-white`; dia da semana e contagem em `text-faint` (8,49:1 sobre `ink`); "HOJE" em `text-accent-on-ink`; feriado no selecionado mantém o nome em `text-faint`.
- Estados: hover `border-faint` (só no não selecionado); foco = anel global; ativo (pressionando) sem mudança extra.

### 4. Filtros

- Contêiner `flex flex-wrap items-end gap-2.5 mb-4`.
- Cada campo é um `<label>` em coluna `flex flex-col gap-1 min-w-45`, com o texto do rótulo em `font-mono text-eyebrow uppercase text-muted`:
  - **PROFISSIONAL**: `<select>` nativo. Opções: "Todos" e os profissionais pelo nome.
  - **STATUS**: `<select>` nativo. Opções na ordem do enunciado: "Todos", "Aguardando confirmação", "Confirmadas", "Realizadas", "Canceladas", "Não compareceu".
  - **BUSCAR PACIENTE** (`flex-1`): `<input type="search">`, placeholder "Nome do paciente". Busca só no dia selecionado.
- Campos: `h-control bg-card border border-line-strong rounded-control px-2.5 text-body`. Hover: `border-ink-2`. Foco: anel global (não trocar por só mudança de borda).
- Nada de biblioteca de select.

### 5. Card da lista do dia

`<section aria-labelledby="titulo-lista">` com `bg-card border border-line rounded-card`.

**Cabeçalho** (`flex justify-between items-center flex-wrap gap-2 py-3.5 px-4 border-b border-line`):

- `<h2 id="titulo-lista">` `text-title-sm font-semibold`: "Consultas · seg, 14 dez".
- Pílulas de resumo do dia (`text-caption rounded-full px-2.5 py-0.5 border`):
  - "Confirmadas N": `text-green bg-green-soft border-green-line`.
  - "Aguardando N": `text-amber bg-amber-soft border-amber-line`.
  - O número está em texto; a cor é reforço.

**Lista** (`<ul>`; cada consulta um `<li>`), linha `flex items-center gap-3.5 py-3 px-4 border-b border-line-2 last:border-b-0`:

1. Hora: `font-mono text-body-sm font-medium text-ink w-11` (`formatClinicTime`, fuso de São Paulo).
2. Avatar: iniciais do paciente, `size-7.5 rounded-full border border-dashed border-faint font-mono text-micro text-muted grid place-items-center`, `aria-hidden="true"` (o nome já está ao lado).
3. Bloco do paciente (`flex-1 min-w-0`): nome `font-medium truncate`; abaixo, `text-caption text-muted`: nome do profissional (e especialidade, se couber: "Dra. Helena Prado · Dermatologia").
4. Etiqueta **"horário passou"** quando a consulta já passou (`isPast`) e o status ainda é Aguardando ou Confirmada: `font-mono text-micro text-muted border border-line rounded-tag px-1.5`.
5. Pílula de status: `text-caption rounded-full px-2.5 py-0.5 whitespace-nowrap` + classes do status (tabela em `identidade.md`), texto de `STATUS_LABEL`.
6. **Espaço do botão ⋯:** um `<span aria-hidden="true" class="size-8 shrink-0">` vazio. Na fase 4 vira o botão do menu, com o mesmo tamanho, sem mexer no layout. Não colocar botão inerte nem ícone agora.

- **Cancelada:** hora e nome em `text-muted line-through` (protótipo usava `faint`, que dá 2:1). A pílula "Cancelada" continua normal.
- Ordem: por horário de início.

## Estados

| Elemento       | Padrão                | Hover                                  | Foco visível                                 | Selecionado / atual                        |
| -------------- | --------------------- | -------------------------------------- | -------------------------------------------- | ------------------------------------------ |
| Botão Hoje     | `bg-card border-line` | `bg-line-2`                            | anel `ink` 2px, offset 2px                   | —                                          |
| Botões ‹ ›     | transparente          | `bg-line-2`                            | anel                                         | —                                          |
| Dia da faixa   | `bg-card border-line` | `border-faint`                         | anel (fica fora, visível até no selecionado) | `bg-ink text-white`, `aria-pressed="true"` |
| Select / input | `border-line-strong`  | `border-ink-2`                         | anel                                         | —                                          |
| Item sidebar   | `text-ink-2`          | `bg-line-2`                            | anel                                         | `bg-card border-line` + barra `accent`     |
| Linha da lista | sem fundo             | sem mudança (não é clicável na fase 3) | —                                            | —                                          |

Desabilitado: nada fica desabilitado na fase 3 (Hoje continua clicável mesmo já estando na semana atual: só seleciona o dia de hoje).

### Carregando

- Se os dados vierem de uma API fake assíncrona: o card mantém o cabeçalho com o título do dia e mostra 4 linhas-esqueleto (`h-4 rounded-tag bg-line-2 animate-pulse` no lugar de hora, nome e status). Contagens da faixa mostram "…".
- A `<section>` recebe `aria-busy="true"` e a região viva anuncia "Carregando consultas…". Animação desligada com `prefers-reduced-motion` (já no CSS global).
- Se os dados forem síncronos (mock importado), esse estado não aparece; não simular espera.

### Vazio

Dentro do card, no lugar da lista: bloco `py-12 px-4 text-center`, ícone "○" `text-faint text-[28px]` com `aria-hidden`, título `font-medium text-ink-2`, texto `text-muted`.

| Situação                                 | Título                             | Texto                                                     | Ação                   |
| ---------------------------------------- | ---------------------------------- | --------------------------------------------------------- | ---------------------- |
| Dia sem consultas, sem filtros           | Nenhuma consulta neste dia         | Escolha outro dia na faixa acima.                         | —                      |
| Feriado sem consultas (`holidayName`)    | Feriado: Natal                     | A clínica não atende neste dia.                           | —                      |
| Domingo sem consultas (`isClinicClosed`) | Domingo                            | A clínica não atende neste dia.                           | —                      |
| Com filtro de profissional/status ativo  | Nenhuma consulta com esses filtros | Troque o dia ou limpe os filtros para ver mais consultas. | botão "Limpar filtros" |
| Com busca                                | Nenhuma consulta para “{termo}”    | Confira o nome ou limpe a busca.                          | botão "Limpar filtros" |

"Limpar filtros" usa o estilo do botão Hoje e volta profissional, status e busca para o padrão, sem trocar o dia.

### Erro

- Falha ao carregar os dados: no lugar da lista, bloco `py-12 text-center`, título "Não foi possível carregar a agenda" em `text-red font-medium`, texto `text-muted` "Verifique a conexão e tente de novo." e botão "Tentar de novo". Ao acionar o botão com o foco nele, o bloco dá lugar às linhas-esqueleto e o foco vai para o título do card, em vez de cair no corpo da página.
- `role="alert"` no bloco. Ícone "!" com `aria-hidden`; a mensagem está em texto.
- Data inválida (D-11): a consulta com data inválida não derruba a tela; ela simplesmente não aparece na lista (seguir o que `lib` decidir). Sem mensagem visual na fase 3.

## Responsivo (abaixo de 760px)

O CSS é escrito para o celular primeiro e o desktop entra com o variant `desktop:` (760px, token `--breakpoint-desktop`).

- **Shell:** uma coluna; sidebar escondida (`hidden desktop:flex`). Sem menu hambúrguer na fase 3.
- **Main:** `pt-4 px-3.5 pb-20`.
- **Cabeçalho:** título `text-title-mobile`; navegação na mesma linha do título quando couber, senão quebra. Os botões ‹ Hoje › passam a `h-touch` (44px) e os ícones `w-touch`. O intervalo da semana **continua visível** (o protótipo escondia), numa linha própria abaixo do título, porque é a única referência de qual semana está na tela.
- **Faixa:** `flex overflow-x-auto snap-x snap-mandatory -mx-3.5 px-3.5 gap-2`; cada dia `min-w-19 snap-start` (76px) e altura mínima 44px. O dia selecionado deve ser rolado para a vista ao trocar de semana ou ao carregar (`scrollIntoView({ inline: 'nearest' })`, tarefa do engenheiro). A contagem pode quebrar em duas linhas ("8 / consultas").
- **Filtros:** `grid grid-cols-2 gap-2.5`; busca ocupa as duas colunas (`col-span-2`). Campos com `h-touch`.
- **Card:** cabeçalho em duas linhas (título, depois as pílulas).
- **Linha:** `grid grid-cols-[44px_1fr_44px] gap-x-2.5 gap-y-1 items-start py-3 px-3`:
  - coluna 1: hora (ocupa as linhas);
  - coluna 2: nome, subtítulo e, embaixo, a pílula de status seguida da etiqueta "horário passou" (mantida: explica por que as ações mudam);
  - coluna 3: espaço do botão ⋯ com 44×44px.
  - Avatar escondido.
- Nada pode causar rolagem horizontal da página; só a faixa rola.

## Acessibilidade

### Faixa de dias: grupo de botões com `aria-pressed` (escolhido) e não `role="tablist"`

- Contêiner `role="group"` com `aria-label="Dias da semana"`; cada dia é `<button aria-pressed="true|false">`.
- Por que não tablist:
  1. O padrão de abas do WAI-ARIA pede que a aba controle um `tabpanel` logo em seguida. Aqui, entre a faixa e a lista ficam os filtros, e a lista depende também deles; a relação aba → painel ficaria falsa.
  2. Abas exigem tabindex móvel e setas para trocar de aba. É mais código e mais um padrão de teclado para testar, numa fase em que o centro do desafio (o menu) ainda vem pela frente.
  3. Escolher um dia é um filtro que vai para a URL, mais parecido com um botão de alternância do que com troca de abas. `aria-pressed` é lido por todos os leitores de tela ("Seg, 14 de dezembro, 8 consultas, botão, pressionado").
- Custo aceito: são 7 paradas de Tab. É pouco e previsível.
- Nome acessível de cada dia vem do conteúdo, **sem `aria-label`**: o texto visível, na ordem, mais pedaços `sr-only` que completam a frase: "Seg, 14 de dezembro, 8 consultas"; "Sex, hoje, 18 de dezembro, nenhuma consulta"; "Sex, 25 de dezembro, 3 consultas, feriado: Natal". O nome começa pelo que está escrito no botão e contém todas as palavras visíveis (WCAG 2.5.3, rótulo no nome; o axe cobra com `label-content-name-mismatch`), para quem usa comando de voz poder dizer o que vê. A abreviação do dia fica no nome, mas nunca solta: vem seguida da data por extenso. No DOM ela é "Seg" (o CSS põe em maiúsculas), para o leitor ler como palavra e não soletrar. Só o que é símbolo ("·", "…", "—") ou fica incompleto na frase ("Nenhuma") sai da leitura com `aria-hidden` e é trocado pela versão falada ("carregando", "contagem indisponível", "nenhuma consulta"). O botão é `relative` para os `sr-only` não escaparem da faixa rolável.
- Hoje: `aria-current="date"` além da palavra "HOJE".

### Rótulos

- Todos os campos com `<label>` visível (o rótulo em maiúsculas é estilo, o texto no DOM pode ser "Profissional", "Status", "Buscar paciente" com `uppercase` no CSS).
- Botões ícone com `aria-label` ("Semana anterior", "Próxima semana").
- `<main>`, `<aside>`, `<nav aria-label="Principal">`, `<header>`; um único `<h1>` e o `<h2>` do card.
- `<html lang="pt-BR">` (hoje está `en` em `app/layout.tsx`, ver notas para o engenheiro).

### Região viva (`aria-live`)

- Uma região `aria-live="polite"` `aria-atomic="true"` visualmente escondida (`sr-only`) anuncia o resultado depois de trocar dia, semana ou filtro: "8 consultas em segunda, 14 de dezembro" / "Nenhuma consulta para “ana” em segunda, 14 de dezembro".
- Para a busca, anunciar quando o usuário para de digitar (300 ms), para não ler a cada tecla.
- O intervalo da semana não precisa de região própria se essa frase já inclui o dia; escolher uma das duas para não anunciar em dobro (preferência: só a região `sr-only`).

### Nada só por cor

- Status: rótulo em texto na pílula.
- Hoje: palavra "HOJE". Selecionado: inversão forte de fundo (16,95:1) + `aria-pressed`. Feriado: nome escrito + borda tracejada.
- Cancelada: `line-through` + rótulo "Cancelada".
- "Horário passou": etiqueta em texto.

### Teclado e foco

- Ordem do Tab: sidebar → ‹ → Hoje → › → 7 dias → Profissional → Status → Busca → (fase 4: botões ⋯).
- Anel de foco global, nunca removido.
- Ao navegar de semana, o foco fica no botão clicado (não pular para a lista).

## Textos da interface

| Lugar          | Texto                                                              |
| -------------- | ------------------------------------------------------------------ |
| Eyebrow        | — PAINEL · AGENDA                                                  |
| Título         | Agenda da semana                                                   |
| Navegação      | Semana anterior · Hoje · Próxima semana                            |
| Dias           | SEG TER QUA QUI SEX SÁB DOM · HOJE                                 |
| Contagem       | Nenhuma · 1 consulta · N consultas                                 |
| Filtros        | Profissional · Status · Buscar paciente · Nome do paciente · Todos |
| Título do card | Consultas · {dia abreviado}, {número} {mês}                        |
| Resumo         | Confirmadas N · Aguardando N                                       |
| Etiqueta       | horário passou                                                     |
| Vazio / erro   | ver tabelas acima                                                  |

## Notas para o engenheiro (fora do escopo da designer)

- `app/layout.tsx` já carrega **Geist** e **Geist Mono** via `next/font` (`--font-geist-sans`, `--font-geist-mono`); o tema usa as duas. Não precisa adicionar fonte.
- Trocar `lang="en"` por `lang="pt-BR"` e o `metadata` ("Create Next App") por algo como `title: 'Agenda · Analu'`.
- `app/page.tsx` ainda é o template do Next, com classes `zinc` e `dark:`; será substituído pela tela. As classes `bg-background`/`text-foreground` continuam funcionando (apelidos para `bg` e `ink`).
- Mapa de classes por status deve ser um objeto com strings completas (ver `identidade.md`), para o Tailwind gerar as classes.
