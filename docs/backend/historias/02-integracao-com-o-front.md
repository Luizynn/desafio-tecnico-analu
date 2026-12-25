# História 02 do backend. Integração com o front da agenda

- **Data:** 2026-12-25
- **Origem:** pedido da dona do projeto: "ligar o front ao backend". O lado do front está na história 08 (`docs/historias/08-api-real.md`).
- **Prioridade:** vem antes da história 08 do front, que depende dela. Dentro desta história, a ordem é: leituras e CORS (o front já mostra a agenda), status e transições, remarcar, cancelar com os status novos, desfazer, seed de demonstração e, por último, OpenAPI e README. Nada aqui pode quebrar um critério da história 01 (API-CA-01 a API-CA-51).
- **Decisões usadas:** API-D-01 a API-D-23, e as novas API-D-24 a API-D-32 em `docs/backend/decisoes.md` (aprovadas em 2026-12-25). Do front, a tabela de ações da D-07, a D-02 (remarcar volta para Aguardando), a D-03, a D-06 e a D-35 (desfazer).

## História

**Como** a agenda da recepção (o front em `apps/web`),
**quero** ler os profissionais e as consultas de uma semana, mudar o status de uma consulta, remarcar, cancelar e desfazer um cancelamento pela API,
**para** que tudo o que a recepção faz fique salvo no banco e passe pelas mesmas regras de horário livre do motor de disponibilidade.

## Escopo

### Entra

- `GET /clinics/:clinicId`: a clínica, o relógio da API, os profissionais e os serviços (API-D-29).
- `GET /clinics/:clinicId/appointments?from&to`: as consultas da clínica num período de dias (API-D-29).
- Status novos `confirmed`, `completed` e `no_show`, ao lado de `scheduled` e `cancelled` (API-D-24).
- `POST /appointments/:id/status`: confirmar, marcar como realizada e marcar falta, com a tabela da D-07 do front (API-D-25).
- `DELETE /appointments/:id` passa a recusar consulta Realizada e a guardar o status de antes do cancelamento (API-D-26).
- `POST /appointments/:id/reschedule`: remarcar com as regras do `POST` (API-D-27).
- `POST /appointments/:id/undo-cancellation`: desfazer o cancelamento (API-D-28).
- CORS com lista de origens em `CORS_ORIGINS` (API-D-30).
- Seed de demonstração em volta da data do relógio, com todos os status: `npm run db:seed:demo` (API-D-31).
- OpenAPI e README com as rotas e os códigos novos (API-D-32).

### Fora do escopo

- Login, perfis e registro de quem fez cada ação.
- Publicar a API e o banco (deploy).
- Encaixe na remarcação (`override` no `reschedule`). O encaixe continua só no `POST /appointments`.
- Remarcar trocando profissional ou serviço.
- Listar consultas por profissional numa rota própria (o front filtra na tela).
- Paginação, busca por nome e ordenação configurável.
- Prazo para desfazer um cancelamento no backend (API-D-28, item 5).
- Notificação ao paciente, WebSocket e qualquer atualização em tempo real.

## Valores fixos usados nos critérios

- Os mesmos da história 01: clínica de teste em `America/Sao_Paulo`, antecedência de 120 minutos, horizonte de 60 dias, Ana (teste) e Bruno (teste), e `agora` = `2027-03-01T07:00:00-03:00`, salvo quando o critério diz outra coisa.
- "Seed" quer dizer o seed fixo da API-D-19 (ids no `apps/api/README.md`). "Seed de demonstração" quer dizer o da API-D-31.
- "Consulta X da Ana" quer dizer uma consulta de 30 minutos da Ana (teste), criada para o teste no status indicado.
- "Recusa com `CÓDIGO`" quer dizer o código, o HTTP e o texto exato da API-D-16 ou das API-D-25 a API-D-28.

## Critérios de aceite

### H. Status e leituras

**API-CA-52. Os cinco status no banco** (API-D-24)
Dado um banco migrado,
Quando insiro direto no banco consultas com `scheduled`, `confirmed`, `completed`, `no_show` e `cancelled`,
Então todas entram, e um status fora dessa lista é recusado pelo CHECK,
E duas consultas sobrepostas do mesmo profissional são recusadas (`23P01`) quando nenhuma está cancelada, seja qual for o status de cada uma,
E as consultas que já existiam antes da migração continuam com o mesmo status.

