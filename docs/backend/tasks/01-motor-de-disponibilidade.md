# Tarefas da história 01 do backend. Motor de disponibilidade de agenda

- História: `docs/backend/historias/01-motor-de-disponibilidade.md` (API-CA-01 a API-CA-51)
- Decisões: `docs/backend/decisoes.md` (API-D-01 a API-D-23), todas aprovadas (as API-D-06 a API-D-23 em 2026-12-24).
- Os caminhos sem prefixo são relativos a `apps/api/`. Os que começam com `.github/`, `docs/`, `docker-compose.yml`, `package.json` da raiz ou `package-lock.json` são da raiz.
- Cada fase vira um milestone e cada tarefa vira uma issue, com um commit.

## Como trabalhar

- A tarefa de `testes` vem antes da implementação. O commit de teste fica vermelho até o commit seguinte, então o PR (um por fase) só entra com a CI verde. A tarefa de teste pode criar as assinaturas vazias de que o `typecheck` precisa, sem regra dentro.
- Teste de domínio e de caso de uso roda sem banco. Teste que precisa de Postgres é pulado quando não há `DATABASE_URL` na máquina local e **falha** quando não há `DATABASE_URL` na CI, para nunca passar em branco.
- O `bun test` usa UTC por padrão. Por isso a rodada com `TZ=Asia/Tokyo` precisa ser explícita.

## Prioridade e cortes

- Obrigatório: B1 a B4 e o README do backend (B6-T5).
- Bônus: B5, na ordem concorrência, durações, OpenAPI (API-D-05). Se faltar tempo, cortar do fim: OpenAPI (B5-T5 e T6), depois durações (B5-T3 e T4).
- Hard core: B6-T1 a T4. É o primeiro a ser cortado: encaixe antes, fuso e horário de verão depois. O README e a revisão final ficam.

## Fase B1 · Fundação (obrigatório)

- [x] **B1-T1** · engenheiro · `chore: organizar a API em ports e adapters`
  - Arquivos: `src/domain/`, `src/application/ports/`, `src/adapters/inbound/http/app.ts` (vem de `src/app.ts`), `src/adapters/outbound/`, `src/main.ts` (substitui `src/index.ts`), `test/adapters/inbound/http/health.test.ts` (vem de `test/app.test.ts`), `package.json`, `README.md`
  - Pronto quando: a estrutura existe; `dev` e `start` apontam para `src/main.ts`; `GET /health` continua passando; `typecheck` e `test:api` verdes
  - Critérios: base para API-CA-42
  - Decisões: API-D-01, API-D-02
- [x] **B1-T2** · testes · `test: relógio injetado e direção das dependências`
  - Arquivos: `test/architecture.test.ts`, `test/adapters/outbound/clock.test.ts`
  - Pronto quando: a guarda falha se `src/domain/` importar de `application`, `adapters`, Hono ou Drizzle, ou se `domain` ou `application` chamarem `new Date()` sem argumento ou `Date.now()`; relógio fixo, relógio real e leitura de `API_NOW` (ausente, válido, inválido, sem offset) têm casos
  - Critérios: API-CA-20, API-CA-42
  - Decisões: API-D-02, API-D-20
- [x] **B1-T3** · engenheiro · `feat: porta de relógio com relógio real e fixo`
  - Arquivos: `src/application/ports/clock.ts`, `src/adapters/outbound/clock/`
  - Pronto quando: testes do B1-T2 passam; `API_NOW` inválido gera erro que explica o motivo
  - Critérios: API-CA-20
  - Decisões: API-D-02, API-D-20
- [x] **B1-T4** · engenheiro · `chore: Postgres com Docker Compose, Drizzle e serviço na CI`
  - Arquivos: `docker-compose.yml`, `drizzle.config.ts`, `.env.example`, `package.json`, `package.json` da raiz, `package-lock.json`, `.github/workflows/ci.yml`
  - Pronto quando: `docker compose up` sobe o Postgres; há scripts de migração, seed e `test:tz`; o job `api` tem o serviço `postgres` com healthcheck, define `DATABASE_URL`, roda as migrações e roda os testes com `TZ=UTC` e `TZ=Asia/Tokyo`
  - Critérios: API-CA-20
  - Decisões: API-D-01, API-D-03
