# Identidade visual da Analu

- **Issue:** #9 (design: identidade visual e spec da agenda)
- **Fonte:** protótipo aprovado no Figma Make (tokens de `src/styles.css`, telas em `preview-desktop.png` e `preview-celular.png`). Nenhuma cor foi inventada: os ajustes abaixo só escurecem tons do protótipo para passar no contraste.
- **No código:** `app/globals.css`, bloco `@theme`. Cada token vira classe do Tailwind v4 (ex.: `--color-muted` vira `text-muted`, `bg-muted`, `border-muted`).
- **Tema:** só claro. O protótipo não tem tema escuro, então o bloco `prefers-color-scheme: dark` do template do Next saiu.

## Cores

### Superfícies e linhas

| Token         | Hex                   | Uso                                                                                       |
| ------------- | --------------------- | ----------------------------------------------------------------------------------------- |
| `bg`          | `#F4F3F1`             | Fundo da página (área principal).                                                         |
| `surface`     | `#FAFAF7`             | Fundo da sidebar.                                                                         |
| `card`        | `#FFFFFF`             | Cards, dias da faixa, botões, campos, menu.                                               |
| `line`        | `#E3E2E0`             | Borda de card, dia, botão e divisória do cabeçalho do card.                               |
| `line-2`      | `#EFEFED`             | Divisória entre linhas da lista, hover de botão e de item, fundo do status "Realizada".   |
| `line-strong` | `#8A898E`             | **Novo.** Borda de `<select>` e `<input>` (precisa de 3:1 contra o fundo, ver contraste). |
| `overlay`     | `rgb(29 28 32 / .35)` | Fundo atrás de modal (fase 4).                                                            |

### Texto

| Token   | Hex       | Uso                                                                                                                                                                              |
| ------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ink`   | `#1D1C20` | Texto principal, título, nome do paciente, hora. Fundo do dia selecionado e do botão primário. Foco.                                                                             |
| `ink-2` | `#46454A` | Texto secundário forte: intervalo da semana, texto do status "Realizada", ícone do botão ⋯.                                                                                      |
| `muted` | `#6B6A6F` | **Ajustado** (era `#76757A`). Eyebrow, rótulos dos filtros, contagem do dia, subtítulo da linha.                                                                                 |
| `faint` | `#B8B7BA` | Só decoração: borda tracejada do avatar, borda do dia no hover. **Nunca** para texto sobre fundo claro. Exceção: texto secundário sobre `ink` (dia selecionado), onde dá 8,49:1. |

### Destaque (laranja Analu)

| Token           | Hex       | Uso                                                                                               |
| --------------- | --------- | ------------------------------------------------------------------------------------------------- |
| `accent`        | `#E85D1F` | Só decoração e preenchimento: traço "—" do eyebrow, barra do item atual da sidebar.               |
| `accent-ink`    | `#B9461A` | **Novo.** Laranja para **texto** em fundo claro: rótulo "Hoje" no dia, texto de "Não compareceu". |
| `accent-soft`   | `#FDEEE6` | Fundo do status "Não compareceu".                                                                 |
| `accent-on-ink` | `#F59A6B` | Laranja para texto sobre `ink` (rótulo "Hoje" quando o dia de hoje está selecionado).             |

### Semânticas

| Token        | Hex       | Uso                                                               |
| ------------ | --------- | ----------------------------------------------------------------- |
| `green`      | `#0F7A37` | **Ajustado** (era `#10843B`). Texto de "Confirmada".              |
| `green-soft` | `#E6F4EC` | Fundo de "Confirmada".                                            |
| `green-line` | `#BCDFC8` | Borda da pílula "Confirmadas N" no cabeçalho do card.             |
| `amber`      | `#A15C07` | Texto de "Aguardando confirmação".                                |
| `amber-soft` | `#FDF3E1` | Fundo de "Aguardando confirmação".                                |
| `amber-line` | `#F3DDB4` | Borda da pílula "Aguardando N".                                   |
| `red`        | `#B42318` | Texto de "Cancelada", mensagem de erro, botão de perigo (fase 4). |
| `red-soft`   | `#FDECEA` | Fundo de "Cancelada" e da caixa de erro.                          |

## Cores dos 5 status

Ids de `lib/types.ts`. No Tailwind o `_` vira `-` (ex.: `no_show` → `text-status-no-show`). Como o Tailwind só gera classes que aparecem escritas por inteiro no código, o componente deve ter um mapa fixo `Record<Status, string>` com as classes completas, nunca montar o nome com template string.

