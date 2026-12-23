# Arrastar e soltar

- **Issue:** #107 (A-T1).
- **Base:** história 06, D-64 (gesto), D-65 (aparência), D-66 (acessibilidade), D-30 (celular).
- **Código:** `DayStrip.tsx`, `AppointmentRow.tsx`, `DragGhost.tsx` (novo), `app/globals.css`.
- **Tokens:** só os que já existem.

## Anatomia

1. **Linha de origem:** a consulta que está sendo arrastada, no lugar de sempre, com fundo cinza e contorno tracejado (o texto não esmaece).
2. **Fantasma:** cartão flutuante "{hora} · {paciente}".
3. **Alvos:** os 7 dias da faixa.

A linha não ganha alça, ícone, controle nem muda de layout. ‹ Hoje ›, lista e cabeçalho não mudam.

## Linha da consulta (`<li>`)

Somar às classes de hoje:

| Estado                                                      | Classes                                                                                         |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Não arrasta (Cancelada, Realizada, data inválida, salvando) | nenhuma (cursor normal)                                                                         |
| Arrasta                                                     | `cursor-grab pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]`            |
| Sendo arrastada                                             | as de "Arrasta" mais `bg-line-2 outline-dashed outline-2 -outline-offset-2 outline-line-strong` |

- Botão ⋯: a `className` passa a `col-start-3 row-start-1 cursor-default`.
- Sem `touch-none`: deslizar sobre a linha continua rolando a página.
- Sem hover novo na linha.
- O contorno tracejado só dura o arraste. O texto não esmaece: `opacity` derrubaria o contraste abaixo de 4,5:1 e o axe acusa `color-contrast` (CA-278). `bg-line-2` com `text-ink` mantém o contraste.
- No mouse, evitar a seleção de texto e a perda de foco pelo evento (CA-263), não por CSS.

## Fantasma

`aria-hidden="true"`, montado só durante o arraste, `left` e `top` por `style`.

```
pointer-events-none fixed z-50 max-w-[min(240px,calc(100vw-16px))] truncate
rounded-control border border-line-strong bg-card px-3 py-2
text-body font-medium text-ink shadow-menu
```

Texto: `15:00 · Paula Reis`. A hora pode ir em `<span className="font-mono text-body-sm">`. Nome longo termina em reticências.

Posição, com `x`, `y` do ponteiro e `w`, `h` do fantasma:

| Ponteiro       | `left`      | `top`                                                          |
| -------------- | ----------- | -------------------------------------------------------------- |
| Mouse e caneta | `x + 12`    | `y - h - 8` (acima e à direita, para não cobrir "Soltar aqui") |
| Toque          | `x - w / 2` | `y - h - 48` (acima do dedo)                                   |

Depois, prender na janela com 8px de margem: `left` entre `8` e `clientWidth - w - 8`; `top` entre `8` e `clientHeight - h - 8` (`document.documentElement`). Nunca alarga a página.

## Dias da faixa

Durante o arraste, as classes de estado **substituem** as de hoje (sem `hover:`). As classes de base do botão ficam. O estado é o da D-65; "sob o ponteiro" vem do cálculo por retângulos, não de `:hover`.

| Estado                                                | Botão                                                        | Texto                                          |
| ----------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------- |
| Origem (dia selecionado), com ou sem ponteiro em cima | `border-ink bg-ink text-white` (igual a hoje)                | contagem de sempre                             |
| Válido                                                | `border-accent bg-card`                                      | contagem de sempre                             |
| Válido, sob o ponteiro                                | `border-accent bg-accent-soft ring-2 ring-inset ring-accent` | "Soltar aqui" em `font-medium text-accent-ink` |
| Inválido, com ou sem ponteiro em cima                 | `border-line bg-line-2`                                      | "Indisponível" em `text-muted`                 |
| Inválido e feriado                                    | `border-dashed border-line bg-line-2`                        | "Indisponível"; o nome do feriado continua     |

- **Número do dia em inválido:** somar `text-muted` ao `text-day`. Não usar `opacity` no botão.
- **HOJE:** o rótulo continua `text-accent-ink` em válido e inválido, e `text-accent-on-ink` se for a origem.
- **Dia selecionado:** durante o arraste é sempre a origem, então não muda, não ganha texto nem anel.
- O anel é `ring-inset` porque a faixa rola e cortaria um anel externo. Não muda o tamanho do botão.

### Onde entra o texto

