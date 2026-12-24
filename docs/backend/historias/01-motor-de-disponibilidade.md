# História 01 do backend. Motor de disponibilidade de agenda

- **Data:** 2026-12-22
- **Desafio:** "Motor de disponibilidade de agenda" (`desafios/disponibilidade-agenda.md`). Código em `apps/api/`.
- **Prioridade:** obrigatórios primeiro. Depois bônus na ordem concorrência, durações diferentes, OpenAPI. Hard core por último (API-D-05).
- **Decisões usadas:** API-D-01 a API-D-23 em `docs/backend/decisoes.md`. As API-D-01 a API-D-05 estão aprovadas. As API-D-06 a API-D-23 estão **pendentes de aval**: se alguma mudar, os critérios que citam ela mudam junto.

## História

**Como** recepcionista da clínica (ou o sistema da agenda que ela usa),
**quero** perguntar quais horários de um profissional estão de fato livres num período, e marcar ou cancelar uma consulta,
**para** responder "tem horário na quinta?" sem errar por causa de almoço, feriado, consulta já marcada, antecedência ou fuso, e sem deixar dois pacientes no mesmo horário.

**Como** paciente,
**quero** saber por que um horário foi recusado ("Fora do horário de atendimento.", "Data indisponível: Carnaval.", "Horário já ocupado."),
**para** escolher outro sem precisar adivinhar.

## Escopo

### Obrigatório

- Servidor HTTP com três rotas: `GET /professionals/:id/availability`, `POST /appointments` e `DELETE /appointments/:id`.
- As quatro regras de "horário livre": antecedência e horizonte, expediente, bloqueios (clínica e profissional, dia inteiro ou trecho) e sobreposição com consulta marcada (cancelada não conta).
- Motivo legível e código de máquina em toda recusa.
- PostgreSQL com migrações, exclusion constraint contra marcação dupla e seed fictício (uma clínica e dois profissionais).
- Regras em funções puras no domínio, com `now` recebido como parâmetro. Testes das regras, incluindo os quatro casos que o enunciado exige.

### Bônus (nesta ordem)

1. Concorrência: dois pedidos simultâneos, só um marca, com teste e estratégia explicada no README.
2. Serviços com durações diferentes (Consulta 30, Retorno 15, Procedimento 60).
3. Documentação OpenAPI.

### Hard core (por último)

1. Fuso de verdade: clínica em `America/Manaus` com servidor em UTC, e um fuso com horário de verão (`America/New_York`).
2. Encaixe: marcar fora das regras, de forma explícita e registrada.

### Fora do escopo

- Login, perfis e registro de quem fez cada ação.
- Cadastro de clínica, profissional, serviço e bloqueio pela API (os dados vêm do seed).
- Remarcar, confirmar e os outros status do front (só `scheduled` e `cancelled` aqui).
- Cadastro de paciente além do nome, notificações, lista de espera, pagamento.
- Ligar o front (`apps/web/`) a esta API e fazer deploy da API.
- Expediente que cruza a meia-noite.

## Valores fixos usados nos critérios

Os testes usam dados montados para eles (repositórios em memória ou banco de teste), salvo quando o critério diz "seed".

- **Clínica de teste:** fuso `America/Sao_Paulo`, antecedência de 120 minutos, horizonte de 60 dias.
  - Bloqueios: Recesso de `2027-03-08` a `2027-03-09` (dia inteiro). Reunião em `2027-03-10`, das 14:00 às 16:00.
- **Ana (teste):** segunda a sexta, `08:00–12:00` e `14:00–18:00`, consulta de 30 minutos.
  - Bloqueio próprio: Congresso em `2027-03-11` (dia inteiro).
- **Bruno (teste):** terça a sábado, `09:00–15:00`, consulta de 45 minutos, sem bloqueios.
- **`agora`** (relógio fixo) = `2027-03-01T07:00:00-03:00` (segunda-feira), que é `2027-03-01T10:00:00Z`. O último dia marcável é `2027-04-30` (sexta).
- Datas com `-03:00` são só para facilitar a leitura. O que vale é o instante.
- "Confiro o horário X" quer dizer: pergunto ao domínio se X está livre (a mesma regra que o `POST` usa). "Marco" quer dizer `POST /appointments`. "Consulto o dia D" quer dizer o `GET` de disponibilidade com `from = to = D`.
- "Recusa com `CÓDIGO`" quer dizer o código e o texto exato da tabela da API-D-16 e o HTTP da API-D-15.

