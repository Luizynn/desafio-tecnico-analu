# História 01. Regras do menu de ações e cálculo da semana

- **Data:** 2026-12-18
- **Issue:** #2 (docs: registrar decisões de borda das regras)
- **Prioridade:** obrigatória. Base para o menu ⋯ e para a faixa da semana.
- **Decisões usadas:** D-01 a D-09 e D-11 em `docs/decisoes.md`. A D-10 (dados do mock) explica por que as linhas 3 e 5 da D-07 só aparecem nos testes de unidade.

## História

**Como** recepcionista da clínica,
**quero** que o menu ⋯ de cada consulta mostre só as ações que fazem sentido para o status dela e para o horário (já passou ou ainda não),
**para** agir sobre a agenda da semana sem erro e sem sair da tela.

**Como** recepcionista da clínica,
**quero** ver a semana de segunda a domingo no horário de São Paulo, mesmo que meu computador esteja em outro fuso,
**para** que cada consulta apareça no dia certo e a contagem de cada dia esteja correta.

## Fora do escopo desta história

- Comportamento de teclado, foco e ARIA do dropdown (fica numa história separada).
- Modal de remarcar, confirmação ao cancelar, URL, celular e atualização otimista (bônus, numa história própria).
- Histórico de mudanças de status.

## Nomes no código

Os critérios usam os nomes da tela. Nos testes, use os nomes de `lib/`:

- Status (`lib/types.ts`): Aguardando confirmação = `awaiting_confirmation`, Confirmada = `confirmed`, Realizada = `completed`, Cancelada = `cancelled`, Não compareceu = `no_show`.
- Ações (`lib/types.ts`): Confirmar = `confirm`, Remarcar = `reschedule`, Cancelar = `cancel`, Realizada = `mark_completed`, Não compareceu = `mark_no_show`.
- "Calculo as ações habilitadas" = `getAvailableActions(appointment, now)`. "Já passou" = `isPast(appointment, now)` (`lib/appointment-rules.ts`).
- "Aplico uma ação" = `applyAction(appointment, action, now)`. "Remarco para X" = `applyAction(appointment, 'reschedule', now, newStart)`. "Recebo um erro" = resultado `{ ok: false, reason }`.
- "Data sugerida" = `suggestRescheduleDate(appointment, now)`, que devolve um `Date`.
- Semana (`lib/week.ts`): "dia em São Paulo" = `toDayKey(instant)`, "dia de hoje" = `todayKey(now)`, "semana do dia" = `weekDays(startOfWeek(day))`, "próxima/anterior" = `addWeeks(weekStart, 1)` / `addWeeks(weekStart, -1)`, "contagem por dia" = `countByDay(appointments, weekStart)`.

## Valores fixos usados nos critérios

- `agora` (parâmetro `now` no código) = `2026-12-18T14:00:00-03:00` (sexta-feira, em São Paulo), que é `2026-12-18T17:00:00.000Z`.
- A semana de `agora` vai de segunda `2026-12-14` a domingo `2026-12-20`.
- "Consulta no passado" = início `2026-12-18T10:00:00-03:00`. "Consulta no futuro" = início `2026-12-18T16:00:00-03:00`.
- As datas com `-03:00` nos critérios são só para facilitar a leitura no horário de São Paulo. O modelo guarda `start` como ISO 8601 em UTC (`IsoUtcDateTime`), então as comparações nos testes devem usar o mesmo instante em UTC (por exemplo, `2026-12-22T09:00:00-03:00` é `2026-12-22T12:00:00.000Z`).

## Critérios de aceite

### A. Tabela de ações (oráculo: D-07)

**CA-01. Aguardando confirmação no futuro**
Dado uma consulta "Aguardando confirmação" que começa às 16:00 e `agora` às 14:00,
Quando calculo as ações habilitadas,
Então Confirmar, Remarcar e Cancelar estão habilitadas, e Realizada e Não compareceu estão desabilitadas.

**CA-02. Confirmada no futuro**
Dado uma consulta "Confirmada" no futuro,
Quando calculo as ações habilitadas,
Então só Remarcar e Cancelar estão habilitadas.

**CA-03. Aguardando confirmação no passado**
Dado uma consulta "Aguardando confirmação" que começou às 10:00 e `agora` às 14:00,
Quando calculo as ações habilitadas,
Então Remarcar, Cancelar, Realizada e Não compareceu estão habilitadas, e Confirmar está desabilitada.

**CA-04. Confirmada no passado**
Dado uma consulta "Confirmada" no passado,
Quando calculo as ações habilitadas,
Então Remarcar, Cancelar, Realizada e Não compareceu estão habilitadas, e Confirmar está desabilitada.

**CA-05. Realizada, no passado ou no futuro**
Dado uma consulta "Realizada", no passado ou no futuro,
Quando calculo as ações habilitadas,
Então as 5 ações estão desabilitadas.

