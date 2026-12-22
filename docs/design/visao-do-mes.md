# Visão do mês (extra)

- **Issue:** #50 (história 05, seção 5).
- **Decisões:** D-49 (URL), D-50 (o que cada dia mostra), D-51 (o que fica e o que sai), D-52 (teclado), D-53 (controle "Semana | Mês"), D-54 (dados), D-57 (celular, no lugar da D-55), D-58 (cabeçalho no celular), D-56 (carregando, erro, vazio e anúncio). Também D-12 (domingo e feriado), D-13 (contagem), D-30 (celular) e D-48 (cabeçalho).
- **Referências:** `docs/design/agenda.md` (faixa de dias, card, vazio, erro, cabeçalho), `docs/design/identidade.md` (tokens e contraste), `docs/design/aviso-com-acao.md` (aviso, que não muda), `components/agenda/DayStrip.tsx` (dia da faixa, que a célula segue), `components/agenda/WeekNav.tsx`, `components/agenda/styles.ts`.
- **Tokens:** só os que já existem. Nada novo.

## Onde fica

- **Cabeçalho:** ganha o grupo "Semana | Mês" como primeiro item do bloco de controles, antes de ‹ Hoje › (D-53). Na visão do mês o `h1` é "Agenda do mês", o intervalo é "dezembro de 2026" e ‹ › se chamam "Mês anterior" e "Próximo mês".
- **Filtros:** na visão do mês, só "Profissional", no mesmo lugar e com o mesmo campo de hoje. "Status", "Buscar paciente" e "Limpar filtros" não aparecem (D-51, item 3).
- **Aviso:** no mesmo lugar de sempre, entre os filtros e o card (`aviso-com-acao.md`).
- **Card do mês:** no lugar da faixa de dias e do card da lista do dia, que não existem na visão do mês. Mesma largura e mesma caixa do card do dia.

## Anatomia

Desktop, linha larga:

```
Agenda do mês        [Semana|Mês]  [‹][Hoje][›]  dezembro de 2026  [?]  [Nova consulta]

PROFISSIONAL
[ Todos            ▾ ]

┌ Consultas · dezembro de 2026 ───────────────────────────────── 5 consultas no mês ┐
│  SEG        TER        QUA        QUI        SEX        SÁB        DOM            │
│ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌╌╌╌╌╌╌╌╌┐      │
│ │30      │ │1       │ │2       │ │3       │ │4       │ │5       │ ╎6       ╎      │
│ └────────┘ └────────┘ └────────┘ └────────┘ └────────┘ └────────┘ └╌╌╌╌╌╌╌╌┘      │
│   ...                                                                             │
│ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┏━━━━━━━━┓ ┌────────┐ ┌╌╌╌╌╌╌╌╌┐      │
│ │14      │ │15      │ │16      │ │17      │ ┃18 HOJE ┃ │19      │ ╎20      ╎      │
│ │        │ │        │ │4       │ │        │ ┃1       ┃ │        │ ╎        ╎      │
│ │        │ │        │ │consult…│ │        │ ┃consulta┃ │        │ ╎        ╎      │
│ └────────┘ └────────┘ └────────┘ └────────┘ ┗━━━━━━━━┛ └────────┘ └╌╌╌╌╌╌╌╌┘      │
│   ...                                     ┌╌╌╌╌╌╌╌╌┐                              │
│                                           ╎25      ╎                              │
│                                           ╎Natal   ╎                              │
│                                           └╌╌╌╌╌╌╌╌┘                              │
└───────────────────────────────────────────────────────────────────────────────────┘
```

- "consult…" só abrevia o desenho: na tela o texto é "4 consultas", quebrando em duas linhas quando não cabe, nunca cortado. Na célula estreita (conteúdo com menos de 60 px, de 760 a uns 880 px de janela) aparece só o número, "4", e a palavra continua no nome acessível (ver "Célula (dia)").
- 30 nov e 1 a 3 jan: esmaecidos (outro mês).
- Domingos e 25 dez: borda tracejada (sem atendimento); o feriado mostra o nome.
- Sexta 18: hoje, com "HOJE" e borda `ink`.

Desktop estreito (o bloco não cabe nem na linha de baixo do título): o grupo "Semana | Mês" sobe para uma linha própria, acima da navegação, as duas alinhadas à direita. A navegação (‹ Hoje ›, intervalo, "?", "Nova consulta") nunca se quebra por dentro (D-48, item 3).

```
Agenda do mês
                                                              [Semana|Mês]
                       [‹][Hoje][›]  dezembro de 2026  [?]  [Nova consulta]
```

