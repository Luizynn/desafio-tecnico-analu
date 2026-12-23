# Tarefas da história 06. Arrastar e soltar

- História: [`docs/historias/06-arrastar.md`](../historias/06-arrastar.md) (CA-261 a CA-281)
- Decisões: D-61 a D-67 em [`docs/decisoes.md`](../decisoes.md), **pendentes de aval**
- Branch: `feat/arrastar`
- Caminhos relativos a `apps/web/`, exceto `docs/` e `README.md`, que ficam na raiz

## Prioridade e corte

A história entra depois das 01 a 05 e não pode quebrar nenhum critério delas. O menu ⋯ continua sendo o centro do desafio.

- **Obrigatório** (para entregar o "drag n drop" com mouse): A-T1 a A-T6, A-T9 e A-T10.
- **Bônus:** A-T7 e A-T8 (toque e E2E no navegador).
- **Se faltar tempo, cortar nesta ordem:** (1) rolagem automática (CA-280); (2) toque (CA-279). Se o toque sair, as linhas não podem iniciar arraste com `pointerType: 'touch'`, o CA-278 continua em A-T7 e o README (A-T9) diz que o arraste é só com mouse e caneta.
- A-T2, A-T4 e A-T7 entram com testes falhando de propósito. Só se faz merge com a sequência completa.

## Tarefas

- [ ] A-T1 · designer · docs: especificar o visual do arrastar e soltar (obrigatório)
      CA: 274, 265, 279 · D: 65, 64, 30
      Arquivos: docs/design/arrastar.md
      Pronto quando: estão definidos, só com tokens existentes, o fantasma "{hora} · {paciente}" (posição no mouse e acima do dedo no toque, preso na janela), a linha de origem marcada sem perder contraste, os estados de cada dia (origem, válido, inválido com "Indisponível", sob o ponteiro com "Soltar aqui"), inclusive sobre o dia selecionado, feriado e HOJE, os cursores `grab`, `grabbing` e `not-allowed`, e o layout a 320 e 375 px sem rolagem horizontal; textos visuais `aria-hidden`; sem animação; a linha não ganha alça nem muda de layout

- [ ] A-T2 · testes · test: regra do alvo, texto da recusa e geometria do arraste (obrigatório)
      CA: 277, 266, 267 a 271 (textos), 264, 275 · D: 63, 64, 67
      Arquivos: `__tests__/drag-target.test.ts`, `__tests__/drag-gesture.test.ts`, `__tests__/action-feedback.test.ts`, `__tests__/keyboard-shortcuts.test.ts`
      Pronto quando: cobertos os 7 dias do CA-277 (origem, válido, inválidos com o motivo), conflito com `prof-1`, sem conflito se cancelada ou `prof-2`, horário 16:15 (CA-271, `time` vazio nos valores), mesmo resultado em `TZ=UTC` e `TZ=Asia/Tokyo`; quem pode arrastar pela tabela da D-07, data inválida e consulta salvando; frase "A consulta de {paciente} não foi remarcada para {data}. {motivo}"; limiar de 5 px no mouse, 8 px no toque, dia sob o ponteiro a partir dos retângulos; nenhum atalho com `dragging`; testes falhando pelo motivo certo
      Nota: a rolagem automática é testada em A-T7, para o corte não deixar teste falhando

- [ ] A-T3 · engenheiro · feat: regra do alvo e funções puras do arraste (obrigatório)
      CA: 277, 266, 264 · D: 61, 63, 64, 67
      Arquivos: lib/drag-target.ts (novo), lib/drag-gesture.ts (novo), lib/action-feedback.ts, lib/keyboard-shortcuts.ts
      Pronto quando: os testes de A-T2 passam; a regra recebe `now` e as consultas da semana e usa `rescheduleStart` e `validateReschedule` de `lib/reschedule.ts`, sem duplicar regra; "pode arrastar" sai de `getAvailableActions`; o estado dos 7 dias é função pura; `ShortcutContext` ganha `dragging`; nenhuma dependência nova

- [ ] A-T4 · testes · test: integração do arrastar com mouse na agenda (obrigatório)
      CA: 261 a 276 · D: 61 a 66
      Arquivos: `__tests__/agenda-arrastar.test.tsx` (novo), `__tests__/helpers/drag.ts` (novo)
      Pronto quando: um teste ou mais por critério, reaproveitando `gatedApi` e os dados de `__tests__/helpers/agenda-harness.tsx` (com as consultas de teste de cada CA); falham pela ausência do arraste
      Posição dos dias no jsdom: o helper substitui `getBoundingClientRect` por retângulos fixos, escolhidos pelo atributo `data-day` dos botões da faixa (e um para a faixa e outro para ‹ ›), define `PointerEvent` se faltar e oferece `arrastar(paciente, dia)` com `pointerdown`, `pointermove`, `pointerup`, `pointerId`, `pointerType`, `clientX` e `clientY`. O dia sob o ponteiro é calculado pelos retângulos, não por `elementFromPoint`