## Critérios de aceite

### A. Regras de disponibilidade (domínio)

**API-CA-01. Expediente com intervalo de almoço**
Dado a Ana (teste) e `agora`,
Quando consulto o dia `2027-03-02` (terça),
Então recebo 16 slots: 08:00, 08:30, … 11:30 e 14:00, 14:30, … 17:30, e nenhum slot começa entre 12:00 e 13:59.

**API-CA-02. Consulta que começa no expediente e termina depois dele** (teste exigido)
Dado a Ana (teste), com consulta de 30 minutos,
Quando confiro `2027-03-02` às 11:45 (terminaria 12:15) e às 17:45 (terminaria 18:15),
Então os dois são recusados com `OUTSIDE_WORKING_HOURS` ("Fora do horário de atendimento."),
E 11:30 (termina exatamente 12:00) e 17:30 (termina exatamente 18:00) estão livres.

**API-CA-03. Dia sem atendimento**
Dado a Ana (teste), que não atende sábado nem domingo, e o Bruno (teste), que não atende segunda,
Quando consulto `2027-03-06` e `2027-03-07` para a Ana, e `2027-03-01` para o Bruno,
Então esses dias vêm sem slots,
E marcar a Ana em `2027-03-06` às 09:00 é recusado com `OUTSIDE_WORKING_HOURS`,
E o Bruno tem 8 slots em `2027-03-06` (sábado).

**API-CA-04. Grade ancorada no início de cada intervalo, com passo igual à duração**
Dado o Bruno (teste), com `09:00–15:00` e consulta de 45 minutos,
Quando consulto `2027-03-02`,
Então recebo exatamente 09:00, 09:45, 10:30, 11:15, 12:00, 12:45, 13:30 e 14:15.
E dado um profissional com `08:00–12:00` e `14:00–18:00` e consulta de 45 minutos,
Quando consulto um dia útil,
Então a manhã tem 08:00, 08:45, 09:30, 10:15 e 11:00 (sem 11:45), e a tarde começa em 14:00.

**API-CA-05. O `POST` aceita início fora da grade**
Dado a Ana (teste) sem consultas em `2027-03-02`,
Quando marco às 08:10,
Então a consulta é criada (201), de 08:10 a 08:40,
E consultar `2027-03-02` não traz mais 08:00 nem 08:30.

**API-CA-06. Bloqueio de dia inteiro da clínica, com datas inclusivas**
Dado o Recesso de `2027-03-08` a `2027-03-09`,
Quando consulto de `2027-03-05` a `2027-03-10` para a Ana e para o Bruno,
Então `2027-03-08` e `2027-03-09` vêm sem slots para os dois, e `2027-03-05` e `2027-03-10` têm slots,
E marcar a Ana em `2027-03-09` às 10:00 é recusado com `CLINIC_BLOCKED` e o texto "Data indisponível: Recesso.".

**API-CA-07. Bloqueio de meio período** (teste exigido)
Dado a Reunião da clínica em `2027-03-10`, das 14:00 às 16:00,
Quando consulto `2027-03-10` para a Ana,
Então recebo 08:00 a 11:30 e 16:00 a 17:30 (12 slots), sem 14:00, 14:30, 15:00 e 15:30,
E marcar às 14:30 é recusado com `CLINIC_BLOCKED` e o texto "Horário indisponível: Reunião.",
E marcar às 15:30 (terminaria 16:00, dentro do trecho) também é recusado,
E marcar às 16:00 dá certo.

**API-CA-08. Trecho bloqueado tira toda consulta que se sobrepõe, e encostar não conflita**
Dado um bloqueio da Ana em `2027-03-12`, das 10:15 às 11:00, com motivo "Exame",
Quando consulto `2027-03-12`,
Então 09:30 (termina 10:00) e 11:00 (começa no fim do trecho) estão livres, e 10:00 e 10:30 não aparecem,
E marcar às 10:00 é recusado com `PROFESSIONAL_BLOCKED` e o texto "Horário indisponível: Exame.".