| Status (id)             | Rótulo (`STATUS_LABEL`) | Texto                  | Fundo                   | Classes                                                                  |
| ----------------------- | ----------------------- | ---------------------- | ----------------------- | ------------------------------------------------------------------------ |
| `awaiting_confirmation` | Aguardando confirmação  | `amber` `#A15C07`      | `amber-soft` `#FDF3E1`  | `text-status-awaiting-confirmation bg-status-awaiting-confirmation-soft` |
| `confirmed`             | Confirmada              | `green` `#0F7A37`      | `green-soft` `#E6F4EC`  | `text-status-confirmed bg-status-confirmed-soft`                         |
| `completed`             | Realizada               | `ink-2` `#46454A`      | `line-2` `#EFEFED`      | `text-status-completed bg-status-completed-soft`                         |
| `cancelled`             | Cancelada               | `red` `#B42318`        | `red-soft` `#FDECEA`    | `text-status-cancelled bg-status-cancelled-soft`                         |
| `no_show`               | Não compareceu          | `accent-ink` `#B9461A` | `accent-soft` `#FDEEE6` | `text-status-no-show bg-status-no-show-soft`                             |

O status sempre aparece com o rótulo em texto dentro da pílula; a cor só reforça. A linha de uma consulta cancelada também fica riscada (`line-through`), em `muted`, para não depender só da cor.

## Tipografia

Famílias: **Geist** (`font-sans`, padrão do `body`) e **Geist Mono** (`font-mono`). As duas já são carregadas por `next/font` em `app/layout.tsx` (`--font-geist-sans` e `--font-geist-mono`), então não falta nada. Os tokens de família estão em `@theme inline` porque apontam para essas variáveis.

| Token               | Tamanho / altura | Peso e detalhe                        | Uso                                                                                        |
| ------------------- | ---------------- | ------------------------------------- | ------------------------------------------------------------------------------------------ |
| `text-title`        | 28 / 32 px       | 700, `-0.035em`                       | H1 "Agenda da semana" (desktop).                                                           |
| `text-title-mobile` | 22 / 28 px       | 700, `-0.035em`                       | H1 abaixo de 760px.                                                                        |
| `text-day`          | 22 / 26 px       | 600, `-0.03em`                        | Número do dia na faixa.                                                                    |
| `text-title-sm`     | 15 / 20 px       | 600                                   | H2 do card ("Consultas · sex, 18 dez").                                                    |
| `text-body`         | 14 / 20 px       | 400; 500 em nome do paciente e botões | Texto base (`body`), campos, botões.                                                       |
| `text-body-sm`      | 13 / 18 px       | 500, `font-mono`                      | Hora da consulta.                                                                          |
| `text-caption`      | 12 / 16 px       | 400                                   | Contagem do dia, subtítulo da linha, pílulas de status, intervalo da semana (`font-mono`). |
| `text-eyebrow`      | 11 / 16 px       | `font-mono`, maiúsculas, `0.06em`     | Eyebrow ("— PAINEL · AGENDA"), rótulos dos filtros, dia da semana na faixa.                |
| `text-micro`        | 10 / 14 px       | `font-mono`, `0.04em`                 | Iniciais do avatar, etiqueta "horário passou", selo "BETA".                                |

O texto mínimo com conteúdo é 11px e só em `font-mono` maiúsculo; tudo que é lido em frase usa 12px ou mais.

## Raios

| Token             | Valor | Uso                                             |
| ----------------- | ----- | ----------------------------------------------- |
| `rounded-tag`     | 4px   | Etiqueta "horário passou", selo "BETA".         |
| `rounded-item`    | 6px   | Item do menu ⋯ (fase 4).                        |
| `rounded-control` | 8px   | Botões, `<select>`, `<input>`, item da sidebar. |
| `rounded-menu`    | 10px  | Painel do menu ⋯ (fase 4).                      |
| `rounded-card`    | 12px  | Card da lista, dia da faixa.                    |
| `rounded-modal`   | 14px  | Modal (fase 4).                                 |
| `rounded-full`    | 999px | Pílulas de status, avatar. (padrão do Tailwind) |

## Espaçamentos e medidas

A escala é a padrão do Tailwind v4 (`1` = 4px; meios passos como `1.5` = 6px e `2.5` = 10px também existem). Valores do protótipo:

| Onde                      | Valor                   | Classe sugerida     |
| ------------------------- | ----------------------- | ------------------- |
| Padding da área principal | 24px 32px 64px          | `pt-6 px-8 pb-16`   |
| Idem abaixo de 760px      | 16px 14px 80px          | `pt-4 px-3.5 pb-20` |
| Padding da sidebar        | 20px 14px               | `py-5 px-3.5`       |
| Gap entre dias da faixa   | 8px                     | `gap-2`             |
| Padding do dia            | 10px 12px               | `py-2.5 px-3`       |
| Gap entre filtros         | 10px                    | `gap-2.5`           |
| Cabeçalho do card         | 14px 16px               | `py-3.5 px-4`       |
| Linha da lista            | 12px 16px, gap 14px     | `py-3 px-4 gap-3.5` |
| Margem faixa / filtros    | 20px acima, 16px abaixo | `mt-5 mb-4`         |

