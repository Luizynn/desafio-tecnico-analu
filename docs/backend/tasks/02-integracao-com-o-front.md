# Tarefas da história 02 do backend. Integração com o front da agenda

- História: `docs/backend/historias/02-integracao-com-o-front.md` (API-CA-52 a API-CA-65)
- Decisões: API-D-24 a API-D-32 em `docs/backend/decisoes.md`, aprovadas em 2026-12-25. O plano segue o que está escrito nelas.
- Já decidido pela coordenação: o backend não é publicado, o cancelamento usa um motivo fixo e os modais do front não consultam a disponibilidade.
- Branch: `feat/extras-grade-e-api`
- Os caminhos sem prefixo são relativos a `apps/api/`. Os que começam com `.github/`, `docs/` ou `package.json` da raiz são da raiz.
- Cada fase vira um milestone e cada tarefa vira uma issue, com um commit. A revisão não tem commit.
- Esta história vem antes da história 08 do front (`docs/tasks/08-api-real.md`).

## Como trabalhar

- A tarefa de `testes` vem antes da implementação. O commit de teste fica vermelho até o commit seguinte, então o PR só entra com a CI verde. A tarefa de teste pode criar as assinaturas vazias de que o `typecheck` precisa, sem regra dentro.
- Teste de domínio e de caso de uso roda sem banco. Teste que precisa de Postgres segue a regra da história 01: pulado sem `DATABASE_URL` na máquina local, falha na CI.
- Regra nova é função pura em `src/domain/` e recebe `now`.
- Cada rota nova entra em `errors.ts` com os códigos dela. O documento OpenAPI é completado na fase I7.
- Nenhum critério da história 01 (API-CA-01 a API-CA-51) muda de valor esperado. Se um teste antigo precisar mudar por causa de uma decisão nova (por exemplo, "cancelar só se `scheduled`"), o commit diz qual decisão.

## Prioridade e cortes

- Obrigatório (o front depende): I1 a I4 e o README (I7-T3).
- Bônus: I5 (desfazer), I6 (seed de demonstração) e I7-T1 e T2 (OpenAPI).
- Se faltar tempo, cortar nesta ordem: (1) OpenAPI; (2) desfazer (I5); (3) seed de demonstração (I6).
- Sem o desfazer, o adaptador do front não implementa `undoCancellation` (ver R-T7).
- Sem o seed de demonstração, o teste de ponta a ponta do front (CA-421) também sai.
- Não há item hard core.

## Fase I1 · Leituras e CORS (obrigatório)

- [x] **I1-T1** · testes · `test: contrato das leituras de clínica e de consultas do período`
  - Arquivos: `test/adapters/outbound/repository-contract.ts`, `test/support/fixtures.ts`, `src/application/ports/repositories.ts` (só assinaturas)
  - Pronto quando: a mesma suíte, em memória e no Postgres, cobre profissionais e serviços da clínica por nome, e consultas da clínica num intervalo (todos os status que existem hoje, ordem por início e id, outra clínica de fora, fronteiras do dia no fuso da clínica, id mal formado)
  - Critérios: API-CA-53, API-CA-54, API-CA-65 (contrato)
  - Decisões: API-D-29
- [x] **I1-T2** · engenheiro · `feat: repositórios com as leituras da agenda`
  - Arquivos: `src/application/ports/repositories.ts`, `src/adapters/outbound/memory/`, `src/adapters/outbound/postgres/repositories/`
  - Pronto quando: a suíte do I1-T1 passa nos dois adaptadores
  - Critérios: API-CA-53, API-CA-54
  - Decisões: API-D-29
- [x] **I1-T3** · testes · `test: rotas de leitura da clínica e das consultas`
  - Arquivos: `test/adapters/inbound/http/clinics.test.ts`
  - Pronto quando: cobre o corpo exato de API-CA-53 com relógio fixo, `CLINIC_NOT_FOUND` para UUID inexistente e `abc`, o corpo de API-CA-54 com o seed, offset `-03:00`, 23:30 do último dia dentro e 00:00 do dia seguinte fora, `VALIDATION_ERROR` com `field` nos casos da API-D-12, lista vazia, e nenhuma escrita no banco
  - Critérios: API-CA-53, API-CA-54
  - Decisões: API-D-29, API-D-12, API-D-14
- [x] **I1-T4** · engenheiro · `feat: GET da clínica e das consultas de um período`
  - Arquivos: `src/application/get-clinic.ts`, `src/application/list-appointments.ts`, `src/adapters/inbound/http/routes/clinics.ts`, `app.ts`, `schemas.ts`, `responses.ts`, `errors.ts`
  - Pronto quando: testes do I1-T3 passam; `now` sai do relógio da API com o offset da clínica; a resposta reaproveita o formato de consulta já existente
  - Critérios: API-CA-53, API-CA-54
  - Decisões: API-D-29