**API-CA-09. Trecho bloqueado que cruza o intervalo de almoço**
Dado um bloqueio da clínica em `2027-03-15`, das 11:00 às 15:00,
Quando consulto `2027-03-15` para a Ana,
Então recebo 08:00 a 10:30 (6 slots) e 15:00 a 17:30 (6 slots).

**API-CA-10. Trecho bloqueado em vários dias**
Dado um bloqueio da clínica de `2027-03-17` a `2027-03-18`, das 08:00 às 10:00,
Quando consulto de `2027-03-16` a `2027-03-19` para a Ana,
Então `2027-03-17` e `2027-03-18` não têm 08:00, 08:30, 09:00 e 09:30, mas têm 10:00 em diante,
E `2027-03-16` e `2027-03-19` têm os 16 slots.

**API-CA-11. Bloqueio do profissional vale só para ele**
Dado o Congresso da Ana em `2027-03-11`,
Quando consulto `2027-03-11` para a Ana e para o Bruno,
Então a Ana não tem slots e o Bruno tem os 8 slots,
E marcar a Ana em `2027-03-11` às 09:00 é recusado com `PROFESSIONAL_BLOCKED` e o texto "Data indisponível: Congresso.".

**API-CA-12. Consulta marcada ocupa o horário, e encostar não conflita**
Dado uma consulta marcada da Ana em `2027-03-02`, das 09:00 às 09:30,
Quando consulto `2027-03-02`,
Então 09:00 não aparece, e 08:30 e 09:30 aparecem,
E marcar às 09:00 ou às 09:15 é recusado com `SLOT_TAKEN` (409, "Horário já ocupado.").

**API-CA-13. Consulta fora da grade ocupa dois slots**
Dado uma consulta marcada da Ana em `2027-03-02`, das 09:15 às 09:45,
Quando consulto `2027-03-02`,
Então 09:00 e 09:30 não aparecem, e 08:30 e 10:00 aparecem.

**API-CA-14. Consulta de outro profissional não ocupa**
Dado uma consulta marcada do Bruno em `2027-03-02` às 09:00,
Quando consulto `2027-03-02` para a Ana,
Então a Ana tem os 16 slots, inclusive 09:00.

**API-CA-15. Consulta cancelada não ocupa** (teste exigido, no domínio)
Dado uma consulta **cancelada** da Ana em `2027-03-02`, das 09:00 às 09:30,
Quando consulto `2027-03-02` e confiro 09:00,
Então 09:00 aparece e está livre.

**API-CA-16. Antecedência mínima, na fronteira exata** (teste exigido)
Dado `agora` = `2027-03-01T07:00:00-03:00` e antecedência de 120 minutos,
Quando consulto `2027-03-01` para a Ana,
Então o primeiro slot é 09:00 (08:00 e 08:30 não aparecem),
E marcar às 09:00 (exatamente `agora` + 120 min) dá certo,
E marcar às 08:59 é recusado com `TOO_SOON` e o texto "Antecedência mínima de 120 minutos não respeitada.",
E marcar às 07:00 (igual a `agora`) é recusado com `TOO_SOON`.

**API-CA-17. Antecedência não desloca a grade**
Dado `agora` = `2027-03-01T07:10:00-03:00`,
Quando consulto `2027-03-01` para a Ana,
Então o primeiro slot é 09:30.

**API-CA-18. Horário no passado**
Dado `agora`,
Quando marco a Ana em `2027-03-01` às 06:59 ou em `2027-02-26` às 09:00,
Então o pedido é recusado com `IN_THE_PAST` e o texto "Horário já passou.",
E consultar de `2027-02-22` a `2027-02-28` responde 200 com os 7 dias sem slots.