- [x] **B1-T5** · testes · `test: migrações e constraint contra marcação dupla`
  - Arquivos: `test/adapters/outbound/postgres/migrations.test.ts`, `test/support/database.ts`
  - Pronto quando: a partir de um banco vazio, confere tabelas e constraint; sobreposição ativa do mesmo profissional falha com `23P01`; cancelada, outro profissional e horários encostados passam; o instante gravado não muda com o `TimeZone` da sessão; os testes falham por falta da migração
  - Critérios: API-CA-38, API-CA-40
  - Decisões: API-D-03, API-D-04, API-D-06
- [x] **B1-T6** · engenheiro · `feat: schema, migrações e exclusion constraint`
  - Arquivos: `src/adapters/outbound/postgres/schema.ts`, `src/adapters/outbound/postgres/client.ts`, `src/adapters/outbound/postgres/migrations/`
  - Pronto quando: testes do B1-T5 passam; há tabelas de clínica, profissional, expediente, bloqueio e consulta; a consulta tem `start_at` e `end_at` em `timestamptz`, `duration_minutes`, `service_id` nulo, `status` e `cancelled_at`; a migração SQL cria `btree_gist` e a constraint parcial sobre `tstzrange(start_at, end_at, '[)')`; o banco recusa bloqueio com `from > to` ou com só um entre `start` e `end`
  - Critérios: API-CA-38, API-CA-40
  - Decisões: API-D-03, API-D-04, API-D-06, API-D-10
- [x] **B1-T7** · qa-pr · revisão da fase B1
  - Arquivos: diff da fase
  - Pronto quando: CI verde com Postgres, migrações rodam em banco vazio e não há achado bloqueante

## Fase B2 · Domínio (obrigatório)

- [x] **B2-T1** · testes · `test: relógio de parede, calendário e sobreposição`
  - Arquivos: `test/domain/clinic-time.test.ts`, `test/domain/interval.test.ts`
  - Pronto quando: cobre instante para parede e o inverso em `America/Sao_Paulo`, formatação com offset, soma de dias, dia da semana, data real (`2027-02-30` inválida), tamanho do período e intervalos `[início, fim)` encostados e sobrepostos
  - Critérios: API-CA-20; base para API-CA-25 e API-CA-26
  - Decisões: API-D-03, API-D-06, API-D-12
- [x] **B2-T2** · engenheiro · `feat: tempo da clínica e intervalos no domínio`
  - Arquivos: `src/domain/clinic-time.ts`, `src/domain/interval.ts`
  - Pronto quando: testes do B2-T1 passam com `Intl`, sem biblioteca de datas; a conversão de parede para instante já prevê o retorno "não existe" (usado na fase B6)
  - Critérios: API-CA-20
  - Decisões: API-D-03, API-D-06, API-D-12, API-D-18
- [x] **B2-T3** · testes · `test: expediente, grade e bloqueios`
  - Arquivos: `test/domain/working-hours.test.ts`, `test/domain/slot-grid.test.ts`, `test/domain/blocks.test.ts`, `test/support/fixtures.ts`
  - Pronto quando: clínica de teste, Ana e Bruno viram fixtures; almoço, fim do expediente, dia sem atendimento, grade de 30 e 45 minutos e bloqueios (dia inteiro, trecho, vários dias, cruzando o almoço, só do profissional, dados inválidos) falham por falta da regra
  - Critérios: API-CA-01, 02, 03, 04, 06, 07, 08, 09, 10, 11
  - Decisões: API-D-06, API-D-07, API-D-10
