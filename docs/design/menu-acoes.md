# Menu de ações ⋯ da consulta (fase 4)

- **Issue:** #15 (design: menu de ações)
- **Referências:** `docs/design/identidade.md`, `docs/design/agenda.md`, `components/agenda/AppointmentRow.tsx`, `components/agenda/styles.ts`, `lib/appointment-rules.ts` (`getAvailableActions`), `lib/types.ts` (`ACTION_LABEL`), padrão [Menu Button do WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/).
- **Tokens:** só os de `app/globals.css`. Não falta nenhum token; nada novo a propor.
- **Sem biblioteca de dropdown.** Posição, foco e teclado são escritos à mão.

## Anatomia

```
linha da consulta
 ... (Status)  [⋯]  <- botão, size-touch no celular / size-8 no desktop
                 │
                 ▼  portal em <body>, position: fixed
        ┌──────────────────────────────┐  role="menu"
        │ Confirmar                    │  role="menuitem"
        │ Remarcar                     │
        ├──────────────────────────────┤  divisória decorativa (borda)
        │ × Cancelar                   │  destrutiva
        ├──────────────────────────────┤
        │ Realizada                    │
        │ Não compareceu               │
        └──────────────────────────────┘
```

### 1. Botão ⋯ (substitui o `<span aria-hidden>` reservado em `AppointmentRow.tsx`, linhas 75 a 79)

- `<button type="button">` com o mesmo tamanho do espaço reservado: `size-touch desktop:size-8`, `shrink-0`, mesma posição de grade (`col-start-3 row-start-1`). O layout da linha não muda.
- Ícone "⋯" (três pontos, SVG ou caractere) em `text-ink-2`, `aria-hidden="true"`, centralizado (`inline-grid place-items-center`).
- **Rótulo acessível:** `aria-label="Ações da consulta de {paciente} às {hora}"`, com `{paciente}` = `patientName` e `{hora}` = `formatClinicTime(...)` no formato da lista (ex.: "Ações da consulta de Joana Freitas às 08:00"). Cada botão da página tem nome único.
- ARIA: `aria-haspopup="menu"`, `aria-expanded="true|false"`, `aria-controls="{id do menu}"` (só quando aberto).
- Classes sugeridas:
  `inline-grid size-touch shrink-0 place-items-center rounded-control text-ink-2 hover:bg-line-2 aria-expanded:bg-line-2 desktop:size-8`

### 2. Painel do menu

- Renderizado por portal em `document.body`, `position: fixed`, para não ser cortado pelo `overflow` do card nem pela faixa rolável.
- `role="menu"`, `aria-labelledby="{id do botão}"` (o nome do menu repete o rótulo do botão), `tabindex="-1"`.
- Classes sugeridas:
  `fixed z-50 w-[min(280px,calc(100vw-16px))] rounded-menu border border-line bg-card p-1 shadow-menu desktop:w-60`
- Ordem fixa, a mesma de `ACTIONS` em `lib/types.ts`: **Confirmar, Remarcar, Cancelar, Realizada, Não compareceu**. As 5 ações aparecem sempre; as indisponíveis ficam desabilitadas (não somem).
- Textos dos itens vêm de `ACTION_LABEL`. Não repetir texto no componente.

### 3. Item

- `<button role="menuitem" type="button" tabindex="-1">` (ou `<div role="menuitem">`), `w-full text-left`, `rounded-item px-3 py-2`.
- Estrutura: rótulo da ação (`text-body font-medium`) e, só quando desabilitado, uma segunda linha com o motivo (`text-caption text-muted`).
- Classes base: `flex w-full flex-col items-start rounded-item px-3 py-2 text-left text-body font-medium text-ink min-h-touch desktop:min-h-control`
- Divisórias: `border-t border-line` com `mt-1 pt-... ` no item **Cancelar** e no item **Realizada** (decorativas, sem `role="separator"` para não entrar na contagem de itens). Isolam Cancelar visualmente, sem depender de cor.

## Estados do botão ⋯

| Estado                    | Aparência                                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Normal                    | transparente, ícone `ink-2`.                                                                                      |
| Hover                     | `bg-line-2`.                                                                                                      |
| Foco visível              | anel global (`:focus-visible`, `ink` 2px, offset 2px). Não remover nem trocar por borda.                          |
| Ativo (Enter/Espaço)      | Mantém `bg-line-2` enquanto o menu está aberto (`aria-expanded="true"`), para mostrar de qual linha é o menu.     |
| Desabilitado              | **Não existe.** O botão ⋯ sempre abre, mesmo em consulta cancelada ou realizada, porque o menu mostra os motivos. |
| Carregando / vazio / erro | Não se aplicam ao botão. Erro de ação: ver "Resultado da ação".                                                   |

## Estados do item