**API-CA-19. Horizonte pelo dia de calendário da clínica** (teste exigido)
Dado `agora` = `2027-03-01T07:00:00-03:00` e horizonte de 60 dias,
Quando consulto `2027-04-30` e `2027-05-03` para a Ana,
Então `2027-04-30` tem os 16 slots, inclusive 17:30 (depois de `agora` + 60 × 24 h),
E `2027-05-03` não tem slots,
E marcar em `2027-05-03` às 08:00 é recusado com `BEYOND_HORIZON` e o texto "Fora do horizonte de agendamento: só é possível marcar até 30/04/2027.".
E dado `agora` = `2027-03-01T23:30:00-03:00` (já `2027-03-02` em UTC),
Então o último dia continua `2027-04-30`.
E dado `agora` = `2027-03-02T00:10:00-03:00`,
Então o último dia passa a ser `2027-05-01`.

**API-CA-20. Relógio fixo e fuso do processo**
Dado a suíte de testes de domínio e de caso de uso,
Quando ela roda com `TZ=UTC` e com `TZ=Asia/Tokyo`,
Então todos os testes passam com os mesmos resultados,
E nenhum teste depende do relógio real (todos recebem `now` fixo ou um relógio fixo).

**API-CA-21. Só o primeiro motivo, na ordem da API-D-16**
Dado `agora`,
Quando confiro a Ana em `2027-03-09` às 07:00 (Recesso e fora do expediente),
Então o motivo é `CLINIC_BLOCKED`.
E dado uma consulta marcada da Ana em `2027-03-01` às 08:00,
Quando confiro `2027-03-01` às 08:00 (em cima da hora e ocupado),
Então o motivo é `TOO_SOON`.
E dado o Congresso da Ana e um bloqueio de dia inteiro da clínica no mesmo `2027-03-11`,
Quando confiro a Ana nesse dia às 09:00,
Então o motivo é `CLINIC_BLOCKED`.

**API-CA-22. Todo slot do `GET` é aceito pelo `POST`**
Dado a clínica de teste, a Ana e o Bruno, algumas consultas marcadas e canceladas, e `agora`,
Quando gero os slots de `2027-03-01` a `2027-03-14`,
Então cada slot passa na conferência de "livre" com o mesmo `now`,
E cada início da grade que não virou slot tem um motivo de recusa.

### B. Rota `GET /professionals/:id/availability`

**API-CA-23. Formato da resposta**
Dado a Ana (teste) e `agora`,
Quando chamo `GET /professionals/{id da Ana}/availability?from=2027-03-01&to=2027-03-07`,
Então recebo 200 com `professionalId`, `timeZone` = `America/Sao_Paulo`, `durationMinutes` = 30, `from`, `to` e `days` (API-D-13),
E o dia `2027-03-02` tem `weekday` = `tuesday` e o primeiro slot igual a `{ "time": "08:00", "start": "2027-03-02T08:00:00-03:00", "end": "2027-03-02T08:30:00-03:00" }`.

**API-CA-24. Todos os dias aparecem, em ordem, mesmo vazios**
Dado o mesmo pedido do API-CA-23,
Então `days` tem 7 itens, de `2027-03-01` a `2027-03-07`, em ordem,
E `2027-03-06` e `2027-03-07` aparecem com `slots: []`,
E os slots de cada dia estão em ordem crescente.

**API-CA-25. Validação dos parâmetros**
Dado a Ana (teste),
Quando chamo a rota sem `from`, sem `to`, com `from=01/03/2027`, com `from=2027-02-30` ou com `from` depois de `to`,
Então recebo 400 com `error.code` = `VALIDATION_ERROR`, `error.message` = "Dados inválidos." e o campo certo em `details`.

**API-CA-26. Tamanho do intervalo**
Dado a Ana (teste),
Quando peço de `2027-03-01` a `2027-03-31`,
Então recebo 200 com 31 dias,
E quando peço de `2027-03-01` a `2027-04-01`,
Então recebo 400 `VALIDATION_ERROR`,
E quando peço `from` igual a `to`,
Então recebo 200 com 1 dia.

**API-CA-27. Profissional não encontrado**
Dado um UUID que não existe, e o id `abc`,
Quando chamo a rota com cada um,
Então recebo 404 com `PROFESSIONAL_NOT_FOUND` e o texto "Profissional não encontrado." (nunca 400 nem 500).