- [x] **B2-T4** · engenheiro · `feat: regras de expediente, grade e bloqueios`
  - Arquivos: `src/domain/entities.ts`, `src/domain/working-hours.ts`, `src/domain/slot-grid.ts`, `src/domain/blocks.ts`
  - Pronto quando: testes do B2-T3 passam; a grade é separada do filtro de regras; há uma só função de sobreposição
  - Critérios: API-CA-01 a API-CA-04, API-CA-06 a API-CA-11
  - Decisões: API-D-06, API-D-07, API-D-10
- [x] **B2-T5** · testes · `test: antecedência, horizonte, conflito e ordem dos motivos`
  - Arquivos: `test/domain/availability.test.ts`, `test/domain/rejection.test.ts`
  - Pronto quando: cobre fronteiras exatas com `now` fixo, passado, último dia do horizonte perto da meia-noite, início fora da grade, consulta marcada, fora da grade, cancelada e de outro profissional, o primeiro motivo, o desempate entre bloqueios, o texto exato de cada motivo e a coerência entre slots gerados e conferência de "livre"
  - Critérios: API-CA-05, 12 a 19, 21, 22
  - Decisões: API-D-07, 08, 09, 11, 16
- [x] **B2-T6** · engenheiro · `feat: motor de disponibilidade e motivos de recusa`
  - Arquivos: `src/domain/availability.ts`, `src/domain/rejection.ts`
  - Pronto quando: testes do B2-T5 passam; uma única função confere "livre" para o `GET` e o `POST`; ela recebe `now` e devolve todos os motivos na ordem da API-D-16; o texto em português é montado num lugar só
  - Critérios: API-CA-05, 12 a 19, 21, 22
  - Decisões: API-D-08, 09, 11, 16 e API-D-22 (lista completa de motivos)
- [x] **B2-T7** · qa-pr · revisão da fase B2
  - Arquivos: diff da fase
  - Pronto quando: testes do domínio passam sem `DATABASE_URL`, com `TZ=UTC` e `TZ=Asia/Tokyo`, e não há achado bloqueante

## Fase B3 · Casos de uso e adapters (obrigatório)

- [x] **B3-T1** · testes · `test: contrato dos repositórios`
  - Arquivos: `test/adapters/outbound/repository-contract.ts`, `test/adapters/outbound/memory/repositories.test.ts`, `test/adapters/outbound/postgres/repositories.test.ts`
  - Pronto quando: a mesma suíte roda nos dois adaptadores: buscar clínica e profissional (inclusive id mal formado), listar consultas de um período, gravar, recusar sobreposição com erro de conflito tipado, cancelar só se `scheduled`
  - Critérios: API-CA-40, API-CA-43
  - Decisões: API-D-02, 04, 15, 17
- [x] **B3-T2** · engenheiro · `feat: portas e repositórios em memória`
  - Arquivos: `src/application/ports/`, `src/adapters/outbound/memory/`
  - Pronto quando: a suíte de contrato passa em memória; o adaptador imita a constraint
  - Critérios: API-CA-42, API-CA-43
  - Decisões: API-D-02, 04, 17
- [x] **B3-T3** · engenheiro · `feat: repositórios Postgres com Drizzle`
  - Arquivos: `src/adapters/outbound/postgres/repositories/`
  - Pronto quando: a suíte de contrato passa no Postgres; `23P01` vira o erro de conflito tipado (conferir o `cause`, caso o Drizzle embrulhe o erro)
  - Critérios: API-CA-40, API-CA-43
  - Decisões: API-D-03, 04, 17
- [x] **B3-T4** · testes · `test: casos de uso de consultar, marcar e cancelar`
  - Arquivos: `test/application/get-availability.test.ts`, `test/application/book-appointment.test.ts`, `test/application/cancel-appointment.test.ts`
  - Pronto quando: com memória e relógio fixo, cobre profissional e consulta não encontrados, dias vazios, recusa sem gravar, conflito vindo do repositório virando `SLOT_TAKEN`, cancelada liberando o horário, cancelamento idempotente (o primeiro motivo fica) e de consulta passada
  - Critérios: API-CA-05, 15, 18, 22, 27, 32, 34, 35, 36, 37, 42
  - Decisões: API-D-04, 11, 15, 17
