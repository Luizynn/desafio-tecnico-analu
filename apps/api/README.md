# API: motor de disponibilidade de agenda

Backend do monorepo, para o desafio [Motor de disponibilidade de agenda](https://github.com/analu-hq/jobs/blob/main/desafios/disponibilidade-agenda.md) da Analu. Em construção: a fase B1 (fundação) está pronta, com `GET /health`, o relógio injetado, o Postgres e a trava contra marcação dupla no banco. A fase B2 também: as regras de disponibilidade ficam em `src/domain/` como funções puras, testadas sem banco. A B3 ligou essas regras aos repositórios (em memória e no Postgres), aos casos de uso de consultar, marcar e cancelar, e ao seed fictício. A B4 abriu as rotas HTTP: `GET /professionals/:id/availability`, `POST /appointments` e `DELETE /appointments/:id`. Bônus, hard core e o README completo chegam nas fases B5 e B6 (`docs/backend/tasks/01-motor-de-disponibilidade.md`).

## Stack

- [Bun](https://bun.sh) como runtime e `bun test` nos testes
- [Hono](https://hono.dev) no HTTP
- [PostgreSQL 16](https://www.postgresql.org) com Docker Compose, [Drizzle ORM](https://orm.drizzle.team) e o driver [postgres.js](https://github.com/porsager/postgres)
- [Zod](https://zod.dev) para validar a entrada (a partir da fase B4)

## Como rodar

Da raiz do repositório, com o Docker aberto:

```bash
npm install
cp apps/api/.env.example apps/api/.env   # DATABASE_URL, PORT e API_NOW (comentado)
npm run db:up                            # sobe o Postgres e espera o healthcheck
npm run db:migrate                       # aplica as migrações (explica o erro se não achar o banco)
npm run db:seed                          # dados fictícios da API-D-19 (apaga as consultas da Ana e do Bruno)
npm run dev:api                          # http://localhost:3001/health
npm run test:api                         # todos os testes
npm run test:api:tz                      # os mesmos com TZ=Asia/Tokyo
docker compose down                      # para o banco (down -v apaga os dados)
```

Sem `DATABASE_URL`, os testes que precisam do banco são pulados com um aviso e o resto roda. Na CI (`CI=true`) a falta dela faz os testes falharem, para nunca passarem em branco.

Com o servidor no ar, `GET /docs` abre a documentação navegável (Swagger UI, carregado por CDN) e `GET /openapi.json` devolve o documento OpenAPI 3.1, gerado dos mesmos schemas Zod que validam a entrada.

Ids fixos do seed, para os exemplos:

| Registro                    | Id                                     |
| --------------------------- | -------------------------------------- |
| Clínica Exemplo             | `11111111-1111-4111-8111-111111111111` |
| Dra. Ana Exemplo (30 min)   | `22222222-2222-4222-8222-222222222222` |
| Dr. Bruno Fictício (45 min) | `33333333-3333-4333-8333-333333333333` |
| Consulta (30 min)           | `77777777-7777-4777-8777-000000000001` |
| Retorno (15 min)            | `77777777-7777-4777-8777-000000000002` |
| Procedimento (60 min)       | `77777777-7777-4777-8777-000000000003` |

`API_NOW=2027-02-26T09:00:00-03:00` fixa o relógio da API nesse instante (API-D-20). Um valor inválido impede o servidor de subir e explica o formato esperado.

## Estrutura

Ports e adapters (hexagonal), conforme a decisão API-D-02 em `docs/backend/decisoes.md`:

```
src/
  domain/                  entidades e regras puras; recebem `now` por parâmetro, sem I/O
  application/             casos de uso (consultar disponibilidade, marcar, cancelar)
    ports/                 interfaces que os casos de uso usam: repositórios e relógio
  adapters/
    inbound/http/app.ts    o app Hono e as rotas (testado com app.request, sem abrir porta)
    outbound/              implementações das portas: relógio e Postgres (memória chega na fase B3)
  main.ts                  composition root: monta os adaptadores reais e sobe o servidor
test/                      espelha `src/` (ex.: test/adapters/inbound/http/health.test.ts)
```

As dependências só apontam para dentro: `adapters` conhece `application`, `application` conhece `domain` e `domain` não conhece ninguém (nem Hono, nem Drizzle). Assim as regras de disponibilidade rodam em teste sem banco, como as regras do front em `apps/web/lib/`.

## Marcação dupla e pedidos simultâneos

Duas camadas, conforme a decisão API-D-04:

1. **Conferência no domínio.** Antes de gravar, o caso de uso de marcar carrega as consultas do profissional e o domínio confere a sobreposição. É o caso comum, e é o que dá a resposta certa: 409 `SLOT_TAKEN`, "Horário já ocupado.".
2. **Constraint no banco como garantia.** A exclusion constraint `appointments_no_overlap` (com `btree_gist`) impede duas consultas não canceladas do mesmo profissional com intervalos `[início, fim)` sobrepostos. Quando dois pedidos passam juntos pela conferência, ela recusa o segundo. Não há lock manual nem transação serializável.

O repositório Postgres (`src/adapters/outbound/postgres/repositories/appointments.ts`) traduz o que o banco devolve:

- **`23P01` (`exclusion_violation`)** vira `AppointmentConflictError`, que o caso de uso responde com o mesmo 409 `SLOT_TAKEN` da conferência no domínio.
- **`40P01` (`deadlock_detected`)** leva a uma nova tentativa da inserção, até 3 vezes no total. Duas inserções sobrepostas ao mesmo tempo podem travar uma à outra: cada uma já pôs a sua entrada no índice GiST e espera a da outra, ainda sem commit. O Postgres derruba uma das duas e desfaz a transação dela. Na nova tentativa, a vencedora já foi gravada, então a perdedora recebe `23P01` e responde 409, ou grava, se a vencedora não ficou. Se o deadlock se repetir nas 3 tentativas, o erro sobe como veio (500 `INTERNAL_ERROR`): deadlock nem sempre quer dizer horário ocupado.

O teste `test/adapters/inbound/http/concurrency.test.ts` (API-CA-44) dispara pares de pedidos simultâneos em duas conexões e confere, 20 vezes por par, que sempre sai um 201 e um 409 e que só uma consulta fica gravada. Também força os dois pedidos a ler a agenda livre antes de qualquer gravação, para só a constraint poder recusar.