- [x] **I1-T5** · testes · `test: CORS com lista de origens`
  - Arquivos: `test/adapters/inbound/http/cors.test.ts`
  - Pronto quando: cobre o `OPTIONS` com `DELETE` e `Content-Type`, o `GET` com a origem padrão, origem de fora sem cabeçalho, duas origens em `CORS_ORIGINS`, pedido sem `Origin` e nunca `*` nem credenciais
  - Critérios: API-CA-63
  - Decisões: API-D-30
- [x] **I1-T6** · engenheiro · `feat: CORS com as origens de CORS_ORIGINS`
  - Arquivos: `src/adapters/inbound/http/app.ts`, `src/main.ts`, `.env.example`
  - Pronto quando: testes do I1-T5 passam; `createApp` recebe a lista por parâmetro e só o `main.ts` lê a variável; sem valor vale `http://localhost:3000`
  - Critérios: API-CA-63
  - Decisões: API-D-30
- [ ] **I1-T7** · qa-pr · revisão da fase I1
  - Arquivos: diff da fase
  - Pronto quando: CI verde, rotas conferidas com curl no seed e nenhum achado bloqueante

## Fase I2 · Status e transições (obrigatório)

- [x] **I2-T1** · testes · `test: cinco status no banco e na conferência de horário livre`
  - Arquivos: `test/adapters/outbound/postgres/migrations.test.ts`, `test/domain/availability.test.ts`, `test/adapters/outbound/repository-contract.ts`
  - Pronto quando: os cinco status entram e um sexto é recusado; sobreposição entre não canceladas dá `23P01`; linhas antigas mantêm o status; `confirmed`, `completed` e `no_show` ocupam o horário no `GET`, no `POST` e nos dois repositórios
  - Critérios: API-CA-52
  - Decisões: API-D-24
- [x] **I2-T2** · engenheiro · `feat: status confirmada, realizada e não compareceu`
  - Arquivos: `src/domain/availability.ts`, `src/adapters/outbound/postgres/schema.ts`, `src/adapters/outbound/postgres/migrations/` (migração nova), `src/adapters/inbound/http/responses.ts`
  - Pronto quando: testes do I2-T1 passam; o domínio trata como ocupada toda consulta que não é `cancelled` (hoje só conta `scheduled`); a exclusion constraint não muda
  - Critérios: API-CA-52
  - Decisões: API-D-24
- [x] **I2-T3** · testes · `test: tabela de transições e mudança condicional de status`
  - Arquivos: `test/domain/transitions.test.ts`, `test/application/change-status.test.ts`, `test/adapters/outbound/repository-contract.ts`
  - Pronto quando: os 5 status, antes e depois de `now`, contra os 3 destinos, com o texto exato de cada recusa, a ordem da D-07 e a fronteira `início = now`; o repositório só muda se o status ainda é o esperado; o caso de uso relê e devolve a recusa certa quando a condição falha
  - Critérios: API-CA-55
  - Decisões: API-D-25
- [x] **I2-T4** · engenheiro · `feat: regra de transição de status no domínio`
  - Arquivos: `src/domain/transitions.ts`, `src/application/change-status.ts`, `src/application/ports/repositories.ts`, `src/adapters/outbound/memory/`, `src/adapters/outbound/postgres/repositories/`
  - Pronto quando: testes do I2-T3 passam; a função é pura e recebe `now`; os textos ficam num lugar só
  - Critérios: API-CA-55, API-CA-65 (função pura)
  - Decisões: API-D-25
- [x] **I2-T5** · testes · `test: rota de mudança de status`
  - Arquivos: `test/adapters/inbound/http/status.test.ts`
  - Pronto quando: cobre 200 no formato da API-D-14, 409 sem mudar o banco, corpo ausente, `{}`, `scheduled` e `cancelled` com `field` = `status`, id inexistente e `abc`; a rodada `test:api:tz` cobre `TZ=Asia/Tokyo`
  - Critérios: API-CA-55, API-CA-56
  - Decisões: API-D-25, API-D-15
- [x] **I2-T6** · engenheiro · `feat: POST de status da consulta`
  - Arquivos: `src/adapters/inbound/http/routes/appointments.ts`, `app.ts`, `schemas.ts`, `errors.ts`
  - Pronto quando: testes do I2-T5 passam; `TRANSITION_NOT_ALLOWED` é 409
  - Critérios: API-CA-55, API-CA-56
  - Decisões: API-D-25
- [ ] **I2-T7** · qa-pr · revisão da fase I2
  - Arquivos: diff da fase
  - Pronto quando: textos iguais aos de `apps/web/lib/appointment-rules.ts` com ponto final, migração roda num banco com dados e nenhum achado bloqueante