**API-CA-28. Resposta no fuso da clínica, seja qual for o fuso do servidor**
Dado o pedido do API-CA-23,
Quando o processo roda com `TZ=UTC` e com `TZ=Asia/Tokyo`,
Então as duas respostas são iguais, com offset `-03:00` em todos os `start` e `end`.

### C. Rota `POST /appointments`

**API-CA-29. Marcar com sucesso**
Dado a Ana (teste) livre em `2027-03-02` às 09:00,
Quando envio `{ "professionalId": "{id da Ana}", "start": "2027-03-02T09:00:00-03:00", "patientName": "Paula Reis" }`,
Então recebo 201, `Location: /appointments/{id}` e o corpo da API-D-14, com `end` = `2027-03-02T09:30:00-03:00`, `status` = `scheduled` e `cancelledAt` = `null`,
E consultar `2027-03-02` não traz mais 09:00.

**API-CA-30. Recusas de regra pela rota**
Dado os cenários dos critérios API-CA-02, 06, 08, 11, 12, 16, 18 e 19,
Quando faço cada pedido pelo `POST`,
Então a resposta tem o HTTP, o `error.code` e o `error.message` exatos da API-D-16 (409 só para `SLOT_TAKEN`, 422 para os outros),
E nenhuma consulta é gravada.

**API-CA-31. Validação do corpo**
Dado a Ana (teste),
Quando envio um corpo sem `professionalId`, com `start` sem offset (`2027-03-02T09:00:00`), com segundos (`2027-03-02T09:00:30-03:00`), com `patientName` só com espaços, com `patientName` de 121 caracteres, ou um corpo que não é JSON,
Então recebo 400 `VALIDATION_ERROR` com o campo certo em `details` (sem campo no caso do corpo que não é JSON),
E nenhuma consulta é gravada.

**API-CA-32. Profissional do corpo não encontrado**
Dado um `professionalId` que não existe,
Quando marco,
Então recebo 404 `PROFESSIONAL_NOT_FOUND`.

**API-CA-33. O mesmo instante com offsets diferentes**
Dado a Ana (teste) livre em `2027-03-02` às 09:00,
Quando marco com `start` = `2027-03-02T12:00:00Z`,
Então a consulta é criada e a resposta mostra `start` = `2027-03-02T09:00:00-03:00`,
E marcar outra vez com `2027-03-02T09:00:00-03:00` é recusado com `SLOT_TAKEN`.

### D. Rota `DELETE /appointments/:id`

**API-CA-34. Cancelar libera o horário** (teste exigido, pela rota e com Postgres)
Dado uma consulta marcada da Ana em `2027-03-02` às 09:00,
Quando chamo `DELETE /appointments/{id}` com `{ "reason": "Paciente pediu para desmarcar" }`,
Então recebo 200 com `status` = `cancelled`, `cancelledAt` igual ao instante do relógio e `cancellationReason` = `Paciente pediu para desmarcar`,
E consultar `2027-03-02` volta a trazer 09:00,
E marcar outro paciente às 09:00 dá 201.

**API-CA-35. Cancelar duas vezes é idempotente**
Dado uma consulta já cancelada,
Quando chamo `DELETE` de novo, com o relógio mais à frente e outro motivo,
Então recebo 200 com o mesmo corpo, e `cancelledAt` e `cancellationReason` não mudam.

**API-CA-36. Consulta não encontrada**
Dado um UUID que não existe, e o id `abc`,
Quando chamo `DELETE /appointments/{id}`,
Então recebo 404 com `APPOINTMENT_NOT_FOUND` e o texto "Consulta não encontrada.".

**API-CA-37. Cancelar uma consulta que já passou**
Dado uma consulta marcada em `2027-03-01` às 09:00 e o relógio em `2027-03-01T10:00:00-03:00`,
Quando chamo `DELETE`,
Então recebo 200 com `status` = `cancelled`.

**API-CA-51. Cancelar exige motivo** (API-D-17, item 6)
Dado uma consulta marcada,
Quando chamo `DELETE` sem corpo, com `{}`, com `{ "reason": "  " }` ou com um motivo de mais de 200 caracteres,
Então recebo 400 `VALIDATION_ERROR` com `field` = `reason`,
E a consulta continua marcada.

### E. Banco, seed e arquitetura