- [x] **B3-T5** · engenheiro · `feat: casos de uso de disponibilidade, marcação e cancelamento`
  - Arquivos: `src/application/get-availability.ts`, `src/application/book-appointment.ts`, `src/application/cancel-appointment.ts`
  - Pronto quando: testes do B3-T4 passam; os resultados são tipados (sem HTTP) e o relógio entra pela porta
  - Critérios: os do B3-T4
  - Decisões: API-D-02, 04, 11, 17
- [x] **B3-T6** · testes · `test: seed fictício e semana de demonstração`
  - Arquivos: `test/adapters/outbound/postgres/seed.test.ts`
  - Pronto quando: roda o seed duas vezes, confere ids e dados da API-D-19 sem duplicar, e confere pelo caso de uso as contagens da semana com relógio em `2027-02-26T09:00:00-03:00`
  - Critérios: API-CA-39, API-CA-41
  - Decisões: API-D-19, API-D-20
- [x] **B3-T7** · engenheiro · `feat: seed da clínica e dos dois profissionais`
  - Arquivos: `src/adapters/outbound/postgres/seed.ts`, `package.json`
  - Pronto quando: testes do B3-T6 passam e o script de seed roda em banco recém-migrado
  - Critérios: API-CA-39, API-CA-41
  - Decisões: API-D-19
- [x] **B3-T8** · qa-pr · revisão da fase B3
  - Arquivos: diff da fase
  - Pronto quando: contrato verde nos dois adaptadores, `domain` e `application` passam sem Postgres, seed só com dados fictícios e sem achado bloqueante

## Fase B4 · HTTP (obrigatório)

- [x] **B4-T1** · testes · `test: rota de disponibilidade e validação`
  - Arquivos: `test/adapters/inbound/http/availability.test.ts`
  - Pronto quando: com `app.request`, cobre formato da resposta, todos os dias em ordem, validação com `details`, limite de 31 dias, 404 para UUID inexistente e `abc`, offset `-03:00` nos dois fusos de processo e a demonstração do seed
  - Critérios: API-CA-23 a 28, API-CA-41
  - Decisões: API-D-12, 13, 15, 20
- [x] **B4-T2** · engenheiro · `feat: GET de disponibilidade e composition root`
  - Arquivos: `src/adapters/inbound/http/app.ts`, `schemas.ts`, `errors.ts`, `routes/availability.ts`, `src/main.ts`
  - Pronto quando: testes do B4-T1 passam; `createApp` recebe as dependências; um tradutor central monta os erros; `main.ts` liga o Postgres, escolhe o relógio por `API_NOW`, registra o instante no log e não sobe com valor inválido
  - Critérios: API-CA-23 a 28, API-CA-41
  - Decisões: API-D-02, 12, 13, 15, 20
- [x] **B4-T3** · testes · `test: rotas de marcar e cancelar`
  - Arquivos: `test/adapters/inbound/http/appointments.test.ts`, `test/adapters/inbound/http/cancel.test.ts`
  - Pronto quando: cobre 201 com `Location` e corpo completo, cada recusa com HTTP, código e texto exatos sem gravar, validação do corpo, offsets equivalentes, cancelamento idempotente, motivo do cancelamento obrigatório (API-CA-51); o fluxo marcar, cancelar e marcar de novo roda com Postgres
  - Critérios: API-CA-29 a 37 e API-CA-51
  - Decisões: API-D-11, 14, 15, 16, 17
- [x] **B4-T4** · engenheiro · `feat: POST e DELETE de consultas`
  - Arquivos: `src/adapters/inbound/http/routes/appointments.ts`, `schemas.ts`, `errors.ts`, `app.ts`
  - Pronto quando: testes do B4-T3 passam; `serviceId` e `override` saem `null` na resposta até as fases B5 e B6
  - Critérios: API-CA-29 a 37 e API-CA-51
  - Decisões: API-D-14, 15, 16, 17