| Estado                            | Aparência                                                                                                                                                                                                               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal (habilitado)               | `text-ink`, fundo transparente.                                                                                                                                                                                         |
| Hover / foco do menu (habilitado) | `bg-line-2`. O foco por teclado é dado pelo foco real do DOM (`item.focus()`), então o anel global aparece. Usar `focus-visible:outline-offset-[-2px]` para o anel ficar dentro do painel e não ser cortado pelo `p-1`. |
| Ativo (Enter/Espaço no item)      | Executa a ação e fecha o menu. Sem estilo extra.                                                                                                                                                                        |
| Cancelar (destrutiva)             | `text-red`, hover/foco `bg-red-soft` (`red` sobre `red-soft` 5,75:1; sobre `card` 6,57:1).                                                                                                                              |
| Desabilitado                      | Ver abaixo.                                                                                                                                                                                                             |

### Item desabilitado: o motivo em texto

Regra: **toda ação desabilitada mostra o motivo escrito dentro do próprio item**, sem tooltip e sem depender de hover. O texto vem de `ActionAvailability.reason` (`getAvailableActions` em `lib/appointment-rules.ts`). O componente não inventa nem reescreve motivos; mostra a string que a regra devolve.

Como fica:

```
Confirmar                      <- text-muted (rótulo)
A consulta já está confirmada  <- text-caption text-muted (motivo)
```

- Rótulo e motivo em `text-muted` (`#6B6A6F`, 5,36:1 sobre `card`; passa 4,5:1 mesmo sendo texto desabilitado, que a WCAG isenta). Sem `opacity-50`: reduzir opacidade derruba o contraste do motivo.
- Marcas além da cor: segunda linha de texto com o motivo, cursor `cursor-not-allowed`, sem fundo no hover. O texto do motivo é o que o usuário lê; a cor cinza só reforça.
- ARIA: `aria-disabled="true"` (não o atributo `disabled`), e `aria-describedby` apontando para o `<span id>` do motivo. O nome do item vem do conteúdo (sem `aria-labelledby`) e é só a ação: o `<span>` do motivo tem `aria-hidden="true"`, então fica fora do nome mas continua lido como descrição (WCAG 2.5.3: o nome é o texto visível da ação, e o motivo não é lido duas vezes). Assim, quando todos os itens estão desabilitados e as setas passam por eles (D-21), o leitor de tela lê "Confirmar, desabilitado, A consulta já está confirmada". Ativar um item desabilitado (clique, Enter, Espaço) não faz nada e não fecha o menu.
- Classes sugeridas (item): `cursor-not-allowed text-muted` e, no motivo: `text-caption font-normal text-muted`.

Motivos que a regra devolve hoje (lista de referência para revisão e testes; a fonte é o código):

| Ação                              | Motivo (`reason`)                                                                                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qualquer ação, consulta Cancelada | "Consultas canceladas não podem ser alteradas"                                                                                                                              |
| Qualquer ação, consulta Realizada | "Consultas realizadas não podem ser alteradas"                                                                                                                              |
| Confirmar                         | "A consulta já está confirmada" (status Confirmada); "Só consultas aguardando confirmação podem ser confirmadas" (Não compareceu); "A consulta já começou" (horário passou) |
| Realizada / Não compareceu        | "A consulta ainda não começou" (horário futuro); "A falta já foi registrada" (Não compareceu)                                                                               |
| Data inválida (D-11)              | "Data da consulta inválida", em todas as 5 ações                                                                                                                            |

Os motivos de Remarcar e Cancelar só aparecem nos estados finais (Cancelada e Realizada) e são os dois primeiros da tabela. Se o motivo ficar longo, quebra em até 2 linhas (`text-wrap`), nunca truncado: o motivo não pode ser cortado.

### Cancelar sem depender só de cor

Além de `text-red`:

1. Posição isolada, com divisória acima e abaixo.
2. Ícone "×" (`aria-hidden`) antes do rótulo, `text-red`. O rótulo "Cancelar" continua em texto.
3. A consequência aparece no passo seguinte (confirmação/modal da fase 4), não no menu.

Quando desabilitada, vira `text-muted` como qualquer outro item (sem vermelho, para não parecer clicável).

## Comportamento de abertura e foco (APG Menu Button)

**Botão:**

| Tecla / ação                           | Efeito                                      |
| -------------------------------------- | ------------------------------------------- |
| Clique, Enter, Espaço, Seta para baixo | Abre e foca o **primeiro item habilitado**. |
| Seta para cima                         | Abre e foca o **último item habilitado**.   |
| Clique com o menu aberto               | Fecha e devolve o foco ao botão.            |

**Dentro do menu:**

| Tecla                                         | Efeito                                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Seta para baixo / cima                        | Move entre os itens **habilitados**, com volta ao início/fim (D-21). Se todos estiverem desabilitados, percorre todos para o motivo ser lido. |
| Home / End                                    | Primeiro / último item.                                                                                                                       |
| Enter / Espaço                                | Ativa o item habilitado, fecha o menu.                                                                                                        |
| Esc                                           | Fecha e foca o botão ⋯.                                                                                                                       |
| Tab / Shift+Tab                               | Fecha o menu; o foco segue para o próximo/anterior elemento a partir do botão.                                                                |
| Clique fora, rolagem da página, redimensionar | Fecha. Clique fora não rouba o foco do elemento clicado.                                                                                      |