**CA-06. Cancelada, no passado ou no futuro**
Dado uma consulta "Cancelada", no passado ou no futuro,
Quando calculo as ações habilitadas,
Então as 5 ações estão desabilitadas.

**CA-07. Não compareceu, no passado ou no futuro**
Dado uma consulta "Não compareceu", no passado ou no futuro,
Quando calculo as ações habilitadas,
Então só Remarcar e Cancelar estão habilitadas.

**CA-08. Tabela completa**
Dado as 10 combinações de status e passado/futuro da tabela D-07,
Quando calculo as ações habilitadas de cada uma,
Então as 50 respostas batem exatamente com a tabela.

### B. Fronteira do "já passou" (D-01, D-04)

**CA-09. Começa 1 ms depois de agora**
Dado uma consulta "Aguardando confirmação" com início 1 ms depois de `agora`,
Quando calculo as ações habilitadas,
Então Confirmar está habilitada, e Realizada e Não compareceu estão desabilitadas.

**CA-10. Começa exatamente agora**
Dado uma consulta "Aguardando confirmação" com início igual a `agora`,
Quando calculo as ações habilitadas,
Então Confirmar está desabilitada, e Realizada e Não compareceu estão habilitadas.

**CA-11. Começou 1 ms antes de agora**
Dado uma consulta "Confirmada" com início 1 ms antes de `agora`,
Quando calculo as ações habilitadas,
Então Realizada e Não compareceu estão habilitadas.

**CA-12. O fuso do navegador não muda a regra**
Dado as mesmas consultas e o mesmo `agora` dos critérios CA-01 a CA-11,
Quando o processo roda com `TZ=UTC` e depois com `TZ=Asia/Tokyo`,
Então as ações habilitadas são as mesmas em todos os fusos.

**CA-13. O fim da consulta não importa**
Dado uma consulta "Aguardando confirmação" que começou às 13:30, termina às 14:30, e `agora` às 14:00,
Quando calculo as ações habilitadas,
Então ela conta como já passou (Confirmar desabilitada, Realizada habilitada).

### C. Resultado de cada ação (D-02, D-06, D-08, D-09)

**CA-14. Confirmar**
Dado uma consulta "Aguardando confirmação" no futuro,
Quando aplico Confirmar,
Então o status passa a ser "Confirmada" e o início não muda.

**CA-15. Cancelar**
Dado uma consulta "Confirmada" no futuro,
Quando aplico Cancelar,
Então o status passa a ser "Cancelada".

**CA-16. Realizada**
Dado uma consulta "Confirmada" no passado,
Quando aplico Realizada,
Então o status passa a ser "Realizada".

**CA-17. Não compareceu**
Dado uma consulta "Aguardando confirmação" no passado,
Quando aplico Não compareceu,
Então o status passa a ser "Não compareceu".

**CA-18. Remarcar volta para Aguardando confirmação**
Dado uma consulta "Confirmada" no futuro,
Quando remarco para `2026-12-22T09:00:00-03:00`,
Então o status passa a ser "Aguardando confirmação" e o `start` passa a ser `2026-12-22T12:00:00.000Z` (09:00 em São Paulo).

**CA-19. Remarcar uma Confirmada que já passou**
Dado uma consulta "Confirmada" que começou às 10:00 e `agora` às 14:00,
Quando remarco para `2026-12-22T09:00:00-03:00`,
Então o status passa a ser "Aguardando confirmação" e o início passa a ser o novo.

**CA-20. Remarcar uma Não compareceu**
Dado uma consulta "Não compareceu" no passado,
Quando remarco para uma data no futuro,
Então o status passa a ser "Aguardando confirmação" e o início passa a ser o novo.

**CA-21. Cancelar uma Não compareceu**
Dado uma consulta "Não compareceu" no passado,
Quando aplico Cancelar,
Então o status passa a ser "Cancelada".

**CA-22. Remarcar para o passado é recusado**
Dado uma consulta "Confirmada" no futuro,
Quando remarco para uma data igual a `agora` ou anterior,
Então recebo um erro e a consulta continua igual (mesmo status e mesmo início).

**CA-23. Ação desabilitada é recusada**
Dado uma consulta "Aguardando confirmação" com início igual a `agora`,
Quando aplico Confirmar,
Então recebo um erro e o status continua "Aguardando confirmação".

**CA-24. Ação em consulta encerrada é recusada**
Dado uma consulta "Realizada" ou "Cancelada",
Quando aplico qualquer uma das 5 ações,
Então recebo um erro e a consulta não muda.

**CA-25. O objeto original não é alterado**
Dado uma consulta qualquer,
Quando aplico uma ação válida,
Então recebo uma nova consulta, e o objeto original continua com o status e o início de antes.