**API-CA-53. Ler a clínica** (API-D-29)
Dado o seed e o relógio em `2027-02-26T09:00:00-03:00`,
Quando chamo `GET /clinics/11111111-1111-4111-8111-111111111111`,
Então recebo 200 com `id`, `name` = `Clínica Exemplo`, `timeZone` = `America/Sao_Paulo`, `now` = `2027-02-26T09:00:00-03:00`, `minNoticeMinutes` = 120 e `horizonDays` = 90,
E `professionals` traz a Dra. Ana Exemplo e o Dr. Bruno Fictício, nessa ordem (por nome), cada um com `id`, `name`, `specialty` e `durationMinutes`,
E `services` traz Consulta (30), Procedimento (60) e Retorno (15), por nome, cada um com `id`, `name` e `durationMinutes`.
E um UUID que não existe, ou o id `abc`, dá 404 `CLINIC_NOT_FOUND` com "Clínica não encontrada.".

**API-CA-54. Ler as consultas de um período** (API-D-29)
Dado o seed,
Quando chamo `GET /clinics/11111111-1111-4111-8111-111111111111/appointments?from=2027-03-01&to=2027-03-07`,
Então recebo 200 com `{ "appointments": [...] }`, com a Paula Reis (`scheduled`) e o Marcos Exemplo (`cancelled`), nessa ordem (por início e, no empate, por id), cada um no mesmo formato da API-D-14 (o status guardado para o desfazer não aparece na resposta),
E as datas vêm com o offset da clínica.
E uma consulta que começa em `2027-03-07T23:30:00-03:00` entra, e uma que começa em `2027-03-08T00:00:00-03:00` não entra.
E uma consulta de um profissional de outra clínica não entra.
E `from` e `to` seguem a API-D-12: sem um deles, data que não existe, `from` depois de `to` ou mais de 31 dias dão 400 `VALIDATION_ERROR` com o campo.
E um período sem consultas dá 200 com `appointments` vazio.

### I. Transições de status

**API-CA-55. A tabela da D-07 no backend** (API-D-25)
Dado uma consulta da Ana em cada status e em cada lado do relógio (início antes de `agora` e depois),
Quando chamo `POST /appointments/:id/status` com `{ "status": "confirmed" }`, `{ "status": "completed" }` e `{ "status": "no_show" }`,
Então só passam, com 200 e a consulta no novo status:

- `confirmed`, a partir de `scheduled` no futuro;
- `completed` e `no_show`, a partir de `scheduled` ou `confirmed` no passado (início menor ou igual a `agora`, D-04 do front).

E todos os outros casos são recusados com 409 `TRANSITION_NOT_ALLOWED` e o texto da regra do front, com ponto final:

- Cancelada: "Consultas canceladas não podem ser alteradas.";
- Realizada: "Consultas realizadas não podem ser alteradas.";
- confirmar já confirmada: "A consulta já está confirmada.";
- confirmar Não compareceu: "Só consultas aguardando confirmação podem ser confirmadas.";
- confirmar no passado: "A consulta já começou.";
- realizada ou falta no futuro: "A consulta ainda não começou.";
- realizada ou falta a partir de Não compareceu: "A falta já foi registrada.".

E a consulta recusada não muda no banco.
E o resultado é o mesmo com o processo em `TZ=Asia/Tokyo`.

**API-CA-56. Corpo e id da rota de status** (API-D-25)
Dado uma consulta marcada,
Quando chamo `POST /appointments/:id/status` sem corpo, com `{}`, com `{ "status": "scheduled" }` ou com `{ "status": "cancelled" }`,
Então recebo 400 `VALIDATION_ERROR` com `field` = `status`.
E um id que não existe, ou `abc`, dá 404 `APPOINTMENT_NOT_FOUND`.

### J. Cancelar e desfazer

**API-CA-57. Cancelar com os status novos** (API-D-26)
Dado consultas da Ana em `scheduled`, `confirmed`, `no_show` e `completed`,
Quando chamo `DELETE` com `{ "reason": "Paciente pediu para desmarcar" }` em cada uma,
Então as três primeiras dão 200 com `status` = `cancelled`, inclusive no passado (API-D-17, item 5),
E a Realizada dá 409 `TRANSITION_NOT_ALLOWED` com "Consultas realizadas não podem ser alteradas." e não muda.
E cancelar de novo uma já cancelada continua idempotente (API-CA-35), sem trocar o status anterior guardado.