Celular (abaixo de 760 px):

```
Agenda do mês
[      Semana      |       Mês       ]
[‹][Hoje][›]                      [?]
dezembro de 2026      [Nova consulta]

PROFISSIONAL
[ Todos                            ▾ ]

┌ Consultas · dezembro de 2026 ───────┐
│ 5 consultas no mês                   │
├────┬────┬────┬────┬────┬────┬────────┤
│ S  │ T  │ Q  │ Q  │ S  │ S  │ D      │
├────┼────┼────┼────┼────┼────┼────────┤
│ 14 │ 15 │ 16 │ 17 │(18)│ 19 │ 20     │
│    │    │ [4]│    │ [1]│    │        │
├────┴────┴────┴────┴────┴────┴────────┤
│ 25 · Natal                           │
└──────────────────────────────────────┘
```

## Controle "Semana | Mês"

- **Estrutura:** `role="group"` com `aria-label="Visão da agenda"` e dois `<button type="button">` com `aria-pressed`. Texto visível "Semana" e "Mês", sem `aria-label` (o texto é o nome).
- **Aparência:** os dois botões encostados, formando um controle só (segmentado): o da esquerda com o canto arredondado só à esquerda, o da direita só à direita, a borda do meio compartilhada.
  - Pressionado: `bg-ink text-white border-ink` (o mesmo par do dia selecionado da faixa, 16,95:1).
  - Não pressionado: `bg-card border-line text-ink`, hover `bg-line-2`.
  - A diferença entre os dois estados não é só de matiz: é preenchimento escuro contra fundo claro, e o estado vai para o leitor de tela pelo `aria-pressed`.
- **Medidas:** altura `h-touch` no celular e `desktop:h-button`, `px-3.5`, `font-medium`, como `secondaryButtonClass`. No celular, o grupo ocupa a largura toda e cada botão `flex-1`.
- **Foco:** anel global `:focus-visible`. Num botão pressionado, o anel (`ink`, com offset de 2 px) fica fora do botão e continua visível sobre o fundo da página.
- **Clique no pressionado:** nada acontece; sem estilo de desabilitado (ele continua um botão normal, só que já ativo).

## Intervalo de datas

- Mesma classe de hoje (`font-mono text-caption text-ink-2`, altura dos botões no desktop).
- Texto na visão do mês: mês por extenso e ano, em minúsculas: "dezembro de 2026".
- No desktop, largura mínima do texto mais longo das duas visões ("fevereiro de 2027", 17 caracteres na fonte mono), por exemplo `desktop:min-w-[17ch]`, para os botões não pularem ao trocar de visão ou de mês.

## Card do mês

- **Caixa:** a do card do dia (`rounded-card border border-line bg-card`), `<section>` com `aria-labelledby` no título.
- **Cabeçalho do card:** o mesmo do card do dia (`flex flex-col gap-2 border-b border-line px-4 py-3.5 desktop:flex-row desktop:items-center desktop:justify-between`).
  - Título `h2` "Consultas · dezembro de 2026", `text-title-sm font-semibold`, `tabIndex={-1}` (destino do foco quando ele se perde, D-52, item 5).
  - À direita no desktop (abaixo no celular): o total, "5 consultas no mês", em `text-caption text-muted`. Sem pílulas de status.
  - Mês sem consultas: no lugar do total, "Nenhuma consulta em janeiro de 2027." (ou "… de {profissional} …"), em `text-caption text-muted` (D-56, item 3).
  - Carregando ou com erro: sem total.
- **Corpo:** a grade, com `p-3` no desktop e sem margem no celular.

## Grade (desktop)

- **Estrutura:**
  - `role="grid"` com `aria-labelledby` no título do card; `aria-busy="true"` enquanto alguma semana carrega.
  - Uma linha (`role="row"`) com 7 `role="columnheader"`: texto visível "Seg" a "Dom" (`font-mono text-eyebrow uppercase text-muted`, como a faixa), nome por extenso para o leitor de tela ("Segunda" a "Domingo").
  - Uma linha (`role="row"`) por semana, de 4 a 6, cada uma com 7 `role="gridcell"`. Dentro de cada `gridcell`, um `<button type="button">` que ocupa a célula inteira.
- **Layout:** cada linha é `grid grid-cols-7 gap-1.5`; as linhas ficam em coluna com `gap-1.5`. As colunas dividem a largura por igual, sem largura mínima maior que a do card (a 760 px dá uns 60 px por dia, 44 px de conteúdo, e a contagem mostra só o número).
- **Ordem do Tab:** uma parada só para a grade inteira (tabindex móvel: `tabindex="0"` num dia, `-1` nos outros). Ver "Foco e teclado".