- [x] **B4-T5** · qa-pr · revisão da fase B4
  - Arquivos: diff da fase
  - Pronto quando: as três rotas funcionam contra o Postgres com o seed, API-CA-01 a 43 estão cobertos e não há achado bloqueante

## Fase B5 · Bônus

- [x] **B5-T1** · testes · `test: dois pedidos simultâneos para o mesmo horário` (bônus 1)
  - Arquivos: `test/adapters/inbound/http/concurrency.test.ts`
  - Pronto quando: com Postgres e mais de uma conexão, 20 repetições com horário igual e parcialmente sobreposto dão sempre um 201 e um 409, com uma só consulta ativa; um caso segura os dois pedidos depois da conferência para provar que quem recusa é a constraint
  - Critérios: API-CA-44
  - Decisões: API-D-04
- [x] **B5-T2** · engenheiro · `fix: tratar disputa simultânea e documentar a estratégia` (bônus 1)
  - Arquivos: `src/adapters/outbound/postgres/repositories/`, `README.md`
  - Pronto quando: testes do B5-T1 passam de forma estável; um deadlock entre inserções concorrentes (`40P01`) não vira 500; o README explica conferência no domínio e constraint. Se o teste já passar sem mudança de código, o commit é `docs:`
  - Critérios: API-CA-44
  - Decisões: API-D-04
- [x] **B5-T3** · testes · `test: serviços com durações diferentes` (bônus 2)
  - Arquivos: `test/domain/services.test.ts`, `test/application/services.test.ts`, `test/adapters/inbound/http/services.test.ts`, contrato dos repositórios, teste do seed
  - Pronto quando: Procedimento, Retorno, sem `serviceId` e `serviceId` inexistente (`GET` e `POST`) falham por falta do recurso
  - Critérios: API-CA-45
  - Decisões: API-D-21, API-D-19 (item 5)
- [x] **B5-T4** · engenheiro · `feat: serviços com durações diferentes` (bônus 2)
  - Arquivos: `src/domain/`, `src/application/`, portas, adaptadores em memória, Postgres e HTTP, nova migração, seed
  - Pronto quando: testes do B5-T3 e os anteriores passam; a grade mantém o passo do profissional
  - Critérios: API-CA-45
  - Decisões: API-D-07 (item 5), API-D-19, API-D-21
- [x] **B5-T5** · testes · `test: documento OpenAPI e página de documentação` (bônus 3)
  - Arquivos: `test/adapters/inbound/http/openapi.test.ts`, `package.json`
  - Pronto quando: valida o documento como OpenAPI 3.1, confere as três rotas, parâmetros, corpos, sucessos e todos os códigos de erro, e que `/docs` devolve HTML
  - Critérios: API-CA-46
  - Decisões: API-D-15, 16, 23
- [x] **B5-T6** · engenheiro · `feat: documentação OpenAPI a partir dos schemas Zod` (bônus 3)
  - Arquivos: `src/adapters/inbound/http/`, `package.json`, `package-lock.json`, `README.md`
  - Pronto quando: testes do B5-T5 passam e o documento sai dos mesmos schemas da validação, sem mudar o formato de erro. Sugestão: `@hono/zod-openapi` (avaliar já no B4-T2 para não reescrever as rotas)
  - Critérios: API-CA-46
  - Decisões: API-D-23
- [x] **B5-T7** · qa-pr · revisão da fase B5
  - Arquivos: diff da fase
  - Pronto quando: concorrência estável em execuções repetidas, obrigatórios sem regressão e sem achado bloqueante

## Fase B6 · Hard core e entrega

- [x] **B6-T1** · testes · `test: Manaus e horário de verão` (hard core)
  - Arquivos: `test/domain/timezones.test.ts`, `test/adapters/inbound/http/timezones.test.ts`
  - Pronto quando: Manaus com processo em UTC, relógio que pula e relógio que volta em `America/New_York` estão cobertos; o que já passar fica como teste de regressão
  - Critérios: API-CA-47, 48, 49
  - Decisões: API-D-03, API-D-18
