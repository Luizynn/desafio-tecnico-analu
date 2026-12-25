# API: motor de disponibilidade de agenda

Backend do monorepo, para o desafio [Motor de disponibilidade de agenda](https://github.com/analu-hq/jobs/blob/main/desafios/disponibilidade-agenda.md) da Analu. A API responde quais horários de um profissional estão livres, marca consultas e cancela consultas. Ela confere expediente, bloqueios, antecedência, horizonte e consultas já marcadas, e explica cada recusa em português.

O obrigatório, os três bônus (concorrência, durações diferentes e OpenAPI) e os dois itens de hard core (fuso de verdade e encaixe) estão entregues. O que ficou de fora está em [O que ficou de fora](#o-que-ficou-de-fora-e-por-quê).

A história 02 do backend prepara a API para a agenda do front: cinco status de consulta, mudança de status, remarcação, desfazer o cancelamento, as leituras da clínica e das consultas de uma semana, CORS e um seed de demonstração em volta de hoje. Tudo o que ela previa está entregue, inclusive os bônus (desfazer, seed de demonstração e OpenAPI); nada foi cortado. Veja [Integração com o front](#integração-com-o-front) e [Rodando com o front](#rodando-com-o-front).

Documentos de apoio:

- [Decisões do backend](../../docs/backend/decisoes.md) (API-D-01 a API-D-32). Este README cita as decisões pelo número e não repete o conteúdo delas. As API-D-24 a API-D-32, da história 02, foram aprovadas em 2026-12-25.
- [História 01 do backend](../../docs/backend/historias/01-motor-de-disponibilidade.md), com os critérios de aceite (API-CA-01 a API-CA-51).
- [Tarefas da história 01](../../docs/backend/tasks/01-motor-de-disponibilidade.md), por fase, com os pontos em aberto.
- [História 02 do backend](../../docs/backend/historias/02-integracao-com-o-front.md), a integração com o front (API-CA-52 a API-CA-65), e as [tarefas dela](../../docs/backend/tasks/02-integracao-com-o-front.md).

## Stack

- [Bun](https://bun.sh) como runtime e `bun test` nos testes.
- [Hono](https://hono.dev) no HTTP.
- [PostgreSQL 16](https://www.postgresql.org) com Docker Compose, [Drizzle ORM](https://orm.drizzle.team) e o driver [postgres.js](https://github.com/porsager/postgres).
- [Zod](https://zod.dev) para validar a entrada e gerar o documento OpenAPI.
- Datas com `Intl.DateTimeFormat`, sem biblioteca de datas (API-D-03).

## Pré-requisitos

- Node 24 com npm. O repositório usa npm workspaces, e os comandos rodam na raiz.
- Bun 1.3 ou mais novo.
- Docker com Compose, para o Postgres. O `docker-compose.yml` da raiz expõe o banco na porta 5433, para não brigar com um Postgres instalado na 5432.

## Do clone ao servidor

Todos os comandos rodam na raiz do repositório.

1. Instale as dependências do front e do backend.

   ```bash
   npm install
   ```

2. Crie o `.env` da API a partir do exemplo. Ele traz `DATABASE_URL` (porta 5433), `PORT=3001` e `API_NOW` comentado. O Bun carrega esse arquivo sozinho no servidor, nos testes e nos scripts `db:*`.

   ```bash
   cp apps/api/.env.example apps/api/.env
   ```

3. Suba o Postgres. O comando espera o healthcheck do banco.

   ```bash
   npm run db:up
   ```

4. Aplique as migrações. Se o banco não responder, o script explica o motivo.

   ```bash
   npm run db:migrate
   ```

5. Carregue o seed fictício (API-D-19).

   ```bash
   npm run db:seed
   ```

   **Atenção:** o seed apaga todas as consultas da Dra. Ana e do Dr. Bruno, inclusive as marcadas à mão, e recria só as duas do seed. Rodar de novo devolve o banco ao estado inicial. Isso é útil depois de testar os exemplos abaixo.

   Para ver a agenda do front com consultas na semana de hoje, use `npm run db:seed:demo` no lugar (veja [Seed de demonstração](#seed-de-demonstração)). Os exemplos de curl deste README partem do `db:seed`.

6. Rode os testes (veja [Testes](#testes)).

   ```bash
   npm run test:api
   npm run test:api:tz
   ```

7. Suba o servidor em `http://localhost:3001`. O `dev:api` recarrega a cada mudança no código. Para os exemplos deste README, fixe o relógio com `API_NOW`.

   ```bash
   API_NOW=2027-02-26T09:00:00-03:00 npm run dev:api
   ```

   O log de partida mostra o relógio em uso:

   ```text
   Relógio fixo em 2027-02-26T12:00:00.000Z (API_NOW=2027-02-26T09:00:00-03:00)
   API ouvindo em http://localhost:3001
   ```

   Sem `API_NOW`, a API usa o relógio real. Um valor inválido impede o servidor de subir e explica o formato esperado (API-D-20). Também dá para tirar o comentário de `API_NOW` no `.env`. Sem recarga automática, use `npm run start -w @agenda/api`.

8. Para parar o banco, use `docker compose down`. Com `docker compose down -v`, os dados também são apagados.

### Variáveis de ambiente

| Variável       | Para que serve                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` | Conexão com o Postgres. Sem ela, o servidor não sobe e os testes de banco são pulados.                                                                                                                                                                              |
| `PORT`         | Porta do servidor HTTP. O padrão é 3001, porque o front usa a 3000.                                                                                                                                                                                                 |
| `API_NOW`      | Instante ISO 8601 com offset. Fixa o relógio da API nesse instante (API-D-20). O `db:seed:demo` também a lê.                                                                                                                                                        |
| `CORS_ORIGINS` | Origens que o navegador pode usar para chamar a API, separadas por vírgula, como `http://localhost:3000,http://127.0.0.1:3000` (API-D-30). Sem valor vale `http://localhost:3000`, a porta do `next dev`. Com `*` na lista, o servidor não sobe e explica o motivo. |

### Testes

- `npm run test:api` roda todos os testes do backend com `bun test`, que usa UTC.
- `npm run test:api:tz` roda os mesmos testes com `TZ=Asia/Tokyo`. O resultado precisa ser igual, porque nenhuma regra depende do fuso do processo (API-D-03).
- **Com banco:** com `DATABASE_URL` definida e o Postgres no ar, rodam também os testes de migração, de repositório Postgres, de seed, de rota com banco e de concorrência. Cada suíte cria um banco vazio `agenda_test_...`, aplica as migrações e o apaga no fim. O banco da URL só serve para criar os outros, então os dados dele não mudam. O usuário precisa da permissão `CREATEDB`, que o usuário do Compose já tem.
- **Sem banco:** sem `DATABASE_URL`, as suítes de banco são puladas com um aviso `[testes de banco] PULADOS` e o resto roda. Com o `.env` criado, use `DATABASE_URL= npm run test:api` para rodar sem banco. Domínio e casos de uso nunca precisam do Postgres.
- **Na CI** (`CI=true`), a falta de `DATABASE_URL` faz as suítes de banco falharem, para nunca passarem em branco. O job `api` sobe um Postgres de serviço, aplica as migrações e roda os testes em UTC e em `Asia/Tokyo`.
- Alguns testes provocam um erro inesperado de propósito, para conferir o 500. Por isso aparece um `Erro inesperado em GET ...` com pilha no log, mesmo com tudo verde.

Outros comandos úteis: `npm run typecheck` confere os tipos do front e do backend. `npm run db:generate -w @agenda/api` gera uma migração nova a partir do `schema.ts`.

## Exemplos com curl

Os exemplos supõem o servidor subido com `API_NOW=2027-02-26T09:00:00-03:00` e o banco recém-semeado. As respostas abaixo foram coladas de uma execução real e encurtadas onde indicado. Os POST e o DELETE mudam o banco. Para repetir os exemplos do zero, rode `npm run db:seed`.

Com o servidor no ar, `GET /docs` abre a documentação navegável (Swagger UI, carregado por CDN) e `GET /openapi.json` devolve o documento OpenAPI 3.1. O documento sai dos mesmos schemas Zod que validam a entrada (API-D-23).

- Documentação navegável: http://localhost:3001/docs
- Documento OpenAPI: http://localhost:3001/openapi.json

### Ids fixos do seed

| Registro                                               | Id                                     |
| ------------------------------------------------------ | -------------------------------------- |
| Clínica Exemplo                                        | `11111111-1111-4111-8111-111111111111` |
| Dra. Ana Exemplo (30 min)                              | `22222222-2222-4222-8222-222222222222` |
| Dr. Bruno Fictício (45 min)                            | `33333333-3333-4333-8333-333333333333` |
| Serviço Consulta (30 min)                              | `77777777-7777-4777-8777-000000000001` |
| Serviço Retorno (15 min)                               | `77777777-7777-4777-8777-000000000002` |
| Serviço Procedimento (60 min)                          | `77777777-7777-4777-8777-000000000003` |
| Consulta de Paula Reis, 01/03 às 09:00                 | `66666666-6666-4666-8666-000000000001` |
| Consulta de Marcos Exemplo, 01/03 às 10:00 (cancelada) | `66666666-6666-4666-8666-000000000002` |

Os nomes são fictícios. Expedientes e bloqueios estão na API-D-19.

### Disponibilidade

`GET /professionals/:id/availability?from=YYYY-MM-DD&to=YYYY-MM-DD`, com `serviceId` opcional. O período tem no máximo 31 dias.

```bash
curl "http://localhost:3001/professionals/22222222-2222-4222-8222-222222222222/availability?from=2027-03-01&to=2027-03-07"
```

Resposta 200, encurtada:

```text
{
  "professionalId": "22222222-2222-4222-8222-222222222222",
  "timeZone": "America/Sao_Paulo",
  "durationMinutes": 30,
  "from": "2027-03-01",
  "to": "2027-03-07",
  "days": [
    {
      "date": "2027-03-01",
      "weekday": "monday",
      "slots": [
        {
          "time": "08:00",
          "start": "2027-03-01T08:00:00-03:00",
          "end": "2027-03-01T08:30:00-03:00"
        },
        {
          "time": "08:30",
          "start": "2027-03-01T08:30:00-03:00",
          "end": "2027-03-01T09:00:00-03:00"
        }
        // mais 13 slots: 09:30 a 11:30 e 14:00 a 17:30
      ]
    }
    // mais 6 dias, de 2027-03-02 a 2027-03-07
  ]
}
```

A semana inteira, em resumo:

| Dia                | Slots | Por quê                                                                                    |
| ------------------ | ----- | ------------------------------------------------------------------------------------------ |
| 2027-03-01 (seg)   | 15    | Paula Reis ocupa 09:00. A consulta cancelada de Marcos Exemplo libera 10:00.               |
| 2027-03-02 (ter)   | 16    | Dia completo, das 08:00 às 11:30 e das 14:00 às 17:30.                                     |
| 2027-03-03 (qua)   | 0     | Congresso da Dra. Ana, o dia inteiro.                                                      |
| 2027-03-04 (qui)   | 12    | Reunião de equipe da Dra. Ana, das 14:00 às 16:00.                                         |
| 2027-03-05 (sex)   | 16    | Dia completo.                                                                              |
| 2027-03-06 e 03-07 | 0     | Sábado e domingo sem atendimento. Os dias vazios aparecem na lista mesmo assim (API-D-13). |

Com `serviceId`, o tamanho da consulta muda e o passo da grade continua o do profissional (API-D-21). Com o Procedimento, `durationMinutes` vira 60 e o primeiro slot de 2027-03-02 vai das 08:00 às 09:00:

```bash
curl "http://localhost:3001/professionals/22222222-2222-4222-8222-222222222222/availability?from=2027-03-02&to=2027-03-02&serviceId=77777777-7777-4777-8777-000000000003"
```

### Marcar uma consulta

`POST /appointments`. O `start` precisa ter offset ou `Z`, e `patientName` é obrigatório. `serviceId` e `override` são opcionais.

```bash
curl -i -X POST http://localhost:3001/appointments \
  -H 'Content-Type: application/json' \
  -d '{"professionalId":"22222222-2222-4222-8222-222222222222","start":"2027-03-02T09:00:00-03:00","patientName":"Clara Teste"}'
```

Resposta 201, com o cabeçalho `Location` (o id muda a cada execução):

```text
HTTP/1.1 201 Created
Location: /appointments/aa9162a2-fd39-4654-bb15-4aea09f9f754
```

```json
{
  "id": "aa9162a2-fd39-4654-bb15-4aea09f9f754",
  "professionalId": "22222222-2222-4222-8222-222222222222",
  "patientName": "Clara Teste",
  "start": "2027-03-02T09:00:00-03:00",
  "end": "2027-03-02T09:30:00-03:00",
  "durationMinutes": 30,
  "serviceId": null,
  "status": "scheduled",
  "cancelledAt": null,
  "cancellationReason": null,
  "override": null
}
```

Uma recusa traz o código e o motivo. Marcar no horário de Paula Reis dá 409:

```bash
curl -X POST http://localhost:3001/appointments \
  -H 'Content-Type: application/json' \
  -d '{"professionalId":"22222222-2222-4222-8222-222222222222","start":"2027-03-01T09:00:00-03:00","patientName":"Clara Teste"}'
```

```json
{ "error": { "code": "SLOT_TAKEN", "message": "Horário já ocupado." } }
```

No dia do Congresso (`2027-03-03T10:00:00-03:00`), a resposta é 422 com `PROFESSIONAL_BLOCKED` e "Data indisponível: Congresso.".

### Marcar um encaixe

Às 19:00 a Dra. Ana já encerrou o expediente. Sem `override`, o pedido é recusado com 422:

```bash
curl -X POST http://localhost:3001/appointments \
  -H 'Content-Type: application/json' \
  -d '{"professionalId":"22222222-2222-4222-8222-222222222222","start":"2027-03-02T19:00:00-03:00","patientName":"Clara Teste"}'
```

```json
{
  "error": {
    "code": "OUTSIDE_WORKING_HOURS",
    "message": "Fora do horário de atendimento."
  }
}
```

Com `override.reason`, a consulta é marcada e o encaixe fica registrado:

```bash
curl -X POST http://localhost:3001/appointments \
  -H 'Content-Type: application/json' \
  -d '{"professionalId":"22222222-2222-4222-8222-222222222222","start":"2027-03-02T19:00:00-03:00","patientName":"Clara Teste","override":{"reason":"Paciente com dor, atendimento após o expediente"}}'
```

Resposta 201, encurtada:

```text
{
  "id": "2d2cf6d8-0766-483b-b94d-51bfd18ca07f",
  "start": "2027-03-02T19:00:00-03:00",
  "end": "2027-03-02T19:30:00-03:00",
  "status": "scheduled",
  // demais campos iguais aos da marcação comum
  "override": {
    "reason": "Paciente com dor, atendimento após o expediente",
    "overriddenRules": ["OUTSIDE_WORKING_HOURS"],
    "at": "2027-02-26T09:00:00-03:00"
  }
}
```

`overriddenRules` lista as regras que teriam recusado o pedido. `at` é o instante do relógio da API no momento do encaixe, aqui o de `API_NOW`. Um encaixe no horário de Paula Reis continua recusado com 409 `SLOT_TAKEN`.

### Cancelar uma consulta

`DELETE /appointments/:id`, com o motivo no corpo. A linha não é apagada: o status vira `cancelled` e o horário volta a ficar livre.

```bash
curl -X DELETE http://localhost:3001/appointments/66666666-6666-4666-8666-000000000001 \
  -H 'Content-Type: application/json' \
  -d '{"reason":"Paciente pediu para remarcar"}'
```

Resposta 200:

```json
{
  "id": "66666666-6666-4666-8666-000000000001",
  "professionalId": "22222222-2222-4222-8222-222222222222",
  "patientName": "Paula Reis",
  "start": "2027-03-01T09:00:00-03:00",
  "end": "2027-03-01T09:30:00-03:00",
  "durationMinutes": 30,
  "serviceId": null,
  "status": "cancelled",
  "cancelledAt": "2027-02-26T09:00:00-03:00",
  "cancellationReason": "Paciente pediu para remarcar",
  "override": null
}
```

Depois disso, 2027-03-01 passa a ter 16 slots, com 09:00 de volta. Cancelar de novo devolve 200 com o mesmo corpo, e o primeiro motivo fica (API-D-17). Sem `reason`, a resposta é 400:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos.",
    "details": [{ "field": "reason", "message": "Informe reason." }]
  }
}
```

## Integração com o front

As rotas desta seção são da história 02 (API-D-24 a API-D-32). Os exemplos supõem o mesmo servidor com `API_NOW=2027-02-26T09:00:00-03:00` e rodam em ordem, a partir do banco recém-semeado: rode `npm run db:seed` antes de começar, porque os exemplos de cima também mudam a consulta de Paula Reis. As respostas foram coladas de uma execução real.

### Os cinco status

| Status      | Na tela                | Ocupa o horário |
| ----------- | ---------------------- | --------------- |
| `scheduled` | Aguardando confirmação | Sim             |
| `confirmed` | Confirmada             | Sim             |
| `completed` | Realizada              | Sim             |
| `no_show`   | Não compareceu         | Sim             |
| `cancelled` | Cancelada              | Não             |

Toda consulta nova nasce `scheduled`. Só a cancelada libera o horário, na conferência do domínio e na constraint do banco (API-D-24). As regras de cada mudança estão na API-D-25 (status), API-D-26 (cancelar), API-D-27 (remarcar) e API-D-28 (desfazer), com os mesmos textos do front. A mudança de status e a remarcação só gravam se o status e o início ainda são os que as regras conferiram. Se outro pedido mudou a consulta no meio, a API lê de novo e confere outra vez (API-D-25, item 6, e API-D-27, item 5).

### Ler a clínica

`GET /clinics/:clinicId` traz numa chamada só o que a agenda precisa antes da semana (API-D-29). `now` é o instante do relógio da API, com o offset da clínica.

```bash
curl http://localhost:3001/clinics/11111111-1111-4111-8111-111111111111
```

Resposta 200:

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "name": "Clínica Exemplo",
  "timeZone": "America/Sao_Paulo",
  "now": "2027-02-26T09:00:00-03:00",
  "minNoticeMinutes": 120,
  "horizonDays": 90,
  "professionals": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "name": "Dra. Ana Exemplo",
      "specialty": "Clínica geral",
      "durationMinutes": 30
    },
    {
      "id": "33333333-3333-4333-8333-333333333333",
      "name": "Dr. Bruno Fictício",
      "specialty": "Dermatologia",
      "durationMinutes": 45
    }
  ],
  "services": [
    {
      "id": "77777777-7777-4777-8777-000000000001",
      "name": "Consulta",
      "durationMinutes": 30
    },
    {
      "id": "77777777-7777-4777-8777-000000000003",
      "name": "Procedimento",
      "durationMinutes": 60
    },
    {
      "id": "77777777-7777-4777-8777-000000000002",
      "name": "Retorno",
      "durationMinutes": 15
    }
  ]
}
```

Clínica que não existe, ou id mal formado, dá 404 `CLINIC_NOT_FOUND`.

### Consultas de um período

`GET /clinics/:clinicId/appointments?from=YYYY-MM-DD&to=YYYY-MM-DD` devolve as consultas de todos os profissionais da clínica que começam entre `from` e `to`, inclusive, no calendário da clínica. Entram todos os status, também as canceladas, por início e id. O período segue a regra do `GET` de disponibilidade (até 31 dias).

```bash
curl "http://localhost:3001/clinics/11111111-1111-4111-8111-111111111111/appointments?from=2027-03-01&to=2027-03-07"
```

Resposta 200:

```json
{
  "appointments": [
    {
      "id": "66666666-6666-4666-8666-000000000001",
      "professionalId": "22222222-2222-4222-8222-222222222222",
      "patientName": "Paula Reis",
      "start": "2027-03-01T09:00:00-03:00",
      "end": "2027-03-01T09:30:00-03:00",
      "durationMinutes": 30,
      "serviceId": null,
      "status": "scheduled",
      "cancelledAt": null,
      "cancellationReason": null,
      "override": null
    },
    {
      "id": "66666666-6666-4666-8666-000000000002",
      "professionalId": "22222222-2222-4222-8222-222222222222",
      "patientName": "Marcos Exemplo",
      "start": "2027-03-01T10:00:00-03:00",
      "end": "2027-03-01T10:30:00-03:00",
      "durationMinutes": 30,
      "serviceId": null,
      "status": "cancelled",
      "cancelledAt": "2027-02-25T16:00:00-03:00",
      "cancellationReason": "Paciente pediu para remarcar (exemplo fictício)",
      "override": null
    }
  ]
}
```

### Mudar o status

`POST /appointments/:id/status`, com `status` igual a `confirmed`, `completed` ou `no_show` (API-D-25). Quem decide o que é passado é o relógio da API, nunca o do front. Confirmar Paula Reis, que é na segunda seguinte:

```bash
curl -X POST http://localhost:3001/appointments/66666666-6666-4666-8666-000000000001/status \
  -H 'Content-Type: application/json' \
  -d '{"status":"confirmed"}'
```

Resposta 200, com a consulta no formato de sempre:

```json
{
  "id": "66666666-6666-4666-8666-000000000001",
  "professionalId": "22222222-2222-4222-8222-222222222222",
  "patientName": "Paula Reis",
  "start": "2027-03-01T09:00:00-03:00",
  "end": "2027-03-01T09:30:00-03:00",
  "durationMinutes": 30,
  "serviceId": null,
  "status": "confirmed",
  "cancelledAt": null,
  "cancellationReason": null,
  "override": null
}
```

Marcar como realizada uma consulta que ainda não começou dá 409, com o texto do front:

```bash
curl -X POST http://localhost:3001/appointments/66666666-6666-4666-8666-000000000001/status \
  -H 'Content-Type: application/json' \
  -d '{"status":"completed"}'
```

```json
{
  "error": {
    "code": "TRANSITION_NOT_ALLOWED",
    "message": "A consulta ainda não começou."
  }
}
```

`scheduled` e `cancelled` não entram nessa rota: voltar a aguardar é remarcar, e cancelar é o `DELETE`. Pedir um deles dá 400:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos.",
    "details": [
      {
        "field": "status",
        "message": "Informe status: confirmed, completed, no_show."
      }
    ]
  }
}
```

### Desfazer o cancelamento

`POST /appointments/:id/undo-cancellation`, sem corpo (API-D-28). Ao cancelar, a API guarda o status de antes; desfazer volta a ele e limpa `cancelledAt` e `cancellationReason`. Um CHECK no banco garante que o status guardado é sempre `scheduled`, `confirmed` ou `no_show`, e só numa consulta cancelada (API-D-26, item 4). Primeiro, cancele a consulta que acabou de ser confirmada:

```bash
curl -X DELETE http://localhost:3001/appointments/66666666-6666-4666-8666-000000000001 \
  -H 'Content-Type: application/json' \
  -d '{"reason":"Paciente pediu para desmarcar"}'
```

A resposta é 200 com `"status": "cancelled"` e `"cancelledAt": "2027-02-26T09:00:00-03:00"`. Agora desfaça:

```bash
curl -X POST http://localhost:3001/appointments/66666666-6666-4666-8666-000000000001/undo-cancellation
```

Resposta 200, de volta a confirmada:

```json
{
  "id": "66666666-6666-4666-8666-000000000001",
  "professionalId": "22222222-2222-4222-8222-222222222222",
  "patientName": "Paula Reis",
  "start": "2027-03-01T09:00:00-03:00",
  "end": "2027-03-01T09:30:00-03:00",
  "durationMinutes": 30,
  "serviceId": null,
  "status": "confirmed",
  "cancelledAt": null,
  "cancellationReason": null,
  "override": null
}
```

Desfazer de novo, ou desfazer o cancelamento de Marcos Exemplo, que o seed gravou sem status anterior, dá 409:

```bash
curl -X POST http://localhost:3001/appointments/66666666-6666-4666-8666-000000000002/undo-cancellation
```

```json
{
  "error": {
    "code": "UNDO_NOT_ALLOWED",
    "message": "Este cancelamento não pode mais ser desfeito."
  }
}
```

Desfazer não confere relógio nem regra de horário: uma consulta no passado ou num bloqueio volta mesmo assim. O único limite é o horário: se outra consulta o ocupou depois do cancelamento, a resposta é 409 `SLOT_TAKEN`, "Horário já ocupado.", e a consulta continua cancelada, com o motivo e o status guardado. Não há prazo para desfazer; quem decide quando oferecer o botão é a tela.

### Remarcar

`POST /appointments/:id/reschedule`, com `start` no mesmo formato do `POST /appointments` (API-D-27). Valem as mesmas regras da marcação, com a duração gravada na consulta, e a própria consulta não conta como conflito. A consulta mantém o id, o paciente e o serviço, volta a `scheduled` e perde o encaixe, se tinha.

```bash
curl -X POST http://localhost:3001/appointments/66666666-6666-4666-8666-000000000001/reschedule \
  -H 'Content-Type: application/json' \
  -d '{"start":"2027-03-02T10:00:00-03:00"}'
```

Resposta 200, de confirmada para aguardando confirmação:

```json
{
  "id": "66666666-6666-4666-8666-000000000001",
  "professionalId": "22222222-2222-4222-8222-222222222222",
  "patientName": "Paula Reis",
  "start": "2027-03-02T10:00:00-03:00",
  "end": "2027-03-02T10:30:00-03:00",
  "durationMinutes": 30,
  "serviceId": null,
  "status": "scheduled",
  "cancelledAt": null,
  "cancellationReason": null,
  "override": null
}
```

Repetir o mesmo pedido dá 422 `SAME_START`, "Escolha uma data ou um horário diferente do atual.". Remarcar para o dia do Congresso (`2027-03-03T10:00:00-03:00`) dá 422 `PROFESSIONAL_BLOCKED`, "Data indisponível: Congresso.", como no `POST`. Consulta cancelada ou realizada dá 409 `TRANSITION_NOT_ALLOWED`.

### CORS

O navegador só aceita a resposta da API se a origem da página estiver em `CORS_ORIGINS` (API-D-30). A resposta traz a origem exata, nunca `*`, e sem credenciais. `CORS_ORIGINS` com `*`, sozinho ou no meio da lista, impede o servidor de subir, com uma mensagem que explica o motivo e código de saída 1. O preflight do navegador, sem o cabeçalho `Date`:

```bash
curl -i -X OPTIONS http://localhost:3001/appointments/66666666-6666-4666-8666-000000000001/undo-cancellation \
  -H 'Origin: http://localhost:3000' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: Content-Type'
```

```text
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:3000
Vary: Origin, Access-Control-Request-Headers
Access-Control-Allow-Methods: GET,POST,DELETE,OPTIONS
Access-Control-Allow-Headers: Content-Type
```

Com uma origem de fora da lista, a resposta sai sem `Access-Control-Allow-Origin` e o navegador a bloqueia. Pedidos sem `Origin`, como os do curl, funcionam como sempre.

## Seed de demonstração

`npm run db:seed:demo` roda o seed fixo e depois cria consultas fictícias da Dra. Ana e do Dr. Bruno na semana anterior, na atual e na seguinte à data de hoje no fuso da clínica, de segunda a domingo (API-D-31). "Hoje" é a do relógio da API: com `API_NOW`, a data dele.

```bash
npm run db:seed:demo
```

Com `API_NOW=2027-02-26T09:00:00-03:00`, a saída foi:

```text
Seed de demonstração aplicado em postgres://agenda:***@localhost:5433/agenda com o relógio em 2027-02-26T09:00:00-03:00 (API_NOW): 169 consultas da Dra. Ana e do Dr. Bruno de 2027-02-15 a 2027-03-06, além das duas do seed fixo.
Aviso: todas as consultas da Dra. Ana e do Dr. Bruno foram apagadas e recriadas, inclusive as marcadas à mão.
```

- **O que ele apaga:** como o `db:seed`, todas as consultas da Dra. Ana e do Dr. Bruno, inclusive as marcadas à mão. Rodar de novo apaga e recria. O `db:seed` depois apaga as de demonstração e deixa só as duas do seed fixo.
- **O que ele cria:** consultas dentro do expediente e da duração de cada profissional, fora dos bloqueios, sem sobreposição entre elas (nem com as canceladas) e sem cobrir as duas do seed fixo. Entre as que já passaram há os cinco status; entre as do futuro, só aguardando, confirmada e cancelada. As canceladas têm motivo e não têm status anterior guardado, então não se desfazem.
- **Determinístico:** a semente é fixa e os ids saem de um hash dela, do profissional e do início. Para o mesmo instante, as linhas são sempre as mesmas, com os mesmos ids. Em outro dia, a agenda é outra.
- Os nomes são fictícios, os mesmos do mock do front. Tudo é gravado numa transação só: se algo falhar, o banco fica como estava.
- Com o seed de demonstração, a disponibilidade e os exemplos de curl acima mudam. Rode `npm run db:seed` para voltar a eles.

## Rodando com o front

A agenda do front (`apps/web`) pode falar com esta API em vez da API fake dela. São dois terminais, ambos na raiz.

Uma vez só, prepare o banco com o seed de demonstração, para a semana de hoje ter consultas:

```bash
npm install
cp apps/api/.env.example apps/api/.env
npm run db:up
npm run db:migrate
npm run db:seed:demo
```

Terminal 1, a API em `http://localhost:3001`:

```bash
npm run dev:api
```

Terminal 2, o front em `http://localhost:3000`, apontando para a API:

```bash
NEXT_PUBLIC_API_URL=http://localhost:3001 npm run dev
```

- O front lê `NEXT_PUBLIC_API_URL` para escolher a API de verdade. Quem implementa essa leitura e o adaptador HTTP é a história 08 do front ([tarefas](../../docs/tasks/08-api-real.md)). Sem a variável, o front continua com a API fake.
- No modo integrado, rode a API **sem** `API_NOW` (D-83 do front). A tela usa o relógio do navegador e a API decide com o dela; com o relógio fixo, a API recusaria ações que a tela oferece. Deixe `API_NOW` comentado no `.env`.
- O CORS padrão já libera `http://localhost:3000`. Se abrir o front por outro endereço, como `http://127.0.0.1:3000`, inclua-o em `CORS_ORIGINS`.
- O id da Clínica Exemplo é `11111111-1111-4111-8111-111111111111`.
- A API só roda local. O site publicado na Vercel continua com a API fake.

## Arquitetura

O código segue portas e adaptadores (hexagonal), conforme a API-D-02.

```text
src/
  domain/                  entidades e regras puras: tempo da clínica, intervalos, grade,
                           expediente, bloqueios, disponibilidade e motivos de recusa
  application/             casos de uso: disponibilidade, marcar, cancelar, mudar o status,
                           remarcar, desfazer o cancelamento e as leituras da clínica
    ports/                 interfaces que os casos de uso usam: repositórios e relógio
  adapters/
    inbound/http/          app Hono, rotas, schemas Zod, tradutor de erros e OpenAPI
    outbound/clock/        relógio real e relógio fixo (API_NOW)
    outbound/memory/       repositórios em memória, para os testes de caso de uso
    outbound/postgres/     schema Drizzle, migrações, seeds e repositórios Postgres
  main.ts                  composition root: monta os adaptadores reais e sobe o servidor
scripts/                   db:migrate, db:seed e db:seed:demo, com mensagens de erro em português
test/                      espelha src/, mais architecture.test.ts e support/
```

As dependências só apontam para dentro. `adapters` conhece `application`, `application` conhece `domain`, e `domain` não conhece ninguém. As regras recebem `now` por parâmetro e rodam em teste sem banco, como as regras do front em `apps/web/lib/`.

O `test/architecture.test.ts` garante essa regra lendo a árvore sintática de cada arquivo de `src/`:

- `src/domain/` não importa de `application/` nem de `adapters/`.
- `src/application/` não importa de `adapters/`.
- Nenhuma das duas camadas importa o Hono nem o Drizzle.
- Nenhuma das duas camadas chama `new Date()` sem argumento nem `Date.now()`. O instante atual vem sempre da porta `Clock`.

Comentários e strings não contam como violação. O teste também confere que a guarda acusa cada caso proibido.

Os repositórios em memória e os do Postgres passam pela mesma suíte de contrato (`test/adapters/outbound/repository-contract.ts`, API-CA-43). O repositório em memória imita a constraint contra marcação dupla. As rotas são testadas com `app.request`, sem abrir porta.

## Fuso e horário de verão

- O banco guarda início e fim das consultas em `timestamptz`, ou seja, instantes em UTC (API-D-03).
- O domínio converte entre instante e relógio de parede da clínica com `Intl.DateTimeFormat`, no fuso da clínica.
- Para andar de um dia ao outro, o domínio soma dias no calendário, nunca 24 horas em milissegundos.
- As respostas mostram cada `start` e `end` com o offset da clínica naquele instante, nunca com `Z`.
- O fuso do processo não muda nada. Os testes rodam em UTC e em `Asia/Tokyo`, e uma clínica em `America/Manaus` é testada com o processo em UTC (API-CA-47).

O horário de verão segue a API-D-18 e é testado em `America/New_York` (API-CA-48 e API-CA-49):

- **Hora que não existe.** Quando o relógio pula, por exemplo de 02:00 para 03:00 em 2027-03-14, a grade não oferece os slots dessa hora. Um início ou fim de expediente que cai no pulo vai para o primeiro instante válido depois dele.
- **Hora repetida.** Quando o relógio volta, por exemplo 01:00 a 01:59 em 2027-11-07, a grade usa só a primeira ocorrência. O `POST` recebe o instante com offset, então aceita a segunda ocorrência (`01:30-05:00`) se ela passar nas regras.
- **Duração em minutos reais.** O fim é o início mais a duração em instantes. Um slot de 30 minutos às 01:30 (`-05:00`) no dia do pulo termina às 03:00 (`-04:00`).
- **Bloqueio por trecho na hora repetida (item 6).** O bloqueio pega as duas ocorrências. O início é a primeira ocorrência. O fim é um minuto depois da última ocorrência do minuto anterior a ele. Em 2027-11-07, o bloqueio das 01:00 às 01:30 vai de `05:00Z` a `06:30Z`. O bloqueio das 00:30 às 01:00 não tem minuto repetido e termina na primeira 01:00 (`05:00Z`). O bloqueio de dia inteiro não muda.

A conversão fica em `src/domain/clinic-time.ts`. Os testes ficam em `test/domain/timezones.test.ts` e `test/adapters/inbound/http/timezones.test.ts`.

## Dupla marcação

São duas camadas, conforme a API-D-04.

1. **Conferência no domínio.** Antes de gravar, o caso de uso carrega as consultas do profissional no intervalo pedido, e o domínio confere a sobreposição. É o caso comum, e é o que dá a resposta certa: 409 `SLOT_TAKEN`, "Horário já ocupado.".
2. **Constraint no banco como garantia.** A exclusion constraint `appointments_no_overlap` (com `btree_gist`) impede duas consultas não canceladas do mesmo profissional com intervalos `[início, fim)` sobrepostos. Ela é parcial (`WHERE status <> 'cancelled'`), então cancelar libera o horário. Quando dois pedidos passam juntos pela conferência, ela recusa o segundo. Não há lock manual nem transação serializável.

O repositório Postgres (`src/adapters/outbound/postgres/repositories/appointments.ts`) traduz o que o banco devolve:

- **`23P01` (`exclusion_violation`)** vira `AppointmentConflictError`. O caso de uso responde com o mesmo 409 `SLOT_TAKEN` da conferência no domínio.
- **`40P01` (`deadlock_detected`)** leva a uma nova tentativa da gravação, até 3 vezes no total. Vale para a inserção da marcação e para os `UPDATE` da remarcação e do desfazer, que passam pela mesma constraint (API-D-27 e API-D-28). Duas inserções sobrepostas ao mesmo tempo podem travar uma à outra no índice GiST. O Postgres derruba uma das duas e desfaz a transação dela. Na nova tentativa, a perdedora recebe `23P01` e responde 409, ou grava, se a vencedora não ficou. Se o deadlock se repetir nas 3 tentativas, o erro sobe como veio (500 `INTERNAL_ERROR`), porque deadlock nem sempre quer dizer horário ocupado.

O teste `test/adapters/inbound/http/concurrency.test.ts` (API-CA-44) dispara pares de pedidos simultâneos em duas conexões. Ele confere, 20 vezes por par, que sempre sai um 201 e um 409 e que só uma consulta fica gravada. Os pares usam o mesmo horário e horários que só se sobrepõem em parte. Um caso força os dois pedidos a ler a agenda livre antes de qualquer gravação, para só a constraint poder recusar.

## Encaixe

O encaixe permite marcar fora das regras, de forma explícita e registrada (API-D-22).

- O `POST` aceita `override: { "reason": "..." }`. O `reason` precisa ter de 3 a 200 caracteres, sem contar os espaços das pontas. Fora disso, a resposta é 400 `VALIDATION_ERROR` com `field` igual a `override.reason`.
- Com `override`, a consulta é marcada mesmo que falhe em `TOO_SOON`, `BEYOND_HORIZON`, `CLINIC_BLOCKED`, `PROFESSIONAL_BLOCKED` ou `OUTSIDE_WORKING_HOURS`.
- O encaixe nunca passa por cima de `IN_THE_PAST` nem de `SLOT_TAKEN`. A constraint contra marcação dupla vale para todas as consultas.
- A consulta guarda e devolve `override` com `reason`, `overriddenRules` e `at`. `overriddenRules` segue a ordem da API-D-16 e fica vazia quando nenhuma regra falhou. `at` é o instante do relógio da API.
- No banco, o encaixe ocupa três colunas da tabela de consultas. Uma constraint de checagem garante que as três andam juntas. Na consulta comum, `override` sai `null`.

## Erros

Todo erro tem o mesmo envelope (API-D-15):

```json
{ "error": { "code": "CODIGO_DE_MAQUINA", "message": "Texto em português." } }
```

Só o `VALIDATION_ERROR` traz também `details`, uma lista de `{ "field": "...", "message": "..." }`. O texto de `details` pode mudar. O `code` e o `field` são estáveis.

| HTTP | Código                   | Mensagem                                                                                    |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------- |
| 400  | `VALIDATION_ERROR`       | Dados inválidos.                                                                            |
| 404  | `CLINIC_NOT_FOUND`       | Clínica não encontrada.                                                                     |
| 404  | `PROFESSIONAL_NOT_FOUND` | Profissional não encontrado.                                                                |
| 404  | `APPOINTMENT_NOT_FOUND`  | Consulta não encontrada.                                                                    |
| 404  | `SERVICE_NOT_FOUND`      | Serviço não encontrado.                                                                     |
| 404  | `NOT_FOUND`              | Rota não encontrada.                                                                        |
| 409  | `SLOT_TAKEN`             | Horário já ocupado.                                                                         |
| 409  | `TRANSITION_NOT_ALLOWED` | O motivo da recusa, com o texto do front, como A consulta ainda não começou. (API-D-25)     |
| 409  | `UNDO_NOT_ALLOWED`       | Este cancelamento não pode mais ser desfeito.                                               |
| 422  | `SAME_START`             | Escolha uma data ou um horário diferente do atual.                                          |
| 422  | `IN_THE_PAST`            | Horário já passou.                                                                          |
| 422  | `TOO_SOON`               | Antecedência mínima de 120 minutos não respeitada.                                          |
| 422  | `BEYOND_HORIZON`         | Fora do horizonte de agendamento: só é possível marcar até 27/05/2027.                      |
| 422  | `CLINIC_BLOCKED`         | Data indisponível: Carnaval. (dia inteiro) ou Horário indisponível: Reunião geral. (trecho) |
| 422  | `PROFESSIONAL_BLOCKED`   | Os mesmos textos, com o motivo do bloqueio do profissional.                                 |
| 422  | `OUTSIDE_WORKING_HOURS`  | Fora do horário de atendimento.                                                             |
| 500  | `INTERNAL_ERROR`         | Erro inesperado. Tente de novo.                                                             |

- Os textos de `TOO_SOON` e `BEYOND_HORIZON` são os do seed com `API_NOW=2027-02-26T09:00:00-03:00`. O número e a data saem da clínica e do relógio.
- Quando mais de uma regra falha, a resposta traz só o primeiro motivo, na ordem da API-D-16: `IN_THE_PAST`, `TOO_SOON`, `BEYOND_HORIZON`, `CLINIC_BLOCKED`, `PROFESSIONAL_BLOCKED`, `OUTSIDE_WORKING_HOURS` e, por último, `SLOT_TAKEN`.
- Um id mal formado, como `abc`, é tratado como inexistente e dá 404, nunca 400 nem 500.
- O 500 não leva detalhe interno na resposta. O erro completo vai só para o log.
- O tradutor central fica em `src/adapters/inbound/http/errors.ts`.

## O que ficou de fora e por quê

Fora do escopo, conforme as histórias 01 e 02 (API-D-32, item 3):

- **Login e registro de quem fez cada ação.** Por isso o encaixe guarda o motivo e o instante, mas não quem o fez.
- **Cadastro pela API** de clínica, profissional, serviço e bloqueio. Os dados vêm do seed.
- **Dados do paciente além do nome**, como CPF, telefone e e-mail. A API guarda só o mínimo, pela LGPD.
- **Deploy da API.** Ela roda só local, e o site publicado do front continua com a API fake.
- **Encaixe na remarcação** e **trocar o profissional ou o serviço ao remarcar.**
- **Prazo para desfazer um cancelamento** e **paginação** das listas.
- **Expediente que cruza a meia-noite.**

Da história 02, nada foi cortado: o desfazer, o seed de demonstração e o OpenAPI das rotas novas, que eram cortáveis, estão entregues.

Consequências aceitas nas decisões:

- No dia em que o relógio volta, a hora repetida aparece uma vez só na grade (API-D-18). A segunda ocorrência só entra pelo `POST`, com offset.
- Uma consulta marcada fora da grade pode esconder dois slots e deixar um buraco que o `GET` não oferece (API-D-07 e API-D-11).
- A página `/docs` carrega o Swagger UI por CDN. Sem internet, ela mostra o link para `/openapi.json`, que funciona offline.
- Rodar o seed de novo apaga todas as consultas da Dra. Ana e do Dr. Bruno, inclusive as marcadas à mão, antes de recriar as dele. Assim os exemplos deste README sempre batem e o seed nunca esbarra na constraint (ponto em aberto 1 das tarefas, aprovado). O `db:seed:demo` faz o mesmo.
- O seed de demonstração depende da data em que roda: em outro dia, gera outra agenda (API-D-31).
- Sem login, qualquer cliente da API pode desfazer um cancelamento antigo que tenha o status anterior guardado (API-D-28).
- Perto do início de uma consulta, a tela e a API podem discordar por alguns segundos sobre o que já passou. A API decide (API-D-25).