## Célula (dia)

- **Classes base do botão:** `@container relative grid min-h-20 w-full grid-cols-[auto_minmax(0,1fr)] content-start items-baseline gap-x-1.5 gap-y-0.5 rounded-control border px-2 py-1.5 text-left`. O `relative` segura os pedaços `sr-only`, como na faixa; o `@container` deixa a contagem saber a largura da célula; a grade põe "HOJE" ao lado do número sem mudar a ordem do DOM.
- **Conteúdo, de cima para baixo:**
  1. Número do dia (`text-body font-semibold`) e, se for hoje, o rótulo "HOJE" ao lado (`font-mono text-micro uppercase text-accent-ink`).
  2. Contagem (`text-caption font-medium text-ink-2`): "1 consulta", "4 consultas". Pode quebrar em duas linhas ("12" e "consultas"), nunca é cortada nem passa da borda. "consultas" tem 55 px nessa fonte: quando o conteúdo da célula tem menos de 60 px (`@max-[3.75rem]:hidden` na palavra), só o número aparece ("4"). A palavra sai da vista, não da leitura: o nome continua "…, 4 consultas", que contém o número visível. Zero: nada. Carregando: "…". Sem dados: "—" (os dois em `text-muted`).
  3. Nome do feriado, se houver (`text-caption text-muted truncate`, uma linha).
- **Nome acessível:** "{Dia da semana}, {dia} de {mês}, {contagem falada}[, hoje][, feriado: {nome}]" (D-50, item 7). Pode ser montado com o texto visível mais pedaços `sr-only`, como na faixa, desde que contenha todo o texto visível (WCAG 2.5.3). "…" e "—" ficam fora da leitura e entram "carregando" e "contagem indisponível".
- **Estados, que se somam:**
  - **Padrão** (dia do mês, com atendimento): `bg-card border-line`; hover `border-faint` (igual à faixa).
  - **Hoje:** rótulo "HOJE" e `border-ink`; `aria-current="date"`. O rótulo é o que identifica o dia; a borda só reforça.
  - **Sem atendimento** (domingo ou feriado, D-12): `bg-surface border-dashed`. O feriado mostra o nome; o domingo é identificado pela coluna "Dom". A borda tracejada é reforço, não a única pista.
  - **Outro mês** (pontas da grade): número e contagem em `text-muted` e sem `font-semibold`; fundo e borda de um dia normal ou sem atendimento. Não usar `opacity` no texto: o esmaecido tem de continuar com pelo menos 4,5:1.
  - **Foco:** anel global `:focus-visible` (`ink`, 2 px, offset 2 px). Não remover o outline. Em "hoje", o anel fica fora da borda `ink`, separado pelo offset.
  - **Carregando:** "…" na contagem; nenhum esqueleto animado na célula.
  - **Sem dados** (semana com erro): "—" na contagem; a célula continua clicável.
- **Sem:** nomes, horários, pílulas de status, pontos coloridos ou barras de ocupação.

## Calendário no celular (abaixo de 760 px, D-57)

**Integrado à tela (2026-12-22):** sem card no celular. A `section` só tem `desktop:rounded-card desktop:border desktop:bg-card`; no celular título, total, grade e legenda ficam no fundo da página, sem linhas entre os dias (sem `border-r`/`border-b` nas células) e sem `border-t` na legenda. Dia fechado: `bg-line-2/60` com `rounded-control`. Onde o texto abaixo fala em linhas da tabela ou bordas do card no celular, vale esta nota.

É a mesma grade do desktop (estrutura, nomes, tabindex móvel e teclas). Mudam só as classes, com as variantes `max-desktop:`. Não há mais lista.

