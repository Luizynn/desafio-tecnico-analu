# Tarefas da história 07. Grade de horários na semana

- História: [`docs/historias/07-grade-de-horarios.md`](../historias/07-grade-de-horarios.md) (CA-300 a CA-344)
- Decisões: D-68 a D-78 em [`docs/decisoes.md`](../decisoes.md), aprovadas em 2026-12-25. O plano segue as recomendações delas
- Branch: `feat/extras-grade-e-api`
- Caminhos relativos a `apps/web/`, exceto `docs/` e `README.md`, que ficam na raiz

## Antes de começar

- A grade vem depois da história 08 (API real). Começar com a 08 já commitada.
- `AgendaApi` não ganha método e a API fake não muda (D-74). Os testes usam a fake ou uma API montada à mão.
- O bloco mostra o nome do profissional. Não há subcolunas por profissional.
- A visão da semana continua sendo o padrão.
- Almoço e expediente por profissional ficam fora (D-77).

## Prioridade e corte

A história é um extra. Não pode quebrar nenhum critério das histórias 01 a 06 e 08. Se atrasar ou mexer no menu da lista, sai de escopo.

- **Obrigatório** (grade no desktop e no celular, com arraste de mouse): G-T1 a G-T15, G-T18 e G-T19.
- **Bônus:** G-T16 (E2E de mouse, axe e rolagem).
- **Hard core:** G-T17 (arraste por toque na grade).
- **Se faltar tempo, cortar nesta ordem:** (1) toque (G-T17 e a parte de toque de G-T16). Os blocos então não iniciam arraste com `pointerType: 'touch'`, o toque curto continua abrindo o menu e o README diz isso. (2) E2E de mouse (G-T16). O CA-341 fica marcado como não conferido.
- O celular com um dia por vez não se corta sozinho. Sem ele, a grade de 7 colunas rola na horizontal a 320 px (CA-336).
- As tarefas de teste entram falhando de propósito. Só se faz merge com a sequência completa.

## Nomes definidos no planejamento

- `AgendaParams.view`: `'month' | 'schedule'`. Na URL, `schedule` é `visao=horarios`.
- `lib/schedule-layout.ts`: `layoutDay` (topo, altura, trilha e número de trilhas) e `weekHourRange` (faixa de horas).
- `lib/filters.ts`: `filterWeekAppointments`, o filtro sem o dia.
- `lib/drag-target.ts`: `slotAtPoint` (encaixe e ponto pego) e `dragSlotStates`.
- Componentes: `components/agenda/ScheduleGrid.tsx` e `ScheduleBlock.tsx`.
- `hooks/useIsDesktop.ts`: corte de 760 px por `matchMedia`. Sem `matchMedia` (jsdom), vale desktop. A tela desenha 7 dias ou 1, sem duplicar blocos no DOM.

## Tarefas

- [x] G-T1 · designer · docs: especificar o visual da grade de horários (obrigatório)
      CA: 300, 305 a 309, 311, 313, 315, 316, 320, 325, 333, 336, 337 · D: 68, 69, 70, 72, 75, 76, 30
      Arquivos: docs/design/grade-de-horarios.md
      Pronto quando: estão definidos, só com tokens existentes, o controle de três botões (desktop e celular), o card, a coluna de horas, a altura da faixa (48 px ou mais no celular), o topo das colunas, o dia fechado, a linha de "agora", o bloco (cores por status, duas linhas, reticências, ⋯, riscado, salvando, foco), as trilhas, a faixa listrada, os vazios, o carregando, o erro, a origem tracejada, a prévia, o "Indisponível", os cursores e o layout a 320 e 375 px; sem animação

- [x] G-T2 · testes · test: URL, layout dos blocos, faixa de horas e textos da grade (obrigatório)
      CA: 344 (URL, layout, horas), 302, 309 a 316, 340 (frases) · D: 68 a 72, 78
      Arquivos: `__tests__/schedule-url.test.ts` (novo), `__tests__/schedule-layout.test.ts` (novo), `__tests__/filters.test.ts`, `__tests__/schedule-texts.test.ts` (novo)
      Pronto quando: cobertos os valores de `visao` e a ordem na URL, a ida e volta entre as três visões, `changeWeek` mantendo a grade, os casos dos CA-309, 311 e 312 com a entrada embaralhada, a faixa 08:00 a 18:00 e 07:00 a 18:30, `start` inválido ignorado, corte à meia-noite, filtro da semana, nome do bloco, nome das colunas, vazios e anúncios; mesmo resultado em `TZ=UTC` e `TZ=Asia/Tokyo`; falham pelo motivo certo

- [x] G-T3 · engenheiro · feat: regras puras da visão de horários (obrigatório)
      CA: 344 (URL, layout, horas), 310 a 315, 340 · D: 68 a 72, 78
      Arquivos: lib/url-state.ts, lib/schedule-layout.ts (novo), lib/filters.ts, lib/agenda-view.ts, components/agenda/ShortcutsHelpDialog.tsx (só o tipo da visão)
      Pronto quando: os testes de G-T2 passam; a ajuda na grade mostra os textos da semana; typecheck verde; nada muda na semana e no mês

