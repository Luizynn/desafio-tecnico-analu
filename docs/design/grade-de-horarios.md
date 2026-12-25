# Grade de horários na semana

- **Tarefa:** G-T1 (história 07, issue #118).
- **Base:** D-68 a D-76 e D-78 (aprovadas em 2026-12-25), D-30 (celular), D-77 (almoço e expediente ficam fora).
- **Referências:** `agenda.md` (card, vazio, erro), `arrastar.md` (cursor, origem, seleção), `visao-do-mes.md` (controle segmentado, contagem estreita), `menu-acoes.md` (menu, que não muda).
- **Código:** `ViewSwitch.tsx`, `ScheduleGrid.tsx` e `ScheduleBlock.tsx` (novos), `AgendaScreen.tsx`, `app/globals.css`.
- **Tokens:** só os que já existem. Uma utilidade nova em `globals.css` (`bg-unavailable`), feita com token existente.

Atenção às medidas: a raiz tem 14px. `h-12` dá 42px, e não 48px. Onde a medida importa, a spec usa px.

## Onde fica

| Parte                       | Desktop (760px ou mais)     | Celular                            |
| --------------------------- | --------------------------- | ---------------------------------- |
| Cabeçalho, filtros e avisos | como na visão da semana     | como na visão da semana            |
| Faixa de dias               | não existe                  | igual à de hoje, acima dos filtros |
| Card da lista               | dá lugar ao card "Horários" | idem                               |
| Colunas                     | 7                           | 1 (o dia da URL)                   |

Sem a faixa, os filtros ganham `mt-5`, como na visão do mês.

## Anatomia

```
┌ card ───────────────────────────────────────────────────────┐
│ Horários · 14 dez – 20 dez                                  │
├─ (vazio ou erro, quando houver) ────────────────────────────┤
│       │ SEG 14  │ QUA 16        │ SEX 18        │ DOM 20    │
│       │         │               │ HOJE          │░░░░░░░░░░░│
│       │ Nenhuma │ 4 consultas   │ 1 consulta    │ Nenhuma   │
│       │         │               │               │ Sem atend.│
├───────┼─────────┼───────────────┼───────────────┼───────────┤
│ 08:00 │         │               │               │░░░░░░░░░░░│
│ 08:30 │         │▌08:30 · Márc… │               │░░░░░░░░░░░│
│       │         │▌Confirmada …  │               │░░░░░░░░░░░│
│ 14:00 │         │               │●──────────────│░░░░░░░░░░░│
│ 15:00 │         │               │▌15:00 · Pau…⋯ │░░░░░░░░░░░│
└───────┴─────────┴───────────────┴───────────────┴───────────┘
```

1. Card com título.
2. Aviso de vazio ou de erro.
3. Coluna de horas.
4. Colunas de dia, cada uma com topo e corpo.
5. Faixas de 30 minutos, blocos, linha de "agora" e prévia.

O desenho mostra quatro dos sete dias, pula horas e abrevia "Sem atendimento".

## Controle "Semana | Horários | Mês"

Mesmo controle segmentado da visão do mês, com três botões nessa ordem.

| Botão    | Canto                      |
| -------- | -------------------------- |
| Semana   | `rounded-l-control`        |
| Horários | `-ml-px` (sem raio)        |
| Mês      | `-ml-px rounded-r-control` |

- Hoje `ViewSwitch.tsx:44` arredonda à direita todo botão que não é o primeiro. Com três, só o último arredonda.
- Pressionado: `border-ink bg-ink text-white`. Os outros: `border-line bg-card text-ink hover:bg-line-2`.
- Altura `h-touch desktop:h-button`. No celular, o grupo ocupa a largura toda e os três têm partes iguais (`flex-1`).
- Foco: anel global, com `focus-visible:z-10`.

## Card

- `<section>` com `rounded-card border border-line bg-card`, no desktop e no celular.
- Cabeçalho: `border-b border-line px-4 py-3.5`. `h2` em `text-title-sm font-semibold`, `tabIndex={-1}`. Sem pílulas.
- Título: "Horários · 14 dez – 20 dez". No celular: "Horários · sex, 18 dez".
- Sem `overflow-hidden`: ele cortaria o anel de foco. Por isso o canto de baixo à direita do card é desenhado pelo corpo da última coluna (o `div` com `data-schedule-day`), que leva `rounded-br-card`. Sem isso, o cinza do domingo ou do feriado sairia do canto arredondado.
- Só a última coluna leva o canto, no desktop (o domingo) e na coluna única do celular. As outras ficam retas. O canto de baixo à esquerda é da coluna de horas, que não tem fundo próprio, então nenhuma coluna usa `rounded-b-card` nem `rounded-bl-card`.
- Por dentro do corpo, as faixas da última coluna ficam num `div` com `overflow-hidden rounded-br-card`, para a listra também respeitar o canto. Os blocos ficam fora desse `div`, e o anel de foco não é cortado.

## Grade

Colunas por `style`: `48px repeat(N, minmax(0, 1fr))`, com N igual a 7 ou 1. Duas linhas: topos e corpos. Cada `section` de dia usa `row-span-2 grid grid-rows-subgrid`, para os topos terem a mesma altura.

### Medidas

| Item                | Valor | Classe                 |
| ------------------- | ----- | ---------------------- |
| Faixa de 30 minutos | 48px  | `h-[48px]`             |
| Coluna de horas     | 48px  | no `grid` acima        |
| 20 faixas           | 960px | a página rola          |
| Separador de coluna | 1px   | `border-l border-line` |

A faixa tem 48px no desktop e no celular. É um valor só para desenhar, soltar e testar. A grade não tem rolagem própria.

### Coluna de horas

- `aria-hidden`.
- Um rótulo por faixa: `h-[48px] border-t pt-[2px] pr-1.5 text-right font-mono text-caption text-muted`.
- O rótulo fica logo abaixo da linha em que a faixa começa.

### Linhas

- Hora cheia: `border-t border-line`.
- Meia hora: `border-t border-line-2`.
- A borda conta dentro dos 48px.

### Topo das colunas

Não é botão. Não tem hover nem foco. É o `h3` da seção.

| Linha            | Conteúdo                     | Classes                                                                                        |
| ---------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- |
| 1                | "Seg 14"                     | dia: `font-mono text-eyebrow uppercase text-muted`; número: `text-body font-semibold text-ink` |
| 2, só hoje       | "HOJE"                       | `font-mono text-eyebrow uppercase text-accent-ink`                                             |
| 3                | contagem                     | `text-caption text-muted`                                                                      |
| 4, se for o caso | "Sem atendimento" ou feriado | `text-caption text-muted break-words`                                                          |

- Caixa: `@container flex min-w-0 flex-col items-center px-[2px] py-2 text-center`.
- Coluna estreita (menos de 76px): a palavra "consultas" sai da vista (`@max-[76px]:hidden`) e fica o número. A leitura não muda.
- Coluna estreita: "Sem atendimento" e o feriado usam `@max-[76px]:text-micro @max-[76px]:tracking-tight`. É uma exceção ao mínimo de 12px, como a do arraste.
- Celular: os itens ficam em linha (`flex-row flex-wrap justify-center gap-x-2`).
- O texto visível é `aria-hidden`. Um `sr-only` traz o nome inteiro da D-78.

### Dia fechado (domingo e feriado)

- Topo e corpo em `bg-line-2`.
- O topo diz o motivo: "Sem atendimento" ou o nome do feriado.
- As faixas não ganham listras fora do arraste.
- Consultas marcadas nesses dias aparecem normais.

### Faixas fora do atendimento e indisponíveis

Antes das 08:00 e a partir das 18:00, a faixa é listrada em todas as colunas. Durante o arraste, a mesma listra marca cada faixa indisponível. É um só sinal para "aqui não dá".

```css
@utility bg-unavailable {
  background-image: repeating-linear-gradient(
    135deg,
    var(--color-line-strong) 0 1px,
    transparent 1px 8px
  );
}
```

A utilidade soma a listra ao fundo que já existe (`card` ou `line-2`). A coluna de horas não é listrada.

### Linha de "agora"

- Só na coluna de hoje, dentro da faixa de horas mostrada.
- `aria-hidden pointer-events-none absolute inset-x-0 z-10 h-[2px] -translate-y-1/2 bg-accent`.
- Ponto no começo: `absolute -left-[3px] -top-[3px] size-[8px] rounded-full bg-accent`.
- Fica por cima dos blocos, para não sumir durante uma consulta.

## Bloco

### Posição

O botão é `absolute`, por `style`:

| Propriedade | Valor                                         |
| ----------- | --------------------------------------------- |
| `top`       | 48px vezes o topo em faixas                   |
| `height`    | 48px vezes a altura em faixas, no mínimo 24px |
| `left`      | largura da coluna vezes trilha / total        |
| `width`     | largura da coluna / total de trilhas          |

- O botão ocupa a medida da tabela acima. É a área de toque.
- O desenho é um `span` interno em `absolute inset-px`. Assim os vizinhos não encostam.
- 30 minutos dão 48px de alvo. 15 minutos dão 24px.
- Altura mínima de 24px (WCAG 2.5.8, alvo mínimo): o bloco é o botão do menu, então uma consulta com menos de 15 minutos fica com 24px de altura. A conta é feita no código (`max(duração / 30 × 48, 24)`, em px, no `style.height`), e não com `min-height` ou `max()` no CSS.
- A altura mínima muda só o desenho. `top`, `data-top` e `data-height` continuam os reais, e as trilhas não mudam: são calculadas pela duração real (`lib/schedule-layout.ts`). Um bloco curto pode passar do seu fim real e cobrir o começo do bloco seguinte na mesma trilha. Esse vizinho fica por cima, porque vem depois no DOM (ordem da D-15).
- Com 24px cabe exatamente a linha 1: 1px de folga (`inset-px`), 1px de borda e 2px de respiro em cima e embaixo, mais os 16px da linha de `text-caption`. Abaixo de 30 minutos não há linha 2 (ver "Classes"). O foco continua o anel global no botão inteiro.

### Trilhas

Lado a lado, todas com a mesma largura. Sem subcolunas por profissional e sem cascata. O nome do profissional está na linha 2.

### Classes

Botão:

```
group @container absolute block text-left rounded-tag focus-visible:z-30
```

Desenho:

```
absolute inset-px flex flex-col overflow-hidden rounded-tag
border border-line border-l-4 px-1 py-[2px]
```

| Texto   | Classes                                                         |
| ------- | --------------------------------------------------------------- |
| Linha 1 | `truncate text-caption font-medium text-ink`                    |
| Linha 2 | `truncate text-caption text-ink-2`                              |
| ⋯       | `absolute top-0 right-1 text-caption text-ink-2`, `aria-hidden` |

- A linha 1 tem `pr-4`, para não passar por baixo do ⋯.
- Bloco com menos de 56px de largura esconde o ⋯ e o `pr-4` (`@max-[56px]:hidden`). O texto vale mais. O botão continua abrindo o menu.
- Linha 1: "{hora} · {paciente}". Linha 2, com 30 minutos ou mais: "{status curto} · {profissional}".
- Status curtos: Aguardando, Confirmada, Realizada, Cancelada, Não compareceu.
- Texto que não cabe termina em reticências. Nada passa da borda.

### Cor por status

Mapa fixo com classes completas, como em `AppointmentRow.tsx:31`.

| Status         | Classes do desenho                                                           |
| -------------- | ---------------------------------------------------------------------------- |
| Aguardando     | `bg-status-awaiting-confirmation-soft border-l-status-awaiting-confirmation` |
| Confirmada     | `bg-status-confirmed-soft border-l-status-confirmed`                         |
| Realizada      | `bg-status-completed-soft border-l-status-completed`                         |
| Cancelada      | `bg-status-cancelled-soft border-l-status-cancelled`                         |
| Não compareceu | `bg-status-no-show-soft border-l-status-no-show`                             |

Cancelada: as duas linhas em `text-muted line-through`. "Salvando…" nunca é riscado.

### Estados

| Estado                    | Aparência                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------ |
| Padrão, não arrasta       | cor do status, `cursor-default`                                                      |
| Arrasta                   | `cursor-grab pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]` |
| Hover                     | desenho com `group-hover:border-y-line-strong group-hover:border-r-line-strong`      |
| Foco visível              | anel global `ink` no botão, por cima dos vizinhos                                    |
| Menu aberto               | desenho com `group-aria-expanded:border-y-ink group-aria-expanded:border-r-ink`      |
| Pressionado               | sem mudança                                                                          |
| Salvando                  | `aria-disabled`, `cursor-not-allowed`, linha 2 "Salvando…"                           |
| Salvando, menos de 30 min | linha 1 termina em "· Salvando…"                                                     |
| Sendo arrastado           | ver "Durante o arraste"                                                              |

Sem `touch-none`: deslizar sobre o bloco continua rolando a página. Sem a etiqueta "horário passou".

## Durante o arraste

Sem fantasma solto e sem animação.

| Parte        | Aparência                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| Origem       | desenho em `bg-line-2 outline-dashed outline-2 -outline-offset-2 outline-line-strong`. Texto sem esmaecer |
| Indisponível | faixa com `bg-unavailable`                                                                                |
| Válida       | sem marca                                                                                                 |

### Prévia

No corpo da coluna sob o ponteiro, no horário do encaixe, com a altura da duração e a largura toda. `aria-hidden`.

```
pointer-events-none absolute inset-x-0 z-20 @container overflow-hidden
rounded-tag border-2 px-1 py-[2px] text-caption font-medium shadow-menu
```

| Alvo     | Classes                                     | Texto                                   |
| -------- | ------------------------------------------- | --------------------------------------- |
| Válido   | `border-accent bg-accent-soft text-ink`     | "10:00 · Paula Reis", `truncate`        |
| Inválido | `border-line-strong bg-card bg-unavailable` | "Indisponível", em `bg-card text-muted` |

- Na coluna estreita, "Indisponível" usa `text-micro tracking-tight`.
- O texto fica à esquerda, para o dedo cobrir menos.
- Sem prévia na origem e fora das colunas.

### Cursores

| Onde                      | Cursor        |
| ------------------------- | ------------- |
| Bloco que arrasta, parado | `grab`        |
| Bloco que não arrasta     | normal        |
| Arrastando                | `grabbing`    |
| Arrastando sobre inválido | `not-allowed` |

Os dois últimos já existem em `globals.css` (`html[data-drag]`), que também impede a seleção de texto.

Ao soltar ou cancelar, prévia, listras do arraste e contorno somem na hora.

## Estados do card

### Vazio

A grade continua desenhada. O aviso fica acima dela, dentro do card:

```
flex flex-col items-center gap-2 border-b border-line px-4 py-6 text-center
```

Título em `font-medium text-ink-2`. Botão com `secondaryButtonClass`.

| Desktop, caso | Texto                                            | Botão          |
| ------------- | ------------------------------------------------ | -------------- |
| Filtros       | Nenhuma consulta com esses filtros nesta semana. | Limpar filtros |
| Busca         | Nenhuma consulta para “{termo}” nesta semana.    | Limpar filtros |
| Sem consultas | Nenhuma consulta nesta semana.                   | não tem        |

No celular valem o título e o texto do vazio da lista do dia (tabela em `agenda.md`), inclusive feriado e domingo. Sem o ícone "○".

### Carregando

- Grade sem blocos, `aria-busy="true"` na `<section>`.
- "…" na contagem de cada coluna.
- Sem esqueleto e sem animação. Sem aviso de vazio.

### Erro

- Acima da grade, `role="alert"`, `border-b border-line px-4 py-6`, centralizado.
- "Não foi possível carregar a agenda" em `font-medium text-red`.
- "Verifique a conexão e tente de novo." em `text-muted`.
- Botão "Tentar de novo".
- Contagens mostram "—".

Recusa e falha ao soltar usam o alerta de hoje, com "Revisar".

## Celular (abaixo de 760px)

- Faixa de dias como hoje. Ela não é alvo do arraste e não muda durante ele.
- Uma coluna. Horas com 48px; o resto é da coluna.
- Coluna com cerca de 245px a 320px e 300px a 375px.
- Nada rola na horizontal. Não usar `min-width` na coluna nem largura fixa no bloco.
- Faixa e bloco de 30 minutos: 48px.
- Blocos curtos ou em trilhas podem ficar abaixo de 44px (exceção da D-76, mínimo de 24px). Com três trilhas a 320px, cada uma tem uns 80px.
- Menu: o de hoje, com itens de 44px, preso na janela por `usePosition`.
- Segurar 400ms inicia o arraste. A página só rola na vertical.

## Acessibilidade

- Sem `role="grid"`. Cada dia é uma `section` com `h3`, ligada por `aria-labelledby`.
- Blocos numa `ul`, na ordem da D-15. Dia sem blocos não tem lista.
- Horas, linhas, faixas, linha de "agora" e prévia são `aria-hidden`.
- Tab: um bloco por parada, por coluna e depois por horário.
- Nome do bloco: "15:00 · Paula Reis, Aguardando confirmação, Dra. Ana Exemplo, sexta, 18 de dezembro, das 15:00 às 15:30". Salvando, acrescenta ", salvando".
- Sem arraste pelo teclado. O caminho é "Remarcar" no menu (WCAG 2.5.7).
- Nenhuma região viva nova.
- Status, dia fechado e alvo inválido têm texto. Faixa indisponível tem listra, e não só cor.

### Contraste

| Par                                        | Razão          |
| ------------------------------------------ | -------------- |
| `ink` nos fundos de status (linha 1)       | 13,9:1 ou mais |
| `ink-2` nos fundos de status (linha 2)     | 8,2:1 ou mais  |
| `muted` sobre `red-soft` (Cancelada)       | cerca de 4,7:1 |
| `muted` sobre `line-2` (topo fechado)      | 4,66:1         |
| `accent-ink` sobre `line-2` (HOJE fechado) | cerca de 4,6:1 |
| `muted` sobre `card` (horas, contagem)     | 5,36:1         |
| listra `line-strong` sobre `card`          | 3,47:1         |
| listra `line-strong` sobre `line-2`        | cerca de 3:1   |
| linha `accent` sobre `card`                | 3,49:1         |
| borda `accent` da prévia sobre `card`      | 3,49:1         |

As razões "cerca de" são calculadas. Conferir com o axe (CA-341).

## Textos

| Lugar        | Texto                                 |
| ------------ | ------------------------------------- |
| Controle     | Semana · Horários · Mês               |
| Grupo        | Visão da agenda                       |
| Título       | Horários · 14 dez – 20 dez            |
| Topo         | Seg 14 · HOJE · 4 consultas · Nenhuma |
| Dia fechado  | Sem atendimento, ou o nome do feriado |
| Bloco        | {hora} · {paciente}                   |
| Salvando     | Salvando…                             |
| Prévia       | {hora} · {paciente} ou Indisponível   |
| Vazio e erro | ver "Estados do card"                 |

Recusas seguem a D-74. Anúncios seguem a D-78.

## O que fica de fora

- Almoço e expediente por profissional (D-77). Nada é desenhado para eles.
- A grade como visão padrão. O padrão continua sendo "Semana".
- Topo das colunas fixo na rolagem. Ele cobriria faixas durante o arraste.