- [ ] A-T5 · engenheiro · feat: arrastar a consulta com o mouse e remarcar ao soltar na faixa (obrigatório)
      CA: 261 a 273 · D: 61, 62, 63, 64 (itens 1, 2, 4, 5, 8), 66 (item 4), 19, 60
      Arquivos: hooks/useAppointmentDrag.ts (novo), components/agenda/AgendaScreen.tsx, components/agenda/DayStrip.tsx, components/agenda/AppointmentList.tsx, components/agenda/AppointmentRow.tsx
      Pronto quando: os testes de CA-261 a CA-273 passam e os anteriores continuam verdes; linha arrastável com cursor `grab`, ⋯ e botões direito e do meio não arrastam; Esc (com `preventDefault`) e soltar fora dos dias cancelam; recusa antes de mudar mostra o alerta com "Revisar" (`rescheduleReview` com data, horário e erro no campo); `useAppointmentAction.ts`, `lib/api.ts` e `MonthView.tsx` não mudam
      Atenção: - `saveReschedule` faz tudo dentro de `closeDialog`, cujo efeito só roda se havia um diálogo aberto. Extrair o corpo (aplicar, sucesso, falha, recusa, foco) para uma função usada pelo modal e pelo soltar; não chamar `closeDialog` no soltar - o foco depois de soltar segue a D-19 sem rolar a página (`preventScroll` em `focusMenuButton` e `moveFocusAfterAction`), inclusive se o foco estava em outro lugar antes do arraste - apertar na linha não pode tirar o foco de onde está (CA-263) nem selecionar texto

- [ ] A-T6 · engenheiro · feat: aparência, cancelamentos e atalhos durante o arraste (obrigatório)
      CA: 274, 275, 276, 263 · D: 64 (itens 5 e 6), 65, 66, 38, 21
      Arquivos: components/agenda/DragGhost.tsx (novo), components/agenda/DayStrip.tsx, components/agenda/AppointmentRow.tsx, components/agenda/AgendaScreen.tsx, hooks/useAppointmentDrag.ts, hooks/useKeyboardShortcuts.ts, app/globals.css se a spec pedir
      Pronto quando: segue `docs/design/arrastar.md`; os testes de CA-274 a CA-276 passam; atalhos parados durante o arraste; menu ⋯ aberto fecha ao começar; cancela em `pointercancel`, janela sem foco, mudança de largura e linha que some da lista; nomes acessíveis da faixa iguais, nenhum atributo novo nas linhas e nenhuma região viva nova

- [ ] A-T7 · testes · test: e2e do arraste com mouse, toque e rolagem automática (bônus)
      CA: 278, 279, 280 · D: 64, 66, 67, 30
      Arquivos: e2e/arrastar.spec.ts (novo), `__tests__/drag-gesture.test.ts`, `__tests__/agenda-arrastar.test.tsx`
      Pronto quando: mouse em 1280 px e toque em 375 px e 375×560 px com `hasTouch` (eventos de toque do Chromium); axe durante e depois; sem texto selecionado e sem rolagem horizontal; unidade da rolagem automática (48 px das bordas) e integração do segurar 400 ms com relógio falso; os cenários de toque falham pelo motivo certo
      Atenção: o E2E usa o seed com `FIXED_NOW` (`e2e/fixtures.ts`, segunda 14/12 07:00), onde não há Paula Reis nem Márcia Conceição. Escolher a consulta e um dia válido em tempo de execução, sem nomes fixos; os dados exatos dos CA ficam nos testes de integração

- [ ] A-T8 · engenheiro · feat: arrastar por toque e rolagem automática (bônus; cortável)
      CA: 279, 280 · D: 64 (itens 3 e 7), 66 (item 4), 67
      Arquivos: hooks/useAppointmentDrag.ts, lib/drag-gesture.ts, components/agenda/AppointmentRow.tsx, components/agenda/DayStrip.tsx, components/agenda/DragGhost.tsx
      Pronto quando: os testes de A-T7 passam; segurar 400 ms inicia, mover 8 px antes disso rola; `touchmove` não passivo só bloqueia a rolagem com arraste ativo; sem menu de contexto nem seleção; segundo dedo cancela; o menu ⋯ aberto fecha também no toque (não há `mousedown` no toque segurado); rolagem da página e da faixa para ao sair da borda, soltar ou cancelar

- [ ] A-T9 · engenheiro · docs: README com arrastar e soltar e as decisões D-61 a D-67 (obrigatório)
      CA: 281 · D: 61 a 67
      Arquivos: README.md
      Pronto quando: "Checklist do enunciado" cita `desafios/agenda-dragndrop.md` e a linha "Drag n drop, se possível com um calendário" aponta para código e testes (sai o "Em construção"); seção curta "Arrastar e soltar" com tudo o que o CA-281 lista; tabela de decisões com D-61 a D-67 e a situação real do aval; o que foi cortado aparece em "O que ficou de fora"

- [ ] A-T10 · qa-pr · revisão da história 06 (obrigatório, sem commit)
      CA: 261 a 281 · D: 61 a 67
      Arquivos: nenhum
      Pronto quando: lint, typecheck, testes, E2E e build rodados; cada CA conferido ou marcado como cortado; CA das histórias 01 a 05 sem regressão (em especial CA-86, CA-146 a CA-150, CA-224, CA-226, CA-254 e CA-257 a CA-260); nenhuma dependência nova em `package.json`; `lib/api.ts` sem método novo; parecer entregue

## Pontos para aval

- D-61 a D-67 estão pendentes de aval e devem ser confirmadas antes de A-T5.
- O CA-264 e a definição de "Arrasto X para Y" falam em "mais de 5 px"; a D-64 diz "5 px ou mais". O plano segue a D-64.