**API-CA-38. Migrações e constraint contra marcação dupla**
Dado um banco vazio,
Quando rodo as migrações,
Então as tabelas e a exclusion constraint existem,
E inserir direto no banco duas consultas ativas do mesmo profissional com horários sobrepostos falha (SQLSTATE `23P01`),
E a mesma inserção passa quando uma delas está cancelada, quando os profissionais são diferentes, ou quando uma termina exatamente quando a outra começa.

**API-CA-39. Seed com dados fictícios, idempotente**
Dado um banco migrado,
Quando rodo o seed duas vezes,
Então existem exatamente a Clínica Exemplo, a Dra. Ana Exemplo e o Dr. Bruno Fictício, com os ids, expedientes, durações, bloqueios e consultas da API-D-19,
E nenhum dado é duplicado.

**API-CA-40. Instantes guardados em UTC**
Dado uma consulta marcada com `start` = `2027-03-02T09:00:00-03:00`,
Quando leio a linha no banco,
Então o início guardado é o instante `2027-03-02T12:00:00Z`,
E mudar o `TimeZone` da sessão do Postgres não muda o instante lido pela API.

**API-CA-41. Demonstração com o seed e relógio fixo**
Dado o seed e o servidor com `API_NOW=2027-02-26T09:00:00-03:00`,
Quando consulto a Dra. Ana de `2027-03-01` a `2027-03-07`,
Então `2027-03-01` tem 15 slots, sem 09:00 (Paula Reis) e com 10:00 (consulta cancelada),
E `2027-03-02` e `2027-03-05` têm 16 slots,
E `2027-03-03` (Congresso) vem vazio,
E `2027-03-04` tem 12 slots, sem 14:00 a 15:30 (Reunião de equipe),
E `2027-03-06` e `2027-03-07` vêm vazios.
E quando consulto o Dr. Bruno no mesmo período,
Então `2027-03-01` e `2027-03-07` vêm vazios, e de `2027-03-02` a `2027-03-06` cada dia tem 8 slots.

**API-CA-42. Domínio sem I/O**
Dado o código de `src/domain/` e `src/application/`,
Quando rodo os testes deles sem `DATABASE_URL` e sem Postgres no ar,
Então todos passam,
E um teste confere que nenhum arquivo de `src/domain/` importa de `src/application/`, de `src/adapters/`, do Hono ou do Drizzle.

**API-CA-43. Repositório em memória e Postgres se comportam igual**
Dado a mesma suíte de contrato dos repositórios (buscar profissional, listar consultas de um período, gravar, recusar sobreposição, cancelar),
Quando ela roda com o adaptador em memória e com o adaptador Postgres,
Então os dois passam nos mesmos casos.

### F. Bônus

**API-CA-44. Concorrência: dois pedidos simultâneos, só um marca** (bônus 1)
Dado a Ana livre em `2027-03-02` às 09:00, com Postgres,
Quando disparo ao mesmo tempo dois `POST` para esse horário, com pacientes diferentes,
Então exatamente um recebe 201 e o outro recebe 409 `SLOT_TAKEN` com o texto "Horário já ocupado.",
E o banco tem uma só consulta ativa nesse horário.
E o teste repete isso 20 vezes, e também com horários que só se sobrepõem em parte (09:00 e 09:15), sempre com o mesmo resultado.
E o README explica a estratégia (conferência no domínio e exclusion constraint como garantia final).

**API-CA-45. Serviços com durações diferentes** (bônus 2)
Dado os serviços Consulta (30), Retorno (15) e Procedimento (60) e a Ana (teste),
Quando consulto `2027-03-02` com o Procedimento,
Então recebo 08:00 a 11:00 e 14:00 a 17:00, de 30 em 30 (14 slots),
E com o Retorno recebo os mesmos 16 inícios da consulta padrão,
E marcar um Procedimento às 11:30 é recusado com `OUTSIDE_WORKING_HOURS`,
E um Procedimento marcado às 09:00 tira 09:00 e 09:30 dos slots de consulta padrão,
E marcar sem `serviceId` cria uma consulta de 30 minutos,
E um `serviceId` que não existe dá 404 `SERVICE_NOT_FOUND` ("Serviço não encontrado.") no `GET` e no `POST`.