- **Ao abrir:** foco no primeiro item habilitado. Se nenhuma ação estiver habilitada (consulta cancelada, realizada ou com data inválida), foco no **primeiro item** (desabilitado), para o leitor de tela ler o motivo imediatamente.
- **Ao fechar** (Esc, Tab, ação concluída, clique no botão): o foco volta ao botão ⋯ da mesma linha. Se a linha deixou de existir (por exemplo, o filtro de status a tirou da lista), o foco vai para o título da lista (`#titulo-lista`, com `tabIndex={-1}`), e a região viva anuncia o resultado.
- Só um menu aberto por vez: abrir outro fecha o anterior.
- Itens `tabindex="-1"` (o foco é movido por código); o painel nunca entra na ordem do Tab.

## Bordas da tela

Posição calculada com `getBoundingClientRect()` do botão, no momento da abertura (e recalculada em `resize`; rolagem fecha o menu).

- **Horizontal (padrão):** borda esquerda do painel alinhada à esquerda do botão. Se `left + largura > innerWidth - 8`, **vira para a esquerda**: borda direita do painel alinhada à direita do botão. No celular o botão está na ponta direita da linha, então vira quase sempre. Se ainda assim não couber, `left = 8px` (nunca cortado).
- **Vertical (padrão):** abaixo do botão, com 4px de distância (`top = rect.bottom + 4`). Se não houver espaço (`rect.bottom + 4 + altura > innerHeight - 8`) e houver mais espaço acima, **abre para cima** (`bottom = innerHeight - rect.top + 4`). Isso vale principalmente para o último item da lista e para linhas perto do fim da tela.
- Se não couber nem acima nem abaixo (tela muito baixa): `max-h-[calc(100vh-16px)] overflow-y-auto`, posicionado a 8px da borda.
- Margem mínima de 8px até qualquer borda da janela.
- Medir a altura real do painel depois de montar (antes de pintar, `useLayoutEffect`) para decidir cima/baixo; esconder com `invisible` até posicionar, para não piscar no canto.
- Sem animação de movimento. Se houver fade curto, ele respeita `prefers-reduced-motion` (já tratado no CSS global).

## Responsivo (abaixo de 760px)

- Botão ⋯: `size-touch` (44×44px), na coluna 3 da grade da linha (como já reservado).
- Itens: `min-h-touch` (44px); `py-2` nos itens com motivo cresce além disso conforme o texto.
- Painel: largura `min(280px, 100vw - 16px)`; no desktop, `w-60` (240px). Nunca maior que a tela, nunca cortado na borda (regra de borda acima).
- Texto do motivo quebra linha em vez de truncar.
- Sem folha inferior (bottom sheet) nem tela cheia: o mesmo menu flutuante serve nas duas larguras.

## Acessibilidade (resumo para revisão)

- Rótulo do botão: "Ações da consulta de {paciente} às {hora}".
- Contraste: itens `ink` sobre `card` 16,95:1; Cancelar `red` sobre `card` 6,57:1 e sobre `red-soft` 5,75:1; desabilitado e motivo `muted` sobre `card` 5,36:1; `ink-2` do ícone sobre `card` 9,50:1.
- Foco sempre visível (anel global); no painel, `outline-offset` negativo para não ser cortado.
- Nada só por cor: desabilitado = texto do motivo; destrutiva = ícone "×" + divisória + rótulo; menu aberto = `aria-expanded` + fundo no botão.
- Leitor de tela: `role="menu"`/`menuitem`, `aria-disabled`, `aria-describedby` do motivo. Não usar `title` como único meio de informar o motivo.

## Resultado da ação

- Ação com sucesso: menu fecha, a linha atualiza (pílula de status nova) e a região viva `sr-only` anuncia, por exemplo, "Consulta de Joana Freitas confirmada".
- Ação recusada (`applyAction` devolveu `ok: false`, por exemplo, o horário chegou com o menu aberto): menu fecha, e a região viva anuncia o `reason` devolvido, com o menu da linha recalculado na próxima abertura. Sem modal de erro.
- **Remarcar** e **Cancelar** abrem confirmação/modal conforme as próximas issues da fase 4; este spec cobre só o menu.

## Textos da interface

| Lugar             | Texto                                                        |
| ----------------- | ------------------------------------------------------------ |
| Rótulo do botão   | Ações da consulta de {paciente} às {hora}                    |
| Itens             | Confirmar · Remarcar · Cancelar · Realizada · Não compareceu |
| Motivos           | exatamente o `reason` de `getAvailableActions`               |
| Anúncio (sucesso) | Consulta de {paciente} {status em minúsculas}                |

## Notas para o engenheiro (lógica, estado e ARIA; fora do escopo da designer)

- Não existe `ACTION_LABEL` de "status resultante"; para o anúncio use `STATUS_LABEL` do novo status.
- O foco no primeiro item habilitado deve vir de `getAvailableActions(appointment, now)` calculado **ao abrir** (com o `now` do momento), não ao renderizar a linha.
- Se `applyAction` falhar ao ativar, não deixar o menu aberto com dados velhos.
- Mapa de classes (ex.: item normal / desabilitado / destrutivo) deve ser objeto com strings completas, para o Tailwind gerar as classes; sugestão de lugar: `components/agenda/styles.ts`.