- **Grade:** `flex` em todas as larguras; `gap-0 p-0` no celular, nas linhas e na grade (`desktop:gap-1.5 desktop:p-3`).
- **Cabeçalho dos dias:** um `aria-hidden` com "S", "T", "Q", "Q", "S", "S", "D" (`desktop:hidden`) e o "Seg" a "Dom" de hoje (`hidden desktop:inline`), mais o nome por extenso em `sr-only`. No celular, centralizado, `px-0 py-2`, `border-b border-line`.
- **Célula:** botão `min-h-[52px]` (com a raiz de 14 px, `min-h-13` daria só 45,5 px), conteúdo em coluna e centralizado, sem raio e sem borda própria no celular, só `border-r border-b border-line` (a sétima coluna sem a direita), para parecer uma tabela.
  1. Número (`text-body font-semibold`) numa caixa `size-6` centralizada. Hoje: `rounded-full bg-ink text-white` (16,95:1), no lugar do rótulo "HOJE" e da borda `ink`, que ficam só no desktop. A palavra "hoje" continua em `sr-only`.
  2. Contagem: só o algarismo (a palavra com `max-desktop:hidden`), em `rounded-tag bg-accent-soft px-1 text-caption font-medium text-accent-ink`. "…" e "—" sem selo, em `text-muted`. Zero: nada, mas a linha fica reservada para a altura não mudar.
  3. Feriado: nome com `max-desktop:sr-only`; número com `underline decoration-dashed underline-offset-4` só nos dias do mês, os mesmos da legenda. Feriado de outro mês (1º de janeiro na grade de dezembro): sem sublinhado, com o feriado só no nome acessível.
- **Sem atendimento:** `bg-line-2` (no lugar de `bg-surface border-dashed`, que somem numa tabela). O domingo é a coluna "D"; o feriado do mês tem o sublinhado e a legenda.
- **Outro mês:** número e contagem em `text-muted`, sem negrito e sem selo. Sem `opacity`.
- **Hover e foco:** hover `bg-line-2` só onde há ponteiro; foco com o anel global por dentro da célula (`max-desktop:focus-visible:-outline-offset-2`, `focus-visible:z-10`), para não ser coberto pelas vizinhas. Sem estado desabilitado: todo dia abre.
- **Legenda de feriados:** abaixo da grade, `desktop:hidden`, um `<ul aria-label="Feriados do mês">` com `px-4 py-3 text-caption text-muted`, um item por feriado dos dias do mês: "25 · Natal". Mês sem feriado: nada. Não recebe foco.
- **Tamanhos:** a 320 px, coluna de cerca de 41×52 px (exceção à D-30 registrada na D-57, atende a WCAG 2.5.8); a 375 px, cerca de 49×52 px. Nada rola na horizontal.
- **Carregando, vazio e erro:** como no desktop. O texto de mês sem consultas perde o `hidden desktop:block`; saem o esqueleto e o bloco com "○".
- **Abrir um dia:** todos abrem; o foco vai para o título do card do dia, que mostra a lista ou o vazio do dia.
- **Contraste:** `accent-ink` sobre `accent-soft` cerca de 4,7:1; `muted` sobre `line-2` cerca de 4,6:1; `ink` sobre `line-2` acima de 14:1. Conferir com o axe.

## Cabeçalho no celular (D-58)

```
Agenda do mês                               28 px
[      Semana      |       Mês       ]      44 px
[‹][Hoje][›]                      [?]       44 px
dezembro de 2026      [Nova consulta]       44 px
```

- 8 px entre as linhas (`gap-2`); `header` de cerca de 184 px a 375 px (antes, cerca de 218 px).
- Sobretítulo "Painel · Agenda": `hidden desktop:block`.
- O bloco da navegação vira `grid grid-cols-[1fr_auto] items-center gap-2 desktop:flex` (mantendo as classes de desktop).
- Grupo ‹ Hoje ›: `ml-auto` vira `desktop:ml-auto`, com `justify-self-start`. "?": `justify-self-end`.
- Intervalo: `order-last`, sem `basis-full` no celular; ocupa a primeira coluna.
- "Nova consulta": `order-last`, sem `basis-full`, `justify-self-end`, `whitespace-nowrap`, altura `h-touch`. Sem o botão, o intervalo fica sozinho na linha.
- Intervalo que não caiba na primeira coluna (semana entre dois anos) quebra em duas linhas, sem corte.
- Ordem do Tab igual: "Semana", "Mês", ‹, "Hoje", ›, "?", "Nova consulta".

## Carregando, erro e vazio

- **Carregando:** a grade com "…" em cada dia que falta; `aria-busy="true"`; sem total (desktop e celular, D-57).
- **Erro** (alguma semana falhou, D-56, item 2):
  - Bloco dentro do card, acima da grade, com `role="alert"`: "!" em `text-red` (`aria-hidden`), título "Não foi possível carregar todas as consultas do mês" (`font-medium text-red`), texto "Verifique a conexão e tente de novo." (`text-muted`) e o botão "Tentar de novo" (`secondaryButtonClass`). Mesmas classes do erro do card do dia, com `py-6` em vez de `py-12`, porque a grade continua embaixo.
  - Os dias da semana que falhou mostram "—"; os outros, a contagem.
  - Celular: o mesmo bloco, acima da grade (D-57).
  - **Foco:** se "Tentar de novo" tinha o foco e a busca dá certo, o bloco some e o foco vai para o título do card do mês (D-52, item 5), em vez de cair no corpo da página. Se a busca falha de novo, o bloco e o foco ficam no botão.