- [x] G-T4 · testes · test: integração da terceira visão e da grade sem ações (obrigatório)
      CA: 300 a 304 (sem o foco no bloco), 305 a 309, 311 a 316, 339, 340 · D: 68 a 72, 78
      Arquivos: `__tests__/agenda-grade.test.tsx` (novo), `__tests__/helpers/agenda-harness.tsx`, `__tests__/agenda-screen.test.tsx` e `e2e/teclado.spec.ts` (ordem do Tab, CA-226)
      Pronto quando: um teste ou mais por critério com os dados da história e relógio falso; o teste antigo de ordem do Tab espera "Horários"; falham pela ausência da grade

- [x] G-T5 · engenheiro · feat: botão "Horários" e navegação da visão (obrigatório)
      CA: 300 a 304 · D: 68, 53, 37
      Arquivos: components/agenda/ViewSwitch.tsx, components/agenda/AgendaScreen.tsx, components/agenda/ScheduleGrid.tsx (novo, só o card e o título)
      Pronto quando: os testes de CA-300 a 303 passam; CA-304 passa até a troca de visão; a grade não mostra a faixa de dias nem a lista no desktop

- [x] G-T6 · engenheiro · feat: grade da semana com colunas, blocos e estados (obrigatório)
      CA: 305 a 309, 311 a 316, 339, 340 · D: 69 a 72, 78
      Arquivos: components/agenda/ScheduleGrid.tsx, components/agenda/ScheduleBlock.tsx (novo), components/agenda/AgendaScreen.tsx, app/globals.css se a spec pedir
      Pronto quando: os testes desses CA passam e a tela segue a spec; a posição vem de `layoutDay`; contagem por `countByDayForStrip`; a linha de "agora" anda com o relógio da tela; sem `role="grid"` e sem região viva nova

- [x] G-T7 · testes · test: menu no bloco, ações, foco e remarcar pelo modal (obrigatório)
      CA: 310, 317 a 321, 304 (foco no bloco) · D: 70, 73, 19, 21, 27, 60
      Arquivos: `__tests__/agenda-grade-menu.test.tsx` (novo)
      Pronto quando: cobertos teclado e mouse no menu, ordem do Tab, foco depois da ação com e sem filtro, salvando, remarcar para a mesma semana e para outra, e "Ver consulta"; falham porque o bloco ainda não é botão

- [x] G-T8 · engenheiro · feat: bloco da grade abre o menu ⋯ (obrigatório)
      CA: 310, 317 a 321, 304 · D: 73, 07, 08, 19, 21, 27
      Arquivos: components/menu/ActionMenu.tsx, components/agenda/ScheduleBlock.tsx, components/agenda/ScheduleGrid.tsx, components/agenda/AgendaScreen.tsx
      Pronto quando: os testes de G-T7 passam e os de `__tests__/action-menu.test.tsx` seguem iguais; o gatilho do menu aceita o bloco sem duplicar regra; o foco depois da ação usa a ordem dos blocos da semana, e não a lista do dia

- [x] G-T9 · testes · test: encaixe, ponto pego e estado das faixas (obrigatório)
      CA: 344 (encaixe e faixas), 323 a 329, 331 a 334 · D: 74, 75, 61, 63
      Arquivos: `__tests__/drag-target.test.ts`, `__tests__/drag-gesture.test.ts`
      Pronto quando: cobertos os inícios do CA-324, a origem, passado, domingo, feriado, fora da duração, fora do atendimento, conflito e as listras dos CA-333 e 334; rolagem automática só vertical quando não há faixa de dias; `TZ=UTC` e `TZ=Asia/Tokyo`; falham pelo motivo certo

- [x] G-T10 · engenheiro · feat: regras puras do alvo na grade (obrigatório)
      CA: 344, 324, 333, 334 · D: 74, 75
      Arquivos: lib/drag-target.ts, lib/drag-gesture.ts
      Pronto quando: os testes de G-T9 passam; usa `validateReschedule` e `rescheduleStart` com o horário da faixa; recebe `now`; `dropTarget` e `dragDayStates` não mudam de comportamento

- [x] G-T11 · testes · test: integração do arrastar na grade com mouse (obrigatório)
      CA: 322 a 335, 342 · D: 74, 75, 77
      Arquivos: `__tests__/agenda-grade-arrastar.test.tsx` (novo), `__tests__/helpers/drag.ts`
      Pronto quando: um teste ou mais por critério; o helper fixa `getBoundingClientRect` por coluna (`data-schedule-day`, faixas de 48 px) e por bloco (`data-top` e `data-height`, em faixas, vindos do layout) e oferece "arrastar paciente para dia e hora"; falham pela ausência do arraste

- [x] G-T12 · engenheiro · feat: arrastar na grade para outro dia e horário (obrigatório)
      CA: 322 a 332, 342 · D: 74, 61, 63, 64, 77
      Arquivos: hooks/useAppointmentDrag.ts, components/agenda/AgendaScreen.tsx, components/agenda/ScheduleGrid.tsx, components/agenda/ScheduleBlock.tsx
      Pronto quando: os testes desses CA passam e `__tests__/agenda-arrastar.test.tsx` segue verde; o soltar chama o mesmo `saveReschedule`; o clique depois do arraste é descartado; o foco vai para o bloco sem rolar a página
      Atenção: hoje o gesto ignora `pointerdown` em botão (`INTERACTIVE_SELECTOR`). Na grade o bloco é botão e alvo. Na lista nada muda