## Fase I3 · Remarcar (obrigatório)

- [x] **I3-T1** · testes · `test: caso de uso e contrato da remarcação`
  - Arquivos: `test/application/reschedule-appointment.test.ts`, `test/adapters/outbound/repository-contract.ts`
  - Pronto quando: cobre a ordem da API-D-27 (existe, status, `SAME_START`, regras), cada recusa igual à do `POST`, a própria consulta ignorada no conflito, duração e serviço mantidos, volta para `scheduled`, `override` apagado, `no_show` passada para o futuro, e o repositório não remarca consulta que virou `cancelled` ou `completed`
  - Critérios: API-CA-60, API-CA-61
  - Decisões: API-D-27
- [x] **I3-T2** · engenheiro · `feat: remarcação com as regras da marcação`
  - Arquivos: `src/application/reschedule-appointment.ts`, `src/application/ports/repositories.ts`, `src/adapters/outbound/memory/`, `src/adapters/outbound/postgres/repositories/`, `src/domain/transitions.ts`
  - Pronto quando: testes do I3-T1 passam; a conferência de horário livre é a mesma do `POST`; o `UPDATE` é condicionado ao status, `23P01` vira `SLOT_TAKEN` e `40P01` repete até 3 vezes
  - Critérios: API-CA-60, API-CA-61
  - Decisões: API-D-27, API-D-04
- [x] **I3-T3** · testes · `test: rota de remarcar e remarcações simultâneas`
  - Arquivos: `test/adapters/inbound/http/reschedule.test.ts`, `test/adapters/inbound/http/concurrency.test.ts`
  - Pronto quando: cobre corpo da resposta, horários que voltam e somem no `GET`, `start` inválido, mesmo instante em outro offset e sobreposição só com o horário antigo; com Postgres e duas conexões, dois `reschedule` e um `reschedule` contra um `POST`, 20 vezes cada par, sempre com um vencedor
  - Critérios: API-CA-60, API-CA-61, API-CA-62
  - Decisões: API-D-27, API-D-04
- [x] **I3-T4** · engenheiro · `feat: POST de remarcação`
  - Arquivos: `src/adapters/inbound/http/routes/appointments.ts`, `app.ts`, `schemas.ts`, `errors.ts`
  - Pronto quando: testes do I3-T3 passam de forma estável; `SAME_START` é 422
  - Critérios: API-CA-60, API-CA-61, API-CA-62
  - Decisões: API-D-27
- [ ] **I3-T5** · qa-pr · revisão da fase I3
  - Arquivos: diff da fase
  - Pronto quando: concorrência estável em execuções repetidas, nenhuma regressão do `POST` e nenhum achado bloqueante

## Fase I4 · Cancelar com os status novos (obrigatório)

- [x] **I4-T1** · testes · `test: cancelar confirmada e falta, recusar realizada`
  - Arquivos: `test/adapters/outbound/repository-contract.ts`, `test/application/cancel-appointment.test.ts`, `test/adapters/inbound/http/cancel.test.ts`, `test/adapters/outbound/postgres/migrations.test.ts`
  - Pronto quando: `scheduled`, `confirmed` e `no_show` cancelam no passado e no futuro; `completed` dá 409 sem mudar; o segundo cancelamento não troca o status anterior guardado; a coluna existe e não sai em nenhuma resposta
  - Critérios: API-CA-57
  - Decisões: API-D-26, API-D-17
- [x] **I4-T2** · engenheiro · `feat: cancelamento guarda o status anterior`
  - Arquivos: `schema.ts`, `migrations/` (coluna `status_before_cancel`), `src/application/cancel-appointment.ts`, portas, adaptadores em memória e Postgres, `routes/appointments.ts`
  - Pronto quando: testes do I4-T1 passam; o cancelamento é uma instrução só, condicionada aos três status; o `DELETE` repetido continua idempotente
  - Critérios: API-CA-57
  - Decisões: API-D-26
- [ ] **I4-T3** · qa-pr · revisão da fase I4
  - Arquivos: diff da fase
  - Pronto quando: API-CA-34 a API-CA-37 e API-CA-51 sem regressão e nenhum achado bloqueante

## Fase I5 · Desfazer (bônus, cortável)

- [x] **I5-T1** · testes · `test: desfazer o cancelamento`
  - Arquivos: `test/application/undo-cancellation.test.ts`, `test/adapters/inbound/http/undo-cancellation.test.ts`, `test/adapters/outbound/repository-contract.ts`
  - Pronto quando: volta ao status anterior e limpa os três campos; o horário some da disponibilidade; `UNDO_NOT_ALLOWED` na segunda vez, no Marcos Exemplo do seed e em consulta não cancelada; horário passado volta; `SLOT_TAKEN` não muda nada; 404 para id inexistente
  - Critérios: API-CA-58, API-CA-59
  - Decisões: API-D-28
