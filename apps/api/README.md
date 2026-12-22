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

```
src/app.ts     o app Hono e as rotas (testado com app.request, sem abrir porta)
src/index.ts   sobe o servidor com o Bun
test/          testes
```

As regras de disponibilidade vão ficar em funções puras, separadas do HTTP e do banco, como as regras do front em `apps/web/lib/`.