**CA-26. Data sugerida antes do modal existir**
Dado uma consulta com início `2026-12-18T16:00:00-03:00` e `agora` às 14:00,
Quando peço a data sugerida para remarcar,
Então recebo o instante `2026-12-25T16:00:00-03:00` (`2026-12-25T19:00:00.000Z`).
E dado uma consulta com início `2026-12-01T09:00:00-03:00` (7 dias depois ainda é passado),
Quando peço a data sugerida,
Então recebo o instante `2026-12-25T09:00:00-03:00` (`2026-12-25T12:00:00.000Z`), a mesma hora 7 dias depois de hoje.

### D. Cálculo da semana (D-05)

**CA-27. Semana de segunda a domingo**
Dado `agora` = sexta `2026-12-18T14:00:00-03:00`,
Quando calculo a semana atual,
Então recebo os 7 dias de `2026-12-14` (segunda) a `2026-12-20` (domingo), nessa ordem.

**CA-28. Segunda e domingo como referência**
Dado a data de referência segunda `2026-12-14` ou domingo `2026-12-20`,
Quando calculo a semana,
Então recebo a mesma semana, de `2026-12-14` a `2026-12-20`.

**CA-29. Semana anterior e próxima**
Dado a semana de `2026-12-14` a `2026-12-20`,
Quando vou para a próxima semana,
Então recebo de `2026-12-21` a `2026-12-27`.
E quando vou para a semana anterior,
Então recebo de `2026-12-07` a `2026-12-13`.

**CA-30. Virada de ano**
Dado a semana de `2026-12-21` a `2026-12-27`,
Quando vou para a próxima semana,
Então recebo de `2026-12-28` a `2027-01-03`, com 7 dias.

**CA-31. Botão "Hoje"**
Dado que estou vendo outra semana,
Quando aciono "Hoje" com `agora` = `2026-12-18T14:00:00-03:00`,
Então vejo a semana de `2026-12-14` a `2026-12-20`, com o dia `2026-12-18` selecionado.

**CA-32. "Hoje" usa a data de São Paulo, não a de UTC**
Dado `agora` = `2026-12-20T22:30:00-03:00` (domingo em São Paulo, já segunda `2026-12-21` em UTC),
Quando aciono "Hoje",
Então vejo a semana de `2026-12-14` a `2026-12-20`, com o domingo `2026-12-20` selecionado.

**CA-33. Consulta perto da meia-noite fica no domingo certo**
Dado uma consulta com início `2026-12-20T23:30:00-03:00` (em UTC já é segunda `2026-12-21`) e o processo com `TZ=UTC`,
Quando agrupo as consultas por dia,
Então ela conta no domingo `2026-12-20` da semana de `2026-12-14` a `2026-12-20`.

**CA-34. Consulta no domingo anterior fica fora da semana**
Dado uma consulta com início `2026-12-13T23:30:00-03:00` (em UTC já é segunda `2026-12-14`) e o processo com `TZ=UTC`,
Quando agrupo as consultas da semana de `2026-12-14` a `2026-12-20`,
Então ela não aparece nessa semana e conta no domingo `2026-12-13` da semana anterior.

**CA-35. Contagem por dia**
Dado 3 consultas "Confirmada" na quarta `2026-12-16`, nenhuma na terça `2026-12-15` e os filtros em "Todos",
Quando calculo a quantidade de consultas por dia da semana,
Então a quarta mostra 3 e a terça mostra 0, e os 7 dias aparecem mesmo sem consulta.

### E. Datas inválidas (D-11)

**CA-36. Consulta com início inválido**
Dado uma consulta "Aguardando confirmação" com `start` que não é uma data válida (por exemplo `"não é data"`),
Quando calculo as ações habilitadas,
Então as 5 ações estão desabilitadas, cada uma com um motivo em português, e nenhuma exceção é lançada.

**CA-37. Aplicar ação em consulta com início inválido**
Dado uma consulta "Confirmada" com `start` inválido,
Quando aplico qualquer uma das 5 ações,
Então recebo um erro com motivo, nenhuma exceção é lançada e a consulta não muda.

**CA-38. Remarcar para uma data inválida**
Dado uma consulta "Confirmada" no futuro,
Quando remarco com `newStart = new Date("inválida")`,
Então recebo um erro com motivo, nenhuma exceção é lançada e a consulta continua com o mesmo status e o mesmo início.

## Pendências

- As decisões D-04, D-05, D-06, D-08, D-09, D-10 e D-11 estão **pendentes de aval da Camila**. Os critérios CA-09 a CA-13 e CA-19 a CA-38 dependem delas. A D-10 não muda nenhum critério desta história: ela só define o que o mock gera.
- Pergunta em aberto, que não foi decidida aqui: a contagem da faixa deve seguir os filtros de profissional e de status, e consultas canceladas devem entrar na conta? Isso fica para a história dos filtros e vai ser registrado em `docs/decisoes.md` quando for decidido.