- [x] **B6-T2** · engenheiro · `fix: tratar hora inexistente e repetida no horário de verão` (hard core). Dispensada: os testes da B6-T1 já passavam. O bloqueio na hora repetida (ponto em aberto 3) entrou como `fix: bloqueio na hora repetida pega as duas ocorrências`.
  - Arquivos: `src/domain/clinic-time.ts`, `src/domain/slot-grid.ts`, `src/domain/working-hours.ts`
  - Pronto quando: testes do B6-T1 passam com `TZ=UTC` e `TZ=Asia/Tokyo`
  - Critérios: API-CA-47, 48, 49
  - Decisões: API-D-18
- [x] **B6-T3** · testes · `test: encaixe explícito e registrado` (hard core)
  - Arquivos: `test/application/override.test.ts`, `test/adapters/inbound/http/override.test.ts`, contrato dos repositórios, teste de OpenAPI
  - Pronto quando: cobre encaixe aceito e registrado, sem `override`, `reason` inválido, horário ocupado, passado e Recesso
  - Critérios: API-CA-50
  - Decisões: API-D-22
- [x] **B6-T4** · engenheiro · `feat: encaixe com motivo registrado` (hard core)
  - Arquivos: `src/application/book-appointment.ts`, portas, adaptadores em memória, Postgres e HTTP, nova migração
  - Pronto quando: testes do B6-T3 passam; `IN_THE_PAST` e `SLOT_TAKEN` nunca são ignorados; o documento OpenAPI descreve o `override`, se a B5 entrou
  - Critérios: API-CA-50
  - Decisões: API-D-04, API-D-22
- [x] **B6-T5** · engenheiro · `docs: README do backend` (obrigatório)
  - Arquivos: `README.md`, `README.md` da raiz se existir
  - Pronto quando: de um clone limpo, os passos sobem o banco, migram, carregam o seed, rodam testes e servidor; há exemplos das três rotas com `API_NOW=2027-02-26T09:00:00-03:00`, arquitetura, fuso, marcação dupla e o que ficou de fora
  - Critérios: API-CA-41, API-CA-44
  - Decisões: API-D-02, 03, 04, 19, 20
- [x] **B6-T6** · qa-pr · revisão final da entrega
  - Arquivos: diff da fase, `README.md`, enunciado
  - Pronto quando: cada entregável do enunciado e cada critério implementado tem evidência, o que foi cortado está declarado no README e não há achado bloqueante

## Pontos em aberto

Nenhum impede a fase B1. São para a PM decidir.

1. **Seed repetido depois do uso (API-D-19, antes do B3-T6):** se alguém cancelar Paula Reis e marcar outro paciente às 09:00, recriar a consulta do seed esbarra na constraint. Proposta: o seed apaga todas as consultas dos dois profissionais fictícios antes de recriar. Adotada no B3-T7. **Aprovada (2026-12-25):** o seed apaga também as consultas marcadas à mão para Ana e Bruno, para os exemplos do README sempre baterem.
2. **Erro inesperado (API-D-15, antes do B4-T2):** não há formato para HTTP 500. Proposta: `INTERNAL_ERROR`, no mesmo envelope, sem detalhe interno. **Aprovada (2026-12-24):** 500 com `INTERNAL_ERROR` e "Erro inesperado. Tente de novo."; o erro completo vai só para o log.
3. **Bloqueio por trecho no horário de verão (API-D-18, antes do B6-T1):** a decisão trata expediente e grade, não bloqueios. Com "primeira ocorrência", um bloqueio na hora repetida pode deixar a segunda livre para o `POST`. Proposta: o bloqueio começa na primeira ocorrência e termina na última. **Aprovada (2026-12-25):** um bloqueio na hora repetida pega as duas ocorrências.
4. **Rota que não existe (API-D-15, achado da revisão B4-T5):** o Hono respondia 404 em texto puro, fora do envelope. Adotada na B4. **Aprovada (2026-12-25):** 404 `NOT_FOUND`, "Rota não encontrada.", no mesmo envelope.
