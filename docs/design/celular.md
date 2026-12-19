# Revisão do layout no celular (#24)

- **Escopo:** telas abaixo de 760px (`desktop:` do projeto; o CSS é mobile-first). O pedido cita 640px, mas o corte real do layout é o token `--breakpoint-desktop` (760px); a revisão vale de 320px até 759px.
- **Referências:** `docs/design/agenda.md` (Responsivo), `docs/design/menu-acoes.md`.

## Problema encontrado

"SÁB · HOJE" quebrava em duas linhas. Causa: `components/agenda/DayStrip.tsx` fixava o botão do dia em `w-19` (76px); descontando `px-3` (24px) sobram 52px, e o texto mono de 11px com `tracking 0.06em` precisa de cerca de 73px.

## Ajustes de classes aplicados

| Arquivo                                                   | Mudança                                                    | Motivo                                                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `components/agenda/DayStrip.tsx`, botão do dia            | `w-19` para `w-26` (104px)                                 | Cabe "SÁB · HOJE" (73px) com folga dentro dos 80px úteis. Continua mostrando 3 dias e meio em 375px, o que sugere a rolagem. |
| `components/agenda/DayStrip.tsx`, rótulo do dia da semana | acrescentado `whitespace-nowrap desktop:whitespace-normal` | O rótulo nunca quebra no celular; no desktop pode quebrar para caber nas 7 colunas.                                          |
| `components/agenda/DayStrip.tsx`, contêiner da faixa      | acrescentado `overscroll-x-contain`                        | A rolagem horizontal da faixa não "vaza" para a página nem aciona o gesto de voltar do navegador.                            |

## O que já está certo (não mexer)

- Faixa rolável: `-mx-3.5 px-3.5 overflow-x-auto snap-x snap-mandatory scroll-px-3.5` no contêiner e `snap-start shrink-0` no dia; só a faixa rola, a página não (o `-mx-3.5` cancela o `px-3.5` do `<main>`).
- Alvos de 44px: dia `min-h-touch`; ‹ Hoje › `size-touch`/`h-touch` (`WeekNav.tsx`, `styles.ts`); filtros `h-touch` (`Filters.tsx`); ⋯ `size-touch` e itens do menu `min-h-touch` (`ActionMenu.tsx`).
- Menu cabendo na tela: `w-[min(280px,calc(100vw-16px))]` e `max-h-[calc(100vh-16px)]` no painel; a posição (virar para a esquerda e para cima) é lógica do `usePosition.ts`.
- Linha da consulta: `grid-cols-[44px_1fr_44px]` com `min-w-0` e `truncate` no nome; a pílula e a etiqueta quebram com `flex-wrap`.
- Cabeçalho: `flex-wrap` e o intervalo da semana com `basis-full`.

## Riscos e pedidos (sem mudança feita)

1. **Faixa entre 760px e cerca de 1000px.** Nesse intervalo a sidebar (232px) deixa o `<main>` com 460 a 700px, e a grade de 7 colunas (`desktop:grid-cols-7`) dá 55 a 85px por dia; "SÁB · HOJE" (73px) pode quebrar ou "Dia Nacional de Zumbi..." truncar demais. Sugestão: usar `min-[1000px]:grid min-[1000px]:grid-cols-7` no lugar de `desktop:grid desktop:grid-cols-7` em `DayStrip.tsx` e manter a faixa rolável abaixo disso. Fica para decisão do caso, porque muda o desktop estreito.
2. **Diálogos** (`docs/design/dialogos.md`): largura `min(440px, 100vw - 32px)` e botões empilhados com 44px.
3. **Verificação:** screenshots em 320, 375 e 414px para o PR; conferir com o DevTools que `document.documentElement.scrollWidth <= innerWidth`. Não adicionei `overflow-x-hidden` no `<body>` para não esconder um problema de verdade (nem cortar o anel de foco).