**API-CA-58. Desfazer volta ao status de antes** (API-D-28)
Dado uma consulta da Ana `confirmed`, cancelada pelo `DELETE`,
Quando chamo `POST /appointments/:id/undo-cancellation`,
Então recebo 200 com `status` = `confirmed`, `cancelledAt` = `null` e `cancellationReason` = `null`, com o mesmo início,
E a disponibilidade daquele dia deixa de oferecer o horário dela.
E quando chamo de novo, recebo 409 `UNDO_NOT_ALLOWED` com "Este cancelamento não pode mais ser desfeito.".
E o mesmo 409 vale para o Marcos Exemplo do seed (cancelado sem status anterior guardado) e para uma consulta que não está cancelada.
E desfazer uma consulta cujo horário já passou volta assim mesmo (D-35, item 4 do front).

**API-CA-59. Desfazer num horário que outro ocupou** (API-D-28)
Dado uma consulta da Ana cancelada pelo `DELETE` e, depois, outra consulta marcada no mesmo horário,
Quando chamo `POST /appointments/:id/undo-cancellation`,
Então recebo 409 `SLOT_TAKEN` com "Horário já ocupado.",
E a consulta continua `cancelled`, com o motivo e o status anterior guardados.

### K. Remarcar

**API-CA-60. Remarcar muda o horário e volta para marcada** (API-D-27)
Dado uma consulta da Ana `confirmed` em `2027-03-02` às 09:00,
Quando chamo `POST /appointments/:id/reschedule` com `{ "start": "2027-03-03T10:00:00-03:00" }`,
Então recebo 200 com o mesmo id, `start` = `2027-03-03T10:00:00-03:00`, `end` = `2027-03-03T10:30:00-03:00`, a mesma duração, o mesmo `serviceId` e `status` = `scheduled` (D-02 do front),
E `2027-03-02` volta a oferecer 09:00 e `2027-03-03` deixa de oferecer 10:00.
E remarcar uma consulta `no_show` que já passou para um horário livre no futuro dá 200 (D-03 e D-06 do front).
E remarcar uma consulta que era encaixe tira o `override` dela, e o novo horário passa por todas as regras.

**API-CA-61. Recusas da remarcação, na ordem certa** (API-D-27)
Dado uma consulta da Ana marcada em `2027-03-02` às 09:00,
Quando remarco para um horário que falha em cada regra da API-D-16,
Então recebo o mesmo código, HTTP e texto que o `POST /appointments` daria para aquele horário, e a consulta não muda.
E remarcar uma consulta `cancelled` ou `completed` dá 409 `TRANSITION_NOT_ALLOWED` antes de qualquer regra de horário, mesmo com um `start` no passado.
E remarcar para o mesmo instante (`2027-03-02T12:00:00Z`) dá 422 `SAME_START` com "Escolha uma data ou um horário diferente do atual.".
E remarcar para 09:15, que se sobrepõe só ao horário antigo dela mesma, dá 200.
E remarcar para o horário de outra consulta da Ana dá 409 `SLOT_TAKEN`.
E `start` sem offset, com segundos ou ausente dá 400 `VALIDATION_ERROR` com `field` = `start` (API-D-14, item 2).

**API-CA-62. Remarcar ao mesmo tempo** (API-D-27, API-D-04, com Postgres)
Dado duas consultas da Ana em horários diferentes e `2027-03-04` às 10:00 livre,
Quando remarco as duas para esse horário ao mesmo tempo, em duas conexões,
Então exatamente uma recebe 200 e a outra 409 `SLOT_TAKEN`,
E o banco tem uma só consulta ativa às 10:00, e a outra continua no horário de antes.
E o mesmo vale para uma remarcação e um `POST /appointments` ao mesmo tempo no mesmo horário.
E o teste repete cada par 20 vezes.

### L. Navegador, dados de demonstração e documentação