Medidas com token:

| Token                     | Valor  | Uso                                                                      |
| ------------------------- | ------ | ------------------------------------------------------------------------ |
| `w-sidebar`               | 232px  | Coluna da sidebar.                                                       |
| `max-w-main`              | 1120px | Largura máxima do conteúdo.                                              |
| `h-control`               | 36px   | Altura de `<select>` e `<input>`.                                        |
| `h-button`                | 34px   | Altura dos botões no desktop (Hoje, ‹, ›).                               |
| `h-touch` / `min-h-touch` | 44px   | Alvo de toque mínimo abaixo de 760px.                                    |
| `desktop:`                | 760px  | Breakpoint: estilos de celular por padrão, `desktop:` a partir de 760px. |

## Sombras

| Token         | Valor                                                             | Uso                        |
| ------------- | ----------------------------------------------------------------- | -------------------------- |
| `shadow-menu` | `0 12px 32px -8px rgb(29 28 32/.18), 0 2px 6px rgb(29 28 32/.06)` | Painel do menu ⋯ (fase 4). |

Cards, dias e botões não têm sombra: a separação é só por borda `line`, como no protótipo.

## Foco

Global em `app/globals.css`: `:focus-visible { outline: 2px solid ink; outline-offset: 2px }`. Contraste do anel contra `bg` 15,28:1 e contra `card` 16,95:1. Com o offset, o anel fica fora do elemento, então também aparece no dia selecionado (fundo `ink`). Não remova o outline em nenhum componente.

## Checagem de contraste

Fórmula de luminância relativa da WCAG 2.2. Mínimo: 4,5:1 para texto (até 18px normal / 14px negrito), 3:1 para borda de campo e anel de foco.

### Pares que passam como no protótipo

| Texto           | Fundo                               | Razão   |
| --------------- | ----------------------------------- | ------- |
| `ink`           | `card`                              | 16,95:1 |
| `ink`           | `bg`                                | 15,28:1 |
| `ink`           | `surface`                           | 16,21:1 |
| `ink-2`         | `card`                              | 9,50:1  |
| `ink-2`         | `bg`                                | 8,57:1  |
| `ink-2`         | `line-2` (Realizada)                | 8,25:1  |
| `amber`         | `amber-soft`                        | 4,71:1  |
| `red`           | `red-soft`                          | 5,75:1  |
| `red`           | `card`                              | 6,57:1  |
| branco          | `ink` (dia selecionado)             | 16,95:1 |
| `faint`         | `ink` (contagem no dia selecionado) | 8,49:1  |
| `accent-on-ink` | `ink` ("Hoje" no dia selecionado)   | 7,84:1  |

### Pares que falhavam e o ajuste aplicado

| Par (protótipo)                                       | Antes  | Ajuste                                                    | Depois                                              |
| ----------------------------------------------------- | ------ | --------------------------------------------------------- | --------------------------------------------------- |
| `muted` `#76757A` em `bg`                             | 4,12:1 | `muted` → `#6B6A6F`                                       | 4,84:1 (`card` 5,36; `surface` 5,13; `line-2` 4,66) |
| `muted` `#76757A` em `surface`                        | 4,37:1 | idem                                                      | 5,13:1                                              |
| `green` `#10843B` em `green-soft`                     | 4,22:1 | `green` → `#0F7A37`                                       | 4,80:1 (`card` 5,44)                                |
| `accent` `#E85D1F` em `accent-soft` (Não compareceu)  | 3,08:1 | texto usa o novo `accent-ink` `#B9461A`                   | 4,69:1 (`card` 5,31; `bg` 4,79)                     |
| `accent` `#E85D1F` em `card` (rótulo do dia de hoje)  | 3,49:1 | idem                                                      | 5,31:1                                              |
| `faint` `#B8B7BA` em `card` (linha cancelada riscada) | 2,00:1 | linha cancelada usa `muted` + `line-through`              | 5,36:1                                              |
| Borda do campo `line` `#E3E2E0` em `card`             | 1,29:1 | borda de `<select>`/`<input>` usa `line-strong` `#8A898E` | 3,47:1 (`bg` 3,13)                                  |

`accent` `#E85D1F` continua no tema para decoração (traço do eyebrow, barra da sidebar), onde não carrega informação. Texto branco sobre `accent` dá 3,49:1, então o contador laranja da sidebar do protótipo não entra (a sidebar da fase 3 não tem contador).

Texto desabilitado (itens do menu na fase 4) é isento pela WCAG, mas o motivo do bloqueio deve aparecer em `muted`, que passa.