**API-CA-46. Documentação OpenAPI** (bônus 3)
Dado o servidor no ar,
Quando chamo `GET /openapi.json`,
Então recebo 200 com um documento OpenAPI 3.1 válido, que descreve as três rotas, os parâmetros, os corpos, as respostas de sucesso e os códigos de erro da API-D-15 e da API-D-16,
E `GET /docs` devolve uma página HTML que mostra esse documento.

### G. Hard core

**API-CA-47. Clínica em `America/Manaus` com servidor em UTC**
Dado uma clínica em `America/Manaus` (UTC-4, sem horário de verão), o mesmo expediente da Ana (teste), o processo com `TZ=UTC` e `agora` = `2027-03-01T07:00:00-04:00`,
Quando consulto `2027-03-02`,
Então o primeiro slot tem `start` = `2027-03-02T08:00:00-04:00` (`12:00Z`),
E em `2027-03-01` o primeiro slot é 09:00 (`-04:00`),
E marcar com `start` = `2027-03-02T12:00:00Z` cria a consulta das 08:00 de Manaus,
E marcar com `start` = `2027-03-02T11:30:00Z` (07:30 em Manaus) é recusado com `OUTSIDE_WORKING_HOURS`.

**API-CA-48. Horário de verão: o relógio pula**
Dado uma clínica em `America/New_York`, um profissional que atende domingo das 01:00 às 04:00 com consulta de 30 minutos e `agora` = `2027-03-10T09:00:00-05:00`,
Quando consulto `2027-03-14` (o relógio pula de 02:00 para 03:00),
Então recebo exatamente 01:00 (`-05:00`), 01:30 (`-05:00`, termina `03:00-04:00`), 03:00 (`-04:00`) e 03:30 (`-04:00`),
E 02:00 e 02:30 não aparecem.

**API-CA-49. Horário de verão: o relógio volta**
Dado a mesma clínica, um profissional que atende domingo das 00:00 às 03:00 com consulta de 30 minutos e `agora` = `2027-11-01T09:00:00-04:00`,
Quando consulto `2027-11-07` (01:00 a 01:59 acontece duas vezes),
Então recebo exatamente 00:00, 00:30, 01:00 e 01:30 com `-04:00`, e 02:00 e 02:30 com `-05:00`,
E o slot 01:30 (`-04:00`) termina em `01:00-05:00`,
E marcar com `start` = `2027-11-07T01:30:00-05:00` (a segunda 01:30) dá 201.

**API-CA-50. Encaixe explícito e registrado**
Dado a Ana (teste) e `agora`,
Quando marco em `2027-03-02` às 19:00 com `override: { "reason": "Paciente com dor, atendimento após o expediente" }`,
Então recebo 201 e a consulta traz `override` com o `reason`, `overriddenRules` = `["OUTSIDE_WORKING_HOURS"]` e o instante `at`,
E marcar às 19:00 sem `override` é recusado com `OUTSIDE_WORKING_HOURS`,
E um encaixe com `reason` vazio ou só com espaços dá 400 `VALIDATION_ERROR`,
E um encaixe num horário já ocupado dá 409 `SLOT_TAKEN`,
E um encaixe no passado dá 422 `IN_THE_PAST`,
E um encaixe no Recesso às 10:00 traz `overriddenRules` = `["CLINIC_BLOCKED"]`.

## Mapa dos testes exigidos pelo enunciado

| Exigência do enunciado                             | Critérios             |
| -------------------------------------------------- | --------------------- |
| Consulta que começa no expediente e termina depois | API-CA-02             |
| Bloqueio de meio período                           | API-CA-07 (e 08 a 10) |
| Consulta cancelada liberando o horário             | API-CA-15 e API-CA-34 |
| Antecedência mínima e horizonte, sem relógio real  | API-CA-16 a 20        |
| Seed de uma clínica e dois profissionais fictícios | API-CA-39 e API-CA-41 |
| Separação entre regra pura e HTTP/banco            | API-CA-42 e API-CA-43 |
| Estratégia contra marcação dupla                   | API-CA-12, 38 e 44    |
