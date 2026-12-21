# Diálogos: cancelar e remarcar (fase 5)

- **Issues:** #22 (confirmar cancelamento), #23 (remarcar), #25 (aviso de rollback).
- **Referências:** `docs/design/menu-acoes.md`, `components/agenda/styles.ts`, `lib/appointment-rules.ts` (`suggestRescheduleDate`, `applyAction`), `lib/holidays.ts` (`isClinicClosed`, `holidayName`), `lib/types.ts`.
- **Tokens:** só os de `app/globals.css`. Já existem `rounded-modal`, `bg-overlay`, `shadow-menu`, `h-touch`, `border-line-strong`. Nada novo a propor.
- **Sem biblioteca.** Os dois diálogos usam o mesmo casco.

## Casco comum: elemento nativo `<dialog>` + `showModal()` (recomendado)

Justificativa: `showModal()` já entrega foco preso (o resto da página fica inerte), Esc que fecha (evento `cancel`), camada superior (`top layer`, sem `z-index` nem portal) e `::backdrop`. É menos código à mão e menos risco de erro de foco do que um `div role="dialog"` com armadilha de foco própria. O foco volta sozinho ao elemento que o abriu, mas o ⋯ pode ter sido recriado; por isso o engenheiro deve chamar `.focus()` no ⋯ da linha ao fechar (fallback: `#titulo-lista`, igual ao menu).

Notas para o engenheiro (lógica e ARIA, fora da designer):

- `<dialog aria-labelledby={idTitulo} aria-describedby={idTexto}>`; `role="dialog"` implícito. Abrir com `ref.current.showModal()` num efeito quando o estado "aberto" liga; `close()` ao desligar.
- Foco inicial: `showModal()` foca o primeiro focável; para controlar, usar o atributo `autofocus` no botão desejado (Cancelar: "Manter consulta"; Remarcar: campo "Nova data").
- Clique no fundo: o `<dialog>` recebe o clique com `event.target === dialog` quando clicam no `::backdrop`. Para isso o conteúdo vai num `<div>` interno com o padding; o `<dialog>` fica sem padding.
- Esc dispara `cancel`; tratar como "Voltar" (nada muda). No jsdom `showModal` não existe: o teste precisa de um stub simples em `HTMLDialogElement.prototype`.
- Enquanto salva (Remarcar), Esc e fundo não fecham (`event.preventDefault()` no `cancel`), e o botão principal mostra "Salvando…" com `aria-disabled`.
- Remover do `<body>` rolagem: `body:has(dialog[open]) { overflow: hidden }` ou classe; opcional.

### Medidas e classes (casco)

```
dialog:  m-auto w-[min(440px,calc(100vw-32px))] rounded-modal border border-line bg-card p-0 text-ink shadow-menu backdrop:bg-overlay
  div interno: flex flex-col gap-4 p-5
    h2  título:   text-title-sm font-semibold
    p   texto:    text-body text-ink-2
    ... conteúdo ...
    rodapé:       flex flex-col-reverse gap-2 desktop:flex-row desktop:justify-end
```

- Celular (< 760px): largura `100vw - 32px` (margem de 16px de cada lado), centralizado; botões empilhados em largura total, `h-touch` (44px), botão principal embaixo (`flex-col-reverse` coloca o primeiro do DOM embaixo; ordem do DOM: Voltar, depois principal; ver abaixo). Altura máxima `max-h-[calc(100vh-32px)] overflow-y-auto` para teclado virtual e telas baixas.
- Desktop: botões lado a lado, alinhados à direita, `desktop:h-button` (34px).
- Sem animação de movimento; fade curto opcional, já coberto por `prefers-reduced-motion` no CSS global.
- Foco visível: anel global (`:focus-visible`). Não remover `outline`.

### Botões (classes sugeridas, para `styles.ts`)

