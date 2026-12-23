# API: motor de disponibilidade de agenda

Backend do monorepo, para o desafio [Motor de disponibilidade de agenda](https://github.com/analu-hq/jobs/blob/main/desafios/disponibilidade-agenda.md) da Analu. Em construção: por enquanto só o esqueleto, com `GET /health`.

## Stack

- [Bun](https://bun.sh) como runtime e `bun test` nos testes
- [Hono](https://hono.dev) no HTTP

## Como rodar

Da raiz do repositório:

```bash
npm install
npm run dev:api        # http://localhost:3001
npm run test:api
```

## Estrutura

Ports e adapters (hexagonal), conforme a decisão API-D-02 em `docs/backend/decisoes.md`:

```
src/
  domain/                  entidades e regras puras; recebem `now` por parâmetro, sem I/O
  application/             casos de uso (consultar disponibilidade, marcar, cancelar)
    ports/                 interfaces que os casos de uso usam: repositórios e relógio
  adapters/
    inbound/http/app.ts    o app Hono e as rotas (testado com app.request, sem abrir porta)
    outbound/              implementações das portas: Postgres, memória, relógio
  main.ts                  composition root: monta os adaptadores reais e sobe o servidor
test/                      espelha `src/` (ex.: test/adapters/inbound/http/health.test.ts)
```

As dependências só apontam para dentro: `adapters` conhece `application`, `application` conhece `domain` e `domain` não conhece ninguém (nem Hono, nem Drizzle). Assim as regras de disponibilidade rodam em teste sem banco, como as regras do front em `apps/web/lib/`.