**API-CA-63. CORS** (API-D-30)
Dado o servidor com `CORS_ORIGINS` sem valor,
Quando o navegador manda um `OPTIONS` de `http://localhost:3000` pedindo `DELETE` com `Content-Type`,
Então recebo 204 com `Access-Control-Allow-Origin: http://localhost:3000` e os métodos `GET`, `POST`, `DELETE` e `OPTIONS`,
E um `GET` com essa origem traz o mesmo cabeçalho de origem.
E com a origem `http://exemplo.test`, a resposta não traz `Access-Control-Allow-Origin`.
E com `CORS_ORIGINS` = `http://localhost:3000,http://127.0.0.1:3000`, as duas origens passam.
E um pedido sem `Origin` (curl) funciona como hoje.

**API-CA-64. Seed de demonstração em volta de hoje** (API-D-31, com Postgres)
Dado um banco migrado e o relógio em `2026-12-18T14:00:00-03:00`,
Quando rodo o seed de demonstração duas vezes,
Então os dados do seed fixo existem como na API-CA-39,
E existem consultas da Ana e do Bruno na semana anterior, na atual e na seguinte a `2026-12-18`, todas dentro do expediente de cada um, nenhuma num bloqueio e nenhuma sobreposta,
E entre as que já passaram há pelo menos uma em cada status, e entre as do futuro há pelo menos uma `scheduled`, uma `confirmed` e uma `cancelled`,
E as duas rodadas dão exatamente as mesmas linhas,
E todos os nomes são fictícios, no estilo do seed fixo.
E rodar o seed fixo (`db:seed`) depois apaga as consultas de demonstração, como já faz com qualquer consulta da Ana e do Bruno.

**API-CA-65. OpenAPI e arquitetura** (API-D-32)
Dado o servidor no ar,
Quando chamo `GET /openapi.json`,
Então o documento descreve as cinco rotas novas, os corpos, as respostas e os códigos novos (`CLINIC_NOT_FOUND`, `TRANSITION_NOT_ALLOWED`, `UNDO_NOT_ALLOWED`, `SAME_START`), gerados dos mesmos schemas Zod.
E o `test/architecture.test.ts` continua passando: a tabela de transições é uma função pura em `src/domain/`, com `now` por parâmetro.
E o repositório em memória e o Postgres passam a mesma suíte de contrato nos métodos novos (listar por clínica e período, mudar status, remarcar, desfazer).

## Mapa entre os métodos do front e as rotas

- `listProfessionals()`: `GET /clinics/:clinicId`, campo `professionals`.
- `listAppointments(weekStart)`: `GET /clinics/:clinicId/appointments?from=weekStart&to=weekStart+6`.
- `applyAppointmentAction(id, 'confirm' | 'mark_completed' | 'mark_no_show')`: `POST /appointments/:id/status` com `confirmed`, `completed` ou `no_show`.
- `applyAppointmentAction(id, 'reschedule', now, { start })`: `POST /appointments/:id/reschedule`.
- `applyAppointmentAction(id, 'cancel')`: `DELETE /appointments/:id` com o motivo fixo da D-86 do front.
- `undoCancellation(id)`: `POST /appointments/:id/undo-cancellation`.
- `createAppointment(input)`: `POST /appointments`, com o `serviceId` do serviço de 30 minutos (D-85 do front).
- O `now` que o front passa nunca vai para a API. A API usa o relógio dela (API-D-20, API-D-25).

## Pendências

- As decisões **API-D-24 a API-D-32 foram aprovadas em 2026-12-25**. Dependem delas: API-CA-52 (API-D-24); API-CA-55 e API-CA-56 (API-D-25); API-CA-57 (API-D-26); API-CA-60 a API-CA-62 (API-D-27); API-CA-58 e API-CA-59 (API-D-28); API-CA-53 e API-CA-54 (API-D-29); API-CA-63 (API-D-30); API-CA-64 (API-D-31); API-CA-65 (API-D-32).
- O desfazer é a última rota de status na ordem desta história. Se ele for cortado, o front não oferece o "Desfazer" no modo API (o método é opcional na `AgendaApi`), e o resto funciona.
- O seed de demonstração (API-D-31) não muda o seed fixo nem a API-CA-41. Se a dona preferir não ter um segundo seed, a agenda integrada abre vazia na semana de hoje e só mostra dados em março de 2027.