- **Mês sem consultas:** a grade sem nenhuma contagem e o texto no lugar do total (ver "Card do mês"), no desktop e no celular. Sem botão.

## Foco e teclado

- **Entrar na grade:** Tab leva ao dia do `dia` da URL. Depois de andar com as setas, a parada de Tab fica no último dia focado, até o mês mudar.
- **Setas:** → e ← andam pela data (de domingo vai para a segunda de baixo); ↓ e ↑ andam 7 dias. Home e End vão para a segunda e o domingo da linha. Fora da grade, o foco não se move.
- **PageUp e PageDown:** trocam de mês (como ‹ ›) e o foco vai para o mesmo número de dia no mês novo, ou para o último dia (31 jan dá 28 fev).
- **Enter, Espaço e clique:** abrem o dia na visão da semana; o foco vai para o título do card do dia.
- **Atalhos:** com o foco na grade, ← e → são da grade; T, / e ? continuam valendo. T leva o foco para o dia de hoje.
- **Trocar de mês pelos botões:** o foco fica no botão. Se o elemento com foco sumir, o foco vai para o título do card do mês. O mesmo vale para "Tentar de novo" quando o bloco de erro some.
- **Trocar de visão:** o foco fica no botão "Semana" ou "Mês" usado.

## Textos

- Título da página: "Agenda do mês" (semana: "Agenda da semana").
- Intervalo: "dezembro de 2026".
- Botões de navegação: "Mês anterior", "Hoje", "Próximo mês" (nomes acessíveis; os símbolos ‹ e › não mudam).
- Grupo: "Visão da agenda"; botões "Semana" e "Mês".
- Título do card: "Consultas · dezembro de 2026".
- Total: "5 consultas no mês", "1 consulta no mês".
- Vazio: "Nenhuma consulta em janeiro de 2027." e "Nenhuma consulta de Dr. Bruno Fictício em janeiro de 2027.".
- Erro: "Não foi possível carregar todas as consultas do mês" / "Verifique a conexão e tente de novo." / "Tentar de novo".
- Contagem na célula: "1 consulta", "4 consultas" (só "1" e "4" na célula estreita); zero sem texto; "…" e "—".
- Cabeçalho dos dias no celular: "S T Q Q S S D". Legenda de feriados: "25 · Natal", lista "Feriados do mês".
- Rótulo de hoje: "HOJE" (no DOM em minúsculas e em maiúsculas pelo CSS, como na faixa).
- Região viva: "5 consultas em dezembro de 2026", "Nenhuma consulta em janeiro de 2027", "Carregando consultas…".
- Ajuda na visão do mês: ← "Mês anterior", → "Próximo mês", T "Ir para hoje", / "Buscar paciente, na visão da semana", ? "Abrir esta ajuda".

## Contraste

Valores de `identidade.md`:

- `ink` sobre `card` (número do dia, botão "Semana | Mês" não pressionado): 16,95:1.
- Branco sobre `ink` (botão pressionado): 16,95:1.
- `ink-2` sobre `card` (contagem): 9,50:1.
- `muted` sobre `card` (dia de outro mês, feriado, total): 5,36:1. Sobre `surface` (dia sem atendimento): 5,13:1.
- `accent-ink` sobre `card` ("HOJE"): 5,31:1.
- Anel de foco `ink` sobre `card` e sobre `bg`: acima de 3:1.
- A conferir antes de fechar: `accent-ink` sobre `surface` (hoje num domingo ou feriado) e `ink-2` sobre `surface` (contagem num dia sem atendimento). Os dois precisam de pelo menos 4,5:1; se `accent-ink` sobre `surface` ficar abaixo, o rótulo "HOJE" usa `ink` nesse caso.
- Bordas `line` e o tracejado são decoração: nenhum estado depende só delas.

## O que não muda

- A visão da semana inteira: faixa, filtros, lista, menu ⋯, diálogos e avisos.
- O aviso com ação (`aviso-com-acao.md`), o modal "Nova consulta" e o painel de ajuda (só os textos da lista mudam na visão do mês).
- Sem animação ao trocar de visão ou de mês. Sem tokens novos.
