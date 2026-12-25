# Tarefas da história 08. Ligar o front à API real

- História: [`docs/historias/08-api-real.md`](../historias/08-api-real.md) (CA-401 a CA-425)
- Decisões: D-80 a D-90 em [`docs/decisoes.md`](../decisoes.md), **pendentes de aval**
- Depende de: [`docs/backend/tasks/02-integracao-com-o-front.md`](../backend/tasks/02-integracao-com-o-front.md)
- Já decidido pela coordenação: o backend não é publicado (a Vercel fica com a fake), o cancelamento usa um motivo fixo e os modais não usam a disponibilidade da API.
- Branch: `feat/extras-grade-e-api`
- Caminhos relativos a `apps/web/`, exceto `docs/`, `.github/`, `apps/api/` e `README.md`, que ficam na raiz

## Prioridade e corte

A história entra depois das 01 a 06. Sem `NEXT_PUBLIC_API_URL`, tudo fica como hoje. Se algo mexer no menu ⋯ ou quebrar um critério anterior, sai de escopo.

- **Obrigatório:** R-T1 a R-T9, R-T14 e R-T15.
- **Bônus:** R-T10 e R-T11 (aviso de relógio e `?falhas=1`), R-T12 e R-T13 (ponta a ponta e CI). Não há item hard core.
- **Se faltar tempo, cortar nesta ordem:** (1) job de CI (R-T13); (2) ponta a ponta (R-T12, CA-421); (3) aviso de relógio (CA-419). O `?falhas=1` (CA-420) é o último a sair: se sair, o README diz que a simulação não vale no modo API.
- **Ordem com o backend:** R-T1 a R-T5 (leitura) podem começar já, com `fetch` falso. R-T6 a R-T11 também usam `fetch` falso, mas só se dão por prontas depois de conferidas com o formato entregue em I2 a I5. R-T12 precisa de I1 a I6.
- R-T1, R-T3, R-T6, R-T8, R-T10 e R-T12 entram com testes falhando de propósito. Só se faz merge com a sequência completa.
- Antes de escrever código, ler o guia de variáveis de ambiente em `node_modules/next/dist/docs/` (ver `AGENTS.md`).

## Tarefas

- [x] R-T1 · testes · test: leitura do adaptador HTTP com fetch falso (obrigatório)
      CA: 405, 406 (leitura), 407, 408, 409 · D: 82, 90
      Arquivos: `__tests__/http-api-read.test.ts` (novo), `__tests__/helpers/fake-fetch.ts` (novo)
      Pronto quando: o fetch falso confere método, URL, cabeçalhos e corpo e responde no formato da história 02 do backend; cobertos o objeto exato da Paula Reis, os cinco status, os profissionais na ordem da API, status desconhecido e `start` inválido de fora, fuso `America/Manaus` sem pedir consulta, uma só leitura da clínica para várias semanas, nova tentativa depois de falha na clínica, barra final na URL e `TZ=UTC` e `TZ=Asia/Tokyo`; falham pelo motivo certo

- [x] R-T2 · engenheiro · feat: adaptador HTTP com as leituras da agenda (obrigatório)
      CA: 405 a 409 · D: 82, 90
      Arquivos: lib/http-api.ts (novo)
      Pronto quando: os testes de R-T1 passam; a função recebe URL base, id da clínica e `fetch`; as conversões são funções puras; os dados da clínica ficam disponíveis para a rota por um método próprio do adaptador; a interface `AgendaApi` não muda

- [ ] R-T3 · designer · docs: especificar o aviso de modo API (obrigatório)
      CA: 402, 403, 408, 419 · D: 81, 29
      Arquivos: docs/design/aviso-de-modo.md (novo)
      Pronto quando: definidos, só com tokens existentes, o lugar no topo, os quatro textos e como se combinam, a ordem antes do aviso de falhas, a quebra de um endereço longo a 320 px sem rolagem horizontal, sem região viva, sem link e sem parada de Tab
      Situação: em aberto. `docs/design/aviso-de-modo.md` não existe. O aviso foi feito pela D-81, item 1: mesmo lugar e mesmo estilo do aviso da simulação de falhas, com `wrap-anywhere` para o endereço longo.