"Indisponível" e "Soltar aqui" ocupam o lugar da contagem, sem criar linha nova (a faixa não muda de altura e a lista não pula). A contagem fica com `opacity-0`, e não `hidden` nem `invisible`, para o nome acessível do dia não mudar.

```
span da contagem:  relative text-caption {cor de hoje}
  contagem:        opacity-0   (só quando há rótulo; inclui o <DayCountText>)
  rótulo:          aria-hidden="true"
                   absolute top-0 left-0 whitespace-nowrap
                   desktop:-inset-x-3 desktop:text-center desktop:text-micro desktop:tracking-tight
                   lg:inset-x-auto lg:left-0 lg:text-left lg:text-caption lg:tracking-normal
                   + text-muted  ou  font-medium text-accent-ink
```

Entre 760 e 1023px a coluna tem a partir de uns 59px, por isso o rótulo usa a margem interna do botão e `text-micro`. É a única exceção ao mínimo de 12px da identidade, e só durante o arraste.

## Faixa (contêiner)

Durante o arraste, trocar `snap-x snap-mandatory` por `snap-none`: o encaixe obrigatório faz a rolagem automática pular de dia em dia.

## Cursor e seleção

Com o ponteiro capturado, o cursor de cada dia não vale. Marcar o `<html>` com `data-drag="ativo"`, ou `data-drag="invalido"` quando o ponteiro está sobre um dia inválido, e remover ao soltar ou cancelar. Somar em `app/globals.css`, dentro de `@layer base`:

```css
html[data-drag],
html[data-drag] * {
  cursor: grabbing !important;
  user-select: none;
}

html[data-drag='invalido'],
html[data-drag='invalido'] * {
  cursor: not-allowed !important;
}
```

| Onde                                                          | Cursor        |
| ------------------------------------------------------------- | ------------- |
| Sobre linha que arrasta, parado                               | `grab`        |
| Arrastando, em qualquer lugar (inclusive origem, ‹ › e lista) | `grabbing`    |
| Arrastando, sobre dia inválido                                | `not-allowed` |

## Outros estados

- **Foco visível:** nada muda; o anel global continua onde estava.
- **Carregando:** a linha com "Salvando…" não arrasta.
- **Vazio:** sem linhas, não há o que arrastar.
- **Erro e sucesso:** os avisos de hoje (`aviso-com-acao.md`). Nada novo.
- **Soltar ou cancelar:** fantasma, rótulos, bordas, o contorno tracejado e `data-drag` somem na hora.
- **Sem animação** nem `transition`.

## Celular: 320 e 375px (D-30)

- A faixa continua rolando na horizontal; a página não. Nada novo entra no fluxo.
- O dia tem `w-26` (104px): "Indisponível" e "Soltar aqui" cabem em `text-caption`.
- O fantasma é `fixed`, com largura máxima de 240px e preso na janela.
- Alvos: cada dia tem pelo menos 44px; a linha inteira é a área de pegar.
- Os dias fora da vista são alcançados pela rolagem automática (D-64, item 7). Sem ela (se for cortada), soltam-se os dias visíveis e os demais ficam pelo menu ⋯.

## Acessibilidade

| Par                                                    | Razão          |
| ------------------------------------------------------ | -------------- |
| `muted` sobre `line-2` (inválido)                      | 4,66:1         |
| `accent-ink` sobre `line-2` (HOJE inválido)            | cerca de 4,6:1 |
| `accent-ink` sobre `accent-soft` ("Soltar aqui")       | 4,69:1         |
| `muted` sobre `accent-soft` (contagem e dia da semana) | cerca de 4,7:1 |
| borda `accent` sobre `card` (válido)                   | 3,49:1         |
| borda `line-strong` sobre `card` (fantasma)            | 3,47:1         |

- Inválido e alvo atual têm texto, não dependem só de cor (WCAG 1.4.1). O válido sem ponteiro é só borda, por ser o contrário de "Indisponível".
- Fantasma e rótulos são `aria-hidden`. Nenhum atributo novo nas linhas e nenhuma região viva nova.
- Sem arraste pelo teclado: o caminho é "Remarcar" no menu ⋯ (D-66).

## Textos

| Lugar                     | Texto               |
| ------------------------- | ------------------- |
| Fantasma                  | {hora} · {paciente} |
| Dia inválido              | Indisponível        |
| Dia válido sob o ponteiro | Soltar aqui         |

A recusa ao soltar está na D-63 e usa o alerta de hoje.