| Botão                             | Papel              | Classes                                                                                                                                                                        |
| --------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Voltar / Manter consulta / Fechar | Seguro, secundário | `secondaryButtonClass` (já existe)                                                                                                                                             |
| Cancelar consulta                 | Destrutivo         | `inline-flex h-touch items-center justify-center rounded-control bg-red px-3.5 font-medium text-white hover:bg-red/90 desktop:h-button` (`white` sobre `red` #b42318 = 6,57:1) |
| Salvar nova data                  | Principal (padrão) | `inline-flex h-touch items-center justify-center rounded-control bg-ink px-3.5 font-medium text-white hover:bg-ink-2 desktop:h-button` (mesma cor do dia selecionado)          |
| Desabilitado/salvando             |                    | `aria-disabled="true"`, `cursor-not-allowed`, texto muda para "Salvando…" (nada só por cor)                                                                                    |

Rótulo do destrutivo em texto, com "×" `aria-hidden` antes, como no menu. Ordem do DOM e do Tab: seguro primeiro, ação depois (assim "Voltar" é o primeiro após o título e o destrutivo nunca é o foco inicial).

## 1. Confirmação de cancelamento (#22)

### Anatomia

```
┌────────────────────────────────────────┐ <dialog>
│ Cancelar esta consulta?                │ h2
│ Joana Freitas · qua, 16 dez às 08:00   │ p (paciente, dia, hora)
│ A consulta vai para Cancelada e não    │ p
│ poderá mais ser alterada.              │
│                                        │
│        [ Manter consulta ] [× Cancelar consulta ] │
└────────────────────────────────────────┘
```

### Textos exatos

| Lugar               | Texto                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| Título              | Cancelar esta consulta?                                                                                       |
| Resumo              | {paciente} · {dia da semana curto}, {dia} {mês curto} às {hora} (ex.: "Joana Freitas · qua, 16 dez às 08:00") |
| Aviso               | A consulta vai para Cancelada e não poderá mais ser alterada.                                                 |
| Botão seguro        | Manter consulta                                                                                               |
| Botão destrutivo    | Cancelar consulta                                                                                             |
| Sucesso (já existe) | Consulta de {paciente} cancelada                                                                              |

O aviso reflete D-03 (Cancelada é final). Se mudar a regra, o texto vem junto.

### Comportamento e foco

| Ação              | Efeito                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Abrir             | Item "Cancelar" do menu fecha o menu e abre o diálogo. Foco inicial no botão **Manter consulta** (seguro).                                  |
| Tab / Shift+Tab   | Circula só entre os 2 botões (foco preso; o fundo é inerte).                                                                                |
| Enter / Espaço    | Ativa o botão focado. Enter no foco inicial = manter (nada muda).                                                                           |
| Esc               | Fecha, nada muda, foco volta ao ⋯.                                                                                                          |
| Clique no fundo   | Fecha, nada muda, foco volta ao ⋯.                                                                                                          |
| Manter consulta   | Igual a Esc.                                                                                                                                |
| Cancelar consulta | Fecha o diálogo e chama a ação `cancel` (fluxo existente: "Salvando…" na linha, aviso em `role="status"`, foco por `moveFocusAfterAction`). |

Cancelar sem confirmar não chama a API nem muda status.

### Estados

- Padrão, hover (`hover:bg-line-2` no seguro, `hover:bg-red/90` no destrutivo), foco visível (anel global), ativo (clique executa).
- Desabilitado: não existe; o diálogo só abre com Cancelar habilitado. Se a regra mudou entre abrir o menu e confirmar (D-08), `applyAction` devolve `ok: false` e o aviso de falha existente (`role="alert"`) mostra o motivo; o diálogo já fechou.
- Carregando: depois de confirmar o diálogo fecha; o "Salvando…" fica na linha, como nas outras ações. Vazio e erro de validação: não se aplicam.

## 2. Remarcar (#23)

### Anatomia

```
┌─────────────────────────────────────────────┐ <dialog>
│ Remarcar consulta                           │ h2
│ Joana Freitas · hoje marcada: qua, 16 dez às 08:00 │ p
│                                             │
│ NOVA DATA            (label, eyebrow)       │
│ [ 23/12/2026        ]  input type="date"    │
│ <mensagem de erro/aviso da data>            │ id ligado por aria-describedby
│                                             │
│ NOVO HORÁRIO                                │
│ [ 08:00           v ]  select                │
│ <mensagem de erro do horário>               │
│                                             │
│ A consulta volta para Aguardando confirmação.│ p text-muted
│                                             │
│      [ Voltar ]   [ Salvar nova data ]      │
└─────────────────────────────────────────────┘
```

### Textos exatos

| Lugar                   | Texto                                                                        |
| ----------------------- | ---------------------------------------------------------------------------- |
| Título                  | Remarcar consulta                                                            |
| Resumo                  | {paciente} · marcada para {dia da semana curto}, {dia} {mês curto} às {hora} |
| Rótulo 1                | Nova data                                                                    |
| Rótulo 2                | Novo horário                                                                 |
| Nota                    | Depois de salvar, a consulta volta para Aguardando confirmação.              |
| Botão seguro            | Voltar                                                                       |
| Botão principal         | Salvar nova data (enquanto salva: "Salvando…")                               |
| Sucesso (aviso na tela) | Consulta de {paciente} remarcada para {dia} {mês curto} às {hora}            |

Rótulos são `<label>` visíveis, estilo `eyebrowClass`, como em `Filters.tsx`. Campos usam a `fieldClass` de `Filters.tsx` (`h-touch w-full rounded-control border border-line-strong bg-card px-2.5 text-body desktop:h-control`); mover para `styles.ts` para reaproveitar.

### Campos

- **Nova data:** `<input type="date">` nativo. `min` = hoje em São Paulo (`todayKey(now)`). Valor inicial = `suggestRescheduleDate(appointment, now)` convertido para `DayKey`; o horário inicial do select = hora de parede dessa mesma sugestão.
- **Novo horário:** `<select>` nativo com os horários da clínica, de 30 em 30 minutos, das 08:00 às 17:30 (abertura 8h, fechamento 18h, como `OPENING_HOUR` e `CLOSING_HOUR` em `data/seed.ts`; consultas existentes começam em :00 ou :30). Pedido ao engenheiro: exportar estas constantes (e a lista de horários) de um módulo em `lib/` (ex.: `lib/clinic-hours.ts`) em vez de duplicar o número na UI.
  - Com a data de hoje escolhida, horários que já passaram ficam `disabled` e com o texto "{hora} (já passou)" (aviso em texto, não só cinza). Select nativo desabilitado em `<option>` é suportado por leitores de tela.
- **Domingo e feriado:** `isClinicClosed(dayKey)`. O `input type="date"` não consegue bloquear dias, então o aviso é em texto sob o campo, e **Salvar fica `aria-disabled`** enquanto a data estiver fechada. Texto: "A clínica não atende aos domingos." (domingo) ou "A clínica não atende em {nome do feriado}." (via `holidayName`).

### Validação e erros

Regras (todas ligadas ao campo com erro):

| Situação                                                | Campo           | Mensagem exata                                 |
| ------------------------------------------------------- | --------------- | ---------------------------------------------- |
| Data vazia ou inválida                                  | data            | Escolha uma data válida.                       |
| Data antes de hoje (passado)                            | data            | A data precisa ser hoje ou depois.             |
| Domingo                                                 | data            | A clínica não atende aos domingos.             |
| Feriado                                                 | data            | A clínica não atende em {nome do feriado}.     |
| Data+hora não está no futuro (hoje, horário que passou) | horário         | Escolha um horário que ainda não passou.       |
| Horário não escolhido                                   | horário         | Escolha um horário.                            |
| API recusou (`ok: false`)                               | topo do diálogo | texto do `reason` devolvido, em `role="alert"` |

Mensagens da regra (`applyAction`) existem como "A nova data precisa ser no futuro" etc.; a UI valida antes com as mensagens acima e usa o `reason` só como último recurso.

Mecânica de acessibilidade:

- Cada campo com erro: `aria-invalid="true"` e `aria-describedby="{id da mensagem}"`. A mensagem fica sempre em elemento próprio logo abaixo do campo, com texto `text-caption text-red` e ícone "!" `aria-hidden` antes (não depender só de cor). Contraste `red` sobre `card` 6,57:1.
- Quando validar: ao tentar salvar (clique ou Enter) e, depois do primeiro erro, a cada mudança (o erro some ao corrigir). Não validar ao digitar no primeiro foco.
- Ao tentar salvar com erro: não fecha, foco vai ao **primeiro campo inválido**, e a mensagem é anunciada. Mensagem em contêiner `role="alert"` (ou `aria-live="assertive"`) já montado vazio, para anunciar ao entrar texto.
- Domingo/feriado: é aviso imediato ao mudar a data (a pessoa já vê o motivo antes de salvar); `aria-live="polite"` no contêiner da mensagem.
- A falha do salvamento (API) vira `role="alert"` dentro do diálogo e **não** fecha; o botão volta a "Salvar nova data".

### Foco e teclado

| Ação                         | Efeito                                                                                                                                                                                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abrir                        | Foco inicial no campo **Nova data**.                                                                                                                                                                                                                                       |
| Tab / Shift+Tab              | Data, horário, Voltar, Salvar nova data, e volta (foco preso).                                                                                                                                                                                                             |
| Enter nos campos             | Tenta salvar (envio de `<form method="dialog">`/`onSubmit` com `preventDefault`).                                                                                                                                                                                          |
| Esc, clique no fundo, Voltar | Fecha sem alterar nada; foco volta ao ⋯. Se houver alterações não salvas, nada é perguntado (o diálogo é curto).                                                                                                                                                           |
| Salvar com sucesso           | Fecha; a consulta aparece no novo dia (a lista do dia atual perde a linha), contagem da faixa atualiza, aviso em `role="status"`. Foco: regra existente de `focusTargetAfterAction` (próxima consulta ou título da lista), já que a linha deixa a lista quando o dia muda. |
| Salvar com erro de validação | Não fecha; foco no primeiro campo inválido.                                                                                                                                                                                                                                |

### Estados

- Padrão, hover (campos `hover:border-ink-2`), foco visível (anel global), ativo.
- Desabilitado: botão Salvar `aria-disabled` quando a data é fechada (domingo/feriado) ou está salvando; o motivo aparece em texto sob o campo (não depende de tooltip). Opção de horário que passou fica `disabled` com "(já passou)".
- Carregando: botão "Salvando…", campos `aria-disabled`/`disabled`, Esc e fundo ignorados.
- Vazio: não se aplica (se nenhum horário do dia escolhido for válido, usar o erro "Escolha um horário que ainda não passou." e sugerir outro dia na mensagem: "Hoje não há mais horários. Escolha outro dia.", exibida sob o select).
- Erro: tabela acima.

## 3. Aviso de rollback (#25)

- Mensagem exata, em `role="alert"` no mesmo bloco de falha da tela: **Não foi possível confirmar. A consulta voltou para Aguardando.**
- É texto, com a pílula de status voltando a "Aguardando" (a mudança também se vê pelo texto da pílula, não só pela cor). Estilo igual ao aviso de falha existente (`border-red/30 bg-red-soft text-red`).
- Para outras ações o texto muda o verbo e o status ("Não foi possível cancelar. A consulta continua {status}."); sugerir ao engenheiro derivar de `STATUS_LABEL`.

## Acessibilidade (resumo para revisão)

- `dialog` com nome (`aria-labelledby` = título) e descrição (`aria-describedby` = texto/resumo).
- Foco inicial seguro (cancelar) ou no primeiro campo (remarcar); foco preso; Esc fecha; foco volta ao ⋯ da mesma linha.
- Contraste: `ink` sobre `card` 16,95:1; `ink-2` 9,50:1; `muted` 5,36:1; `red` sobre `card` 6,57:1; branco sobre `red` 6,57:1 e sobre `ink` 16,95:1.
- Nada só por cor: destrutivo = "×" + rótulo "Cancelar consulta"; erro = ícone "!" + texto + `aria-invalid`; horário que passou = texto "(já passou)".
- Alvos de toque 44px no celular (botões, campos).