- [x] R-T4 · testes · test: escolha entre a API fake e a API real (obrigatório)
      CA: 401 a 404, 408, 409 · D: 80, 81
      Arquivos: `__tests__/api-config.test.ts` (novo), `__tests__/agenda-api-mode.test.tsx` (novo)
      Pronto quando: cobertos variável ausente, vazia e só com espaços, `http` e `https`, `localhost:3001` e `ftp://` com o aviso de endereço inválido, clínica padrão e informada, primeiro pedido, filtro com os dois profissionais, aviso fora de região viva, nenhum pedido no modo fake, bloco de erro com fuso errado e visão do mês pedindo só as semanas

- [x] R-T5 · engenheiro · feat: ligar a página à API real por variável de ambiente (obrigatório)
      CA: 401 a 404, 408, 409 · D: 80, 81
      Arquivos: lib/api-config.ts (novo), app/agenda-route.tsx, components/agenda/ApiModeNotice.tsx (novo), .env.example (novo)
      Pronto quando: os testes de R-T4 passam; as variáveis são lidas num lugar só, com acesso literal a `process.env.NEXT_PUBLIC_...`; o aviso segue `docs/design/aviso-de-modo.md`; `lib/api.ts` e `AgendaScreen.tsx` não mudam de comportamento

- [x] R-T6 · testes · test: alterações pelo adaptador HTTP (obrigatório)
      CA: 406 (envio), 410 a 415 · D: 82, 85, 86, 87
      Arquivos: `__tests__/http-api-changes.test.ts` (novo), `__tests__/agenda-api-mode.test.tsx`
      Pronto quando: método, URL, corpo e `Content-Type` exatos de confirmar, realizada, falta, cancelar com o motivo fixo, desfazer sem corpo, remarcar em ISO UTC e criar com o serviço de 30 minutos; `now` nunca enviado; sem serviço de 30 minutos, recusa sem nenhum `POST`; na tela, avisos, "Desfazer", "Salvando…", troca do id provisório e "Revisar"

- [x] R-T7 · engenheiro · feat: mudar, remarcar, cancelar, desfazer e criar pela API (obrigatório)
      CA: 406, 410 a 415 · D: 82, 83, 85, 86, 87
      Arquivos: lib/http-api.ts
      Pronto quando: os testes de R-T6 passam; a criação confere a forma com `validateNewAppointment` sem as outras consultas; o motivo fixo é uma constante do adaptador. Se o desfazer do backend foi cortado, o adaptador não define `undoCancellation`, o CA-412 fica como cortado e o README diz isso

- [x] R-T8 · testes · test: recusas e falhas da API real (obrigatório)
      CA: 416, 417, 418 · D: 84
      Arquivos: `__tests__/http-api-errors.test.ts` (novo), `__tests__/agenda-api-mode.test.tsx`
      Pronto quando: cada código com o `field` certo (`date`, `time`, `patient`, `professional` ou nenhum) e a mensagem da API sem mudança, `IN_THE_PAST` antes de hoje e hoje, rede fora, 500, corpo que não é JSON ou fora do formato, 10 segundos com relógio falso, outro 400, 404 na alteração e no desfazer; na tela, volta atrás com "Revisar" e sem botão

- [x] R-T9 · engenheiro · feat: traduzir recusas e falhas da API (obrigatório)
      CA: 416 a 418 · D: 84
      Arquivos: lib/http-api.ts
      Pronto quando: os testes de R-T8 passam; os textos de `lib/api.ts` são reaproveitados; a tradução de código para campo é uma função pura

- [x] R-T10 · testes · test: relógio diferente e simulação de falhas no modo API (bônus)
      CA: 419, 420 · D: 81, 83, 88
      Arquivos: `__tests__/api-config.test.ts`, `__tests__/agenda-api-mode.test.tsx`
      Pronto quando: diferença de mais de 5 minutos mostra a frase e 5 minutos ou menos não; o relógio da tela não muda; com `?falhas=1` e sorteio forçado nenhuma alteração chega ao fetch, a volta atrás acontece, as leituras passam, o invólucro mantém os métodos opcionais e os dois avisos aparecem na ordem