- [x] G-T13 · engenheiro · feat: prévia, indisponíveis e cancelamentos na grade (obrigatório)
      CA: 325, 333 a 335, 339 · D: 75, 74 (item 8), 64, 65, 66
      Arquivos: components/agenda/ScheduleGrid.tsx, components/agenda/ScheduleBlock.tsx, hooks/useAppointmentDrag.ts, components/agenda/AgendaScreen.tsx, app/globals.css se a spec pedir
      Pronto quando: os testes de G-T11 passam todos; segue a spec; atalhos parados; menu aberto fecha; cancela quando o bloco some; `aria-hidden` na prévia; nomes acessíveis iguais

- [x] G-T14 · testes · test: e2e da grade no celular (obrigatório)
      CA: 336, 338 · D: 76, 30, 57
      Arquivos: e2e/grade-celular.spec.ts (novo), e2e/celular.spec.ts se contar dois botões de visão
      Pronto quando: 320 e 375 px sem rolagem horizontal, três botões iguais de 44 px, um dia por vez, busca e vazio do dia, região viva, Voltar do navegador; falham pelo motivo certo
      Atenção: o E2E usa o seed com `FIXED_NOW` (`e2e/fixtures.ts`). Escolher consulta e dia em tempo de execução. Os dados exatos da história ficam nos testes de integração

- [x] G-T15 · engenheiro · feat: um dia por vez na grade no celular (obrigatório)
      CA: 336, 338 · D: 76
      Arquivos: hooks/useIsDesktop.ts (novo), components/agenda/AgendaScreen.tsx, components/agenda/ScheduleGrid.tsx, components/agenda/DayStrip.tsx
      Pronto quando: os testes de G-T14 passam; abaixo de 760 px aparecem a faixa de dias e uma coluna; busca e vazio valem para o dia; a faixa não é alvo do arraste (o gesto não recebe `dayStripRef` na grade); integração de desktop verde

- [x] G-T16 · testes · test: e2e do arraste na grade com mouse, toque e axe (bônus)
      CA: 337, 341 · D: 74, 76, 78
      Arquivos: e2e/grade-arrastar.spec.ts (novo)
      Pronto quando: mouse em 1280 px e toque em 375 px com `hasTouch`; axe com menu aberto, durante e depois do arraste; sem texto selecionado; Esc não muda nada; os cenários de toque que falharem, falham pelo motivo certo
      Atenção: no navegador não se lê a chamada da API. Conferir pela tela. "Recarregar a semana" é buscar de novo, sem recarregar a página, porque a API fake fica na memória

- [x] G-T17 · engenheiro · feat: arrastar por toque na grade do celular (hard core, cortável)
      CA: 337 · D: 73 (item 2), 76 (itens 3 e 4), 64
      Arquivos: hooks/useAppointmentDrag.ts, components/agenda/ScheduleBlock.tsx, components/agenda/ScheduleGrid.tsx
      Pronto quando: os testes de toque de G-T16 passam; segurar 400 ms inicia, deslizar antes disso rola, toque curto abre o menu, rolagem automática só vertical, sem menu de contexto nem seleção
      Feito sem tarefa própria: o toque veio com o gesto que já existia (`useAppointmentDrag`, com o segurar de 400 ms da história 06), adaptado para a grade junto com o mouse em G-T12 e G-T13, inclusive o bloco sem seleção e sem menu de contexto no toque. Os testes de toque de G-T16 e de `e2e/grade-celular.spec.ts` passam

- [x] G-T18 · engenheiro · docs: README com a grade de horários e as decisões D-68 a D-78 (obrigatório)
      CA: 343 · D: 68 a 78
      Arquivos: README.md
      Pronto quando: a seção "Arrastar e soltar" cobre o que o CA-343 pede, inclusive o "Remarcar" como caminho sem arraste; diz que almoço e expediente não aparecem; "Estado na URL" e "Visão do mês" citam `visao=horarios` e os três botões; a tabela traz as D-68 a D-78 com a situação real do aval; o que foi cortado aparece em "O que ficou de fora"

- [ ] G-T19 · qa-pr · revisão da história 07 (obrigatório, sem commit)
      CA: 300 a 344 · D: 68 a 78
      Arquivos: nenhum
      Pronto quando: lint, typecheck, testes, E2E e build rodados; cada CA conferido ou marcado como cortado; histórias 01 a 06 e 08 sem regressão (em especial CA-226, CA-247, CA-254 e o arraste da 06); nenhuma dependência nova; `lib/api.ts` sem método novo; parecer entregue

## Pontos para aval

- D-68 a D-78 devem ser confirmadas antes de G-T3.
- D-69, item 6: no desktop a busca vale para a semana inteira. Pede aval explícito.
- D-73: na grade, o bloco inteiro abre o menu e também arrasta.