- [x] **I5-T2** · engenheiro · `feat: POST para desfazer o cancelamento`
  - Arquivos: `src/application/undo-cancellation.ts`, portas, adaptadores em memória e Postgres, `routes/appointments.ts`, `app.ts`, `errors.ts`
  - Pronto quando: testes do I5-T1 passam; o conflito é da constraint; o `40P01` repete como na remarcação
  - Critérios: API-CA-58, API-CA-59
  - Decisões: API-D-28, API-D-04
- [ ] **I5-T3** · qa-pr · revisão da fase I5
  - Arquivos: diff da fase
  - Pronto quando: nenhum achado bloqueante

## Fase I6 · Seed de demonstração (bônus, cortável)

- [x] **I6-T1** · testes · `test: seed de demonstração em volta de hoje`
  - Arquivos: `test/adapters/outbound/postgres/demo-seed.test.ts`
  - Pronto quando: com o relógio de API-CA-64, duas rodadas dão as mesmas linhas, inclusive os ids; três semanas, expediente, bloqueios, sem sobreposição, status do passado e do futuro, canceladas com motivo e sem status anterior, e `db:seed` depois apaga tudo
  - Critérios: API-CA-64
  - Decisões: API-D-31, API-D-19
- [x] **I6-T2** · engenheiro · `feat: seed de demonstração em volta de hoje`
  - Arquivos: `src/adapters/outbound/postgres/demo-seed.ts`, `scripts/seed-demo.ts`, `package.json`, `package.json` da raiz
  - Pronto quando: testes do I6-T1 passam; a geração é pura (data e semente por parâmetro); o script lê `API_NOW` como o servidor, avisa que apaga as consultas da Ana e do Bruno, e `npm run db:seed:demo` funciona na raiz; `db:seed` não muda
  - Critérios: API-CA-64
  - Decisões: API-D-31
- [ ] **I6-T3** · qa-pr · revisão da fase I6
  - Arquivos: diff da fase
  - Pronto quando: só nomes fictícios, script roda em banco recém-migrado e nenhum achado bloqueante

## Fase I7 · OpenAPI e README

- [x] **I7-T1** · testes · `test: OpenAPI com as rotas da integração` (bônus)
  - Arquivos: `test/adapters/inbound/http/openapi.test.ts`
  - Pronto quando: confere as cinco rotas, corpos, respostas, o enum dos cinco status e `CLINIC_NOT_FOUND`, `TRANSITION_NOT_ALLOWED`, `UNDO_NOT_ALLOWED` e `SAME_START`; se uma rota foi cortada, ela sai da lista
  - Critérios: API-CA-65
  - Decisões: API-D-32, API-D-23
- [x] **I7-T2** · engenheiro · `feat: documentação OpenAPI das rotas da integração` (bônus)
  - Arquivos: `src/adapters/inbound/http/openapi.ts`, `schemas.ts`, `responses.ts`
  - Pronto quando: testes do I7-T1 passam, o documento sai dos mesmos schemas Zod e `test/architecture.test.ts` continua verde
  - Critérios: API-CA-65
  - Decisões: API-D-32
- [x] **I7-T3** · engenheiro · `docs: README da API com a integração` (obrigatório)
  - Arquivos: `README.md`
  - Pronto quando: há curl das rotas novas copiados de uma execução real, `CORS_ORIGINS`, `db:seed:demo` e o que ele apaga; "Ligar o front a esta API" sai de "O que ficou de fora"; o deploy continua fora; o que foi cortado está declarado
  - Critérios: API-CA-64, API-CA-65
  - Decisões: API-D-32
- [ ] **I7-T4** · qa-pr · revisão final da história
  - Arquivos: diff da história
  - Pronto quando: `npm run test:api`, `npm run test:api:tz`, typecheck e `format:check` verdes; cada critério de API-CA-52 a API-CA-65 tem evidência ou está marcado como cortado; API-CA-01 a API-CA-51 sem regressão

## Pontos em aberto

Nenhum impede a fase I1.

1. **Aval (antes de I1):** API-D-24 a API-D-32 estão pendentes. O plano segue o texto delas.
2. **Disputa na remarcação (antes de I3-T2):** a API-D-27 não diz o que fazer se a consulta for cancelada ou realizada entre a conferência e a gravação. Proposta: `UPDATE` condicionado ao status; se não mudar nada, reler e devolver a recusa certa, como na API-D-25, item 6.
3. **Corte do desfazer:** a coluna `status_before_cancel` (I4) fica mesmo sem a I5.