- [x] R-T11 · engenheiro · feat: aviso de relógio e simulação de falhas no modo API (bônus)
      CA: 419, 420 · D: 83, 88
      Arquivos: lib/api-config.ts, lib/failure-simulation.ts (novo), app/agenda-route.tsx, components/agenda/ApiModeNotice.tsx
      Pronto quando: os testes de R-T10 passam; a comparação é uma função pura que recebe os dois instantes; o invólucro falha antes de enviar; a API fake não muda

- [ ] R-T12 · testes · test: ponta a ponta com front, API e banco (bônus, cortável)
      CA: 421 · D: 89, 90
      Arquivos: e2e/api-real.spec.ts (novo), playwright.config.ts
      Pronto quando: sem `E2E_API_URL` o teste é pulado com aviso e o `npm run test:e2e` não muda; com ela, o front sobe com `NEXT_PUBLIC_API_URL` e confirma, cancela e desfaz, cria e recarrega, sem erro de CORS no console; consultas e datas são escolhidas na hora, sem nomes nem dias fixos (a data de hoje pode ser feriado)
      Cortada: por prioridade, é o segundo item da ordem de corte. A integração fica coberta pelos testes com `fetch` falso (R-T1, R-T4, R-T6, R-T8 e R-T10) e pelos testes de rota do backend. O CA-421 fica como cortado.

- [ ] R-T13 · engenheiro · chore: job de CI com front, API e Postgres (bônus, cortável)
      CA: 421 · D: 90
      Arquivos: .github/workflows/ci.yml
      Pronto quando: o job sobe o Postgres, migra, roda `db:seed:demo`, sobe a API sem `API_NOW` e roda o teste de R-T12; os jobs atuais não mudam
      Cortada: por prioridade, é o primeiro item da ordem de corte, e sem a R-T12 não há teste para o job rodar.

- [x] R-T14 · engenheiro · docs: README com o front ligado à API (obrigatório)
      CA: 422, 423, 424 · D: 80 a 90
      Arquivos: README.md, apps/api/README.md (se I7-T3 não tiver resolvido)
      Pronto quando: a seção "Ligar o front à API" tem tudo do CA-424; os comandos do CA-423 foram executados num clone novo; a lista de fora da API não diz mais que o front não fala com ela; a tabela traz D-80 a D-90 com a situação real do aval; a Vercel continua sem a variável
      Situação: README feito. Os comandos do CA-423 foram conferidos com os `package.json`, o `apps/api/README.md` e os `.env.example`, mas não executados num clone novo: fica para a revisão (R-T15). O `apps/api/README.md` não mudou, porque a lista "O que ficou de fora" dele já não diz que o front não fala com a API.

- [ ] R-T15 · qa-pr · revisão da história 08 (obrigatório, sem commit)
      CA: 401 a 425 · D: 80 a 90
      Arquivos: nenhum
      Pronto quando: `npm test`, `test:tz`, `test:e2e`, `typecheck`, `lint`, `build`, `test:api` e `format:check` verdes; build sem `NEXT_PUBLIC_API_URL` se comporta como o CA-401; nenhum teste das histórias 01 a 06 mudou de valor esperado; nenhuma dependência nova no front; cada CA conferido ou marcado como cortado

## Pontos para aval

- D-80 a D-90 e API-D-24 a API-D-32 estão pendentes. O plano segue o texto delas.
- "Tentar de novo" hoje busca só as consultas. No modo API, se a carga dos profissionais falhar, o filtro fica vazio e "Nova consulta" fica desligado até recarregar. Proposta: o botão buscar também os profissionais, um ajuste pequeno em `AgendaScreen.tsx` dentro de R-T9. A D-80, item 6, diz que a tela não muda, então precisa de aval.
