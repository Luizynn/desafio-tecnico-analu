# História 08. Ligar o front à API real

- **Data:** 2026-12-25
- **Origem:** pedido da dona do projeto: "ligar o front ao backend". O front (`apps/web`) usa hoje a API fake em memória de `lib/api.ts`. O backend (`apps/api`) é o motor de disponibilidade, com Postgres.
- **Prioridade:** extra, depois de tudo o que já está entregue (histórias 01 a 06). A API fake continua sendo o padrão e a versão publicada na Vercel não muda. Se algo desta história mexer no menu ⋯ ou quebrar um critério anterior, sai de escopo.
- **Depende de:** a história 02 do backend (`docs/backend/historias/02-integracao-com-o-front.md`). Sem ela, o backend não tem como listar a semana, mudar status, remarcar nem desfazer.
- **Decisões usadas:** D-01, D-02, D-07, D-08, D-11, D-14, D-22, D-23 a D-29, D-34, D-35, D-42 a D-47, D-54, D-60, e as novas D-80 a D-90 (aprovadas em 2026-12-25). No backend, API-D-14 a API-D-17, API-D-19, API-D-20 e as novas API-D-24 a API-D-32 (**pendentes de aval**).
- **Numeração:** os critérios vão do CA-401 ao CA-425. A história 07, escrita em paralelo, usa a faixa a partir do CA-300, e o intervalo até o CA-400 fica livre para ela.

## História

**Como** recepcionista da clínica,
**quero** que a agenda que eu uso no balcão leia e grave as consultas num servidor de verdade,
**para** que o que eu confirmo, remarco, cancelo ou crio continue lá depois de recarregar a página, e para que a regra de horário livre seja a mesma do motor de disponibilidade.

**Como** quem avalia o desafio,
**quero** rodar o front e o backend juntos na minha máquina com poucos comandos, e continuar abrindo a versão publicada sem instalar nada,
**para** ver a integração funcionando sem perder a demonstração que já existe.

## A distância entre as duas pontas

Cada item diz como está no front, como está no backend e o que esta história faz.

- **Profissionais.** Front: `listProfessionals()`, 3 fixos (`prof-1` a `prof-3`). Backend: nenhuma rota de leitura, 2 no seed, com UUID. Aqui: rota nova `GET /clinics/:id` (API-D-29), e o front mostra os 2 da API.
- **Consultas da semana.** Front: `listAppointments(weekStart)`. Backend: nenhuma rota, só o `listByProfessional` interno. Aqui: rota nova `GET /clinics/:id/appointments?from&to` (API-D-29).
- **Status.** Front: 5 (Aguardando, Confirmada, Realizada, Cancelada, Não compareceu). Backend: 2 (`scheduled` e `cancelled`). Aqui: o backend ganha `confirmed`, `completed` e `no_show`, e `scheduled` passa a ser o Aguardando (API-D-24, D-82).
- **Confirmar, Realizada e Não compareceu.** Front: `applyAppointmentAction` com `confirm`, `mark_completed` e `mark_no_show`. Backend: nada. Aqui: rota nova `POST /appointments/:id/status`, com a tabela da D-07 no domínio do backend (API-D-25).
- **Remarcar.** Front: `applyAppointmentAction` com `reschedule` e o novo início. Backend: nada. Aqui: rota nova `POST /appointments/:id/reschedule`, com as mesmas regras do `POST` (API-D-27).
- **Cancelar.** Front: sem motivo, recusa Cancelada e Realizada. Backend: `DELETE` com motivo obrigatório e idempotente. Aqui: motivo fixo no adaptador (D-86), e o backend passa a recusar Realizada (API-D-26).
- **Desfazer cancelamento.** Front: `undoCancellation(id)`, e quem guarda o status anterior é a API. Backend: nada. Aqui: coluna do status anterior e rota `POST /appointments/:id/undo-cancellation` (API-D-28).
- **Nova consulta.** Front: 30 minutos, id `nova-001`, sem telefone. Backend: `POST /appointments` com UUID, e sem `serviceId` usa a duração do profissional (o Bruno tem 45). Aqui: o adaptador manda o serviço de 30 minutos (D-85).
- **Telefone.** Front: `patientPhone`, que a tela não mostra. Backend: não guarda (LGPD). Aqui: vem `""`, como na D-42, item 5 (D-82).
- **Duração.** Front: qualquer número de minutos. Backend: gravada na consulta (15, 30, 45 ou 60). Aqui: o front usa a que vem.
- **Fuso.** Front: `America/Sao_Paulo` fixo. Backend: um por clínica, e o seed usa `America/Sao_Paulo`. Aqui: o adaptador recusa clínica em outro fuso (D-82).
- **Regras de horário.** Front: 08:00 às 18:00, de segunda a sábado, de 30 em 30 minutos, feriados nacionais e conflito. Backend: expediente por profissional (almoço da Ana, Bruno de terça a sábado das 09:00 às 15:00), antecedência de 120 minutos, horizonte de 90 dias e bloqueios. Aqui: o front continua conferindo antes, a API decide, e a recusa dela segue a volta atrás com "Revisar" (D-84).
- **"Agora".** Front: relógio do navegador (`lib/clock.ts`). Backend: relógio do servidor, ou fixo com `API_NOW`. Aqui: os dois usam o relógio real, a API decide com o dela, e um aviso aparece se estiverem diferentes (D-81, D-83).
- **Dados de exemplo.** Front: `generateSeed` em volta de hoje, com todos os status. Backend: seed fixo em março de 2027, com 2 consultas. Aqui: seed de demonstração novo, em volta de hoje (API-D-31).
- **Navegador.** Front: mesma origem. Backend: sem CORS. Aqui: CORS com lista de origens (API-D-30).
- **Deploy.** Front: Vercel, sem backend. Backend: só local. Aqui: a Vercel continua com a fake, e o backend não é publicado (D-89).

## O que muda e o que não muda

- Muda: um adaptador HTTP novo implementa a `AgendaApi` inteira, inclusive `undoCancellation` e `createAppointment`. A página usa esse adaptador quando `NEXT_PUBLIC_API_URL` tem um endereço válido (D-80). No modo API aparece um aviso no topo da agenda (D-81). O backend ganha as rotas, os status e o CORS da história 02 do backend.
- Não muda: a interface `AgendaApi`, a API fake, `lib/appointment-rules.ts`, as validações do modal, o menu ⋯, os textos, o foco, os atalhos, o arraste e todos os critérios das histórias 01 a 06. A tela não sabe qual API está usando. Sem a variável, tudo fica exatamente como hoje.

## Fora do escopo

- Publicar o backend e o banco em algum lugar (D-89). A versão da Vercel continua com a fake.
- Login, perfis e quem fez cada ação.
- Campo de motivo no diálogo de cancelar (D-86). O adaptador manda um texto fixo.
- Usar o `GET /professionals/:id/availability` nos modais de remarcar e de nova consulta, para oferecer só horários livres. A lista continua a da D-24 (D-84).
- Encaixe pelo front (`override`). Serviços além da Consulta de 30 minutos. Escolher a duração.
- Telefone do paciente e qualquer dado além do nome (API-D-14, item 3).
- Cadastro de profissional, serviço e bloqueio pela tela.
- Atualização em tempo real entre abas ou entre recepcionistas (sem WebSocket e sem busca periódica nova).
- Mais de uma clínica na mesma tela.

## Nomes no código

- Adaptador: um arquivo novo em `lib/` (nome sugerido `lib/http-api.ts`), com uma função que recebe a URL base, o id da clínica e um `fetch` injetável e devolve uma `AgendaApi` com todos os métodos. Nome a cargo do planejamento.
- Escolha da API: a página troca `createDefaultApi` por uma função que lê a configuração e devolve a fake ou a HTTP, com a simulação de falhas por fora (D-80, D-88). Nome a cargo do planejamento.
- Configuração: `NEXT_PUBLIC_API_URL` e `NEXT_PUBLIC_CLINIC_ID`, lidas num lugar só. Um `apps/web/.env.example` mostra as duas comentadas.
- Textos novos (aviso de modo, aviso de relógio, URL inválida) ficam ao lado dos textos de `lib/api.ts` ou de `lib/agenda-view.ts`, a cargo do planejamento.

## Valores fixos usados nos critérios

- Clínica do seed: `11111111-1111-4111-8111-111111111111` (Clínica Exemplo, `America/Sao_Paulo`).
- Dra. Ana Exemplo: `22222222-2222-4222-8222-222222222222`. Dr. Bruno Fictício: `33333333-3333-4333-8333-333333333333`.
- Serviço Consulta (30 min): `77777777-7777-4777-8777-000000000001`.
- Paula Reis: `66666666-6666-4666-8666-000000000001`, em `2027-03-01T09:00:00-03:00`, 30 min, Ana, `scheduled`. Marcos Exemplo: `66666666-6666-4666-8666-000000000002`, `2027-03-01T10:00:00-03:00`, `cancelled`.
- "A URL" = `http://localhost:3001`. "O relógio" = `2027-02-26T09:00:00-03:00`, o mesmo no navegador (relógio injetado) e no `now` que a API devolve, salvo quando o critério diz outra coisa.
- "Fetch falso" = um `fetch` injetado no adaptador que confere método, URL, cabeçalhos e corpo de cada pedido e devolve uma resposta montada no formato da história 02 do backend. Os testes de unidade e de integração (Vitest e Testing Library) usam só ele, sem rede e sem servidor.
- O CA-421 roda no navegador (Playwright) com a API e o Postgres no ar, e só quando `E2E_API_URL` está definida. O CA-424 é conferido na revisão. O CA-425 é o conjunto de comandos de sempre.

## Critérios de aceite

### Qual API a página usa

**CA-401. Sem URL, a fake de sempre (D-80)**
Dado o front sem `NEXT_PUBLIC_API_URL`, ou com ela vazia ou só com espaços,
Quando abro a agenda,
Então ela mostra os dados de `generateSeed` (o filtro de profissional tem Dra. Ana Exemplo, Dr. Bruno Fictício e Dra. Carla Modelo),
E nenhum pedido de rede é feito para fora da própria página,
E nenhum aviso de modo API aparece.

**CA-402. Com URL, o adaptador HTTP (D-80, D-81)**
Dado `NEXT_PUBLIC_API_URL` = a URL e o fetch falso com a clínica do seed,
Quando abro a agenda,
Então o primeiro pedido é `GET http://localhost:3001/clinics/11111111-1111-4111-8111-111111111111`,
E o filtro de profissional tem só Dra. Ana Exemplo e Dr. Bruno Fictício, nessa ordem,
E aparece no topo da agenda o texto "Dados da API em http://localhost:3001. As mudanças ficam salvas no banco.", fora de qualquer região viva.
E com a URL terminando em `/` (`http://localhost:3001/`), os pedidos são os mesmos, sem barra dupla.

**CA-403. URL inválida não cai em silêncio (D-80)**
Dado `NEXT_PUBLIC_API_URL` = `localhost:3001` (sem protocolo) ou `ftp://exemplo.test`,
Quando abro a agenda,
Então ela usa a API fake, como no CA-401,
E aparece no topo "Endereço da API inválido (localhost:3001). A agenda usa os dados de exemplo.".

**CA-404. Outra clínica (D-80)**
Dado a URL e `NEXT_PUBLIC_CLINIC_ID` = `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
Quando abro a agenda,
Então os pedidos de leitura usam `/clinics/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`.
E sem `NEXT_PUBLIC_CLINIC_ID`, usam o id da clínica do seed.

### Leitura e modelo

**CA-405. A semana vem da API, no modelo do front (D-82)**
Dado o adaptador com o fetch falso,
Quando chamo `listAppointments('2027-03-01')`,
Então o pedido é `GET /clinics/11111111-1111-4111-8111-111111111111/appointments?from=2027-03-01&to=2027-03-07`,
E a Paula Reis volta como `{ id: '66666666-6666-4666-8666-000000000001', patientName: 'Paula Reis', patientPhone: '', professionalId: '22222222-2222-4222-8222-222222222222', start: '2027-03-01T12:00:00.000Z', durationMinutes: 30, status: 'awaiting_confirmation' }`, sem nenhum outro campo,
E o Marcos Exemplo volta com `status: 'cancelled'`.
E com o processo em `TZ=UTC` e `TZ=Asia/Tokyo`, o resultado é o mesmo.

**CA-406. Os cinco status nos dois sentidos (D-82)**
Dado o adaptador,
Quando a API devolve `scheduled`, `confirmed`, `completed`, `cancelled` e `no_show`,
Então o front recebe, na mesma ordem, `awaiting_confirmation`, `confirmed`, `completed`, `cancelled` e `no_show`,
E quando o front confirma, marca como realizada ou marca falta, o corpo enviado traz `confirmed`, `completed` ou `no_show`.

**CA-407. Consulta que o front não entende fica de fora (D-82, D-11)**
Dado uma resposta da semana com uma consulta de `status` `arquivada` e outra com `start` = `abc`,
Quando chamo `listAppointments`,
Então as duas ficam de fora, as outras voltam normalmente e a tela não quebra.

**CA-408. Clínica fora do fuso de São Paulo (D-82)**
Dado a clínica da API com `timeZone` = `America/Manaus`,
Quando abro a agenda,
Então o carregamento falha como qualquer falha de carga (o bloco de erro de sempre, com "Tentar de novo"),
E nenhuma consulta é pedida,
E o aviso de modo diz "A clínica da API está no fuso America/Manaus. A agenda só funciona no fuso de São Paulo.".

**CA-409. A visão do mês não pede nada novo (D-54, D-82)**
Dado a visão do mês de março de 2027 no modo API,
Quando ela carrega,
Então cada semana da grade vira um `GET .../appointments` de 7 dias, e nenhuma outra rota é chamada.

### Mudanças

**CA-410. Confirmar, Realizada e Não compareceu (D-82, D-83)**
Dado a Paula Reis Aguardando e no futuro,
Quando escolho "Confirmar" no menu ⋯,
Então a pílula muda na hora, como na D-27,
E o adaptador manda `POST /appointments/66666666-6666-4666-8666-000000000001/status` com o corpo `{ "status": "confirmed" }` e `Content-Type: application/json`, sem o `now` do clique,
E com a resposta 200 aparece "Consulta de Paula Reis confirmada.".
E "Realizada" e "Não compareceu", numa consulta que já passou, mandam `completed` e `no_show` na mesma rota.

**CA-411. Cancelar manda o motivo fixo (D-86, D-22)**
Dado a Paula Reis Confirmada,
Quando escolho "Cancelar" e depois "Cancelar consulta" no diálogo,
Então o adaptador manda `DELETE /appointments/66666666-6666-4666-8666-000000000001` com o corpo `{ "reason": "Cancelada pela recepção na agenda." }`,
E com a resposta 200 o aviso é "Consulta de Paula Reis cancelada." com o botão "Desfazer" (D-34).
E o diálogo não ganha campo novo.

**CA-412. Desfazer pela API (D-87, D-35)**
Dado o CA-411 concluído,
Quando clico em "Desfazer",
Então o adaptador manda `POST /appointments/66666666-6666-4666-8666-000000000001/undo-cancellation`, sem corpo,
E com a resposta 200 (status `confirmed`) o aviso é "Cancelamento desfeito. A consulta de Paula Reis voltou para Confirmada.".
E quando a API responde 409 `UNDO_NOT_ALLOWED`, aparece "Este cancelamento não pode mais ser desfeito." com `role="alert"`, sem botão,
E quando a API responde 409 `SLOT_TAKEN` (outro paciente já ocupou o horário), aparece "Horário já ocupado." com `role="alert"`, sem botão, e a consulta continua Cancelada.

**CA-413. Remarcar manda o instante exato (D-82, D-60)**
Dado a Paula Reis em `2027-03-01` às 09:00,
Quando remarco para `2027-03-08` às 10:00 pelo modal, ou arrasto para outro dia da faixa (D-61),
Então o adaptador manda `POST /appointments/66666666-6666-4666-8666-000000000001/reschedule` com `{ "start": "2027-03-08T13:00:00.000Z" }`,
E com a resposta 200 (`scheduled`) a consulta fica em `2027-03-08` às 10:00 com "Aguardando confirmação" e aparece o aviso de remarcada de sempre.

**CA-414. Nova consulta com o serviço de 30 minutos (D-85, D-42)**
Dado o modal "Nova consulta" com " Lia Exemplo ", Dr. Bruno Fictício, `2027-03-02` e 10:00,
Quando clico em "Criar consulta",
Então o adaptador manda `POST /appointments` com `{ "professionalId": "33333333-3333-4333-8333-333333333333", "start": "2027-03-02T13:00:00.000Z", "patientName": "Lia Exemplo", "serviceId": "77777777-7777-4777-8777-000000000001" }`,
E a linha provisória mostra "Salvando…" (D-46),
E com a resposta 201 ela troca o id provisório pelo UUID da API, com 30 minutos, e o aviso é "Consulta de Lia Exemplo criada para ter, 2 mar, 10:00.".

**CA-415. Sem serviço de 30 minutos, a criação é recusada sem pedido (D-85)**
Dado a clínica da API sem nenhum serviço de 30 minutos,
Quando crio uma consulta válida pelo modal,
Então nenhum `POST` é feito,
E acontece a recusa da D-46, item 4: a linha provisória sai e aparece "A consulta de Lia Exemplo não foi criada. Revise os dados." com "Revisar",
E "Revisar" abre o modal com "A clínica não tem um serviço de 30 minutos." no topo, com `role="alert"`.

### Recusas e falhas

**CA-416. Cada recusa da API vira `ActionRefusedError` no campo certo (D-84)**
Dado o adaptador, o relógio do navegador em `2027-02-26T09:00:00-03:00` e uma remarcação da Paula Reis para `2027-03-02` às 10:00 (no `IN_THE_PAST`, para `2027-02-25` às 10:00 e para `2027-02-26` às 08:30),
Quando o fetch falso responde com cada código abaixo,
Então a promessa rejeita com `ActionRefusedError`, com o `message` da API sem mudança e este `field`:

- 422 `IN_THE_PAST` com a data antes de hoje: `date`. Com a data de hoje: `time`.
- 422 `TOO_SOON`, `OUTSIDE_WORKING_HOURS` e `SAME_START`, e 409 `SLOT_TAKEN`: `time`.
- 422 `BEYOND_HORIZON`, `CLINIC_BLOCKED` e `PROFESSIONAL_BLOCKED`: `date`.
- 400 `VALIDATION_ERROR` com `field` `patientName`, numa criação: `patient`.
- 404 `PROFESSIONAL_NOT_FOUND`, numa criação: `professional`.
- 409 `TRANSITION_NOT_ALLOWED`: sem `field`.

E na tela, uma remarcação recusada com `OUTSIDE_WORKING_HOURS` volta para o lugar e mostra "A consulta de Paula Reis não foi remarcada. Revise a data e o horário." com "Revisar", que abre o modal com "Fora do horário de atendimento." abaixo de "Horário" (D-60, item 5).

**CA-417. Recusa sem campo: o status mudou do outro lado (D-84, D-27 item 6)**
Dado a Paula Reis Aguardando no futuro, na tela,
Quando escolho "Confirmar" e a API responde 409 `TRANSITION_NOT_ALLOWED` com "A consulta já começou.",
Então a pílula volta para "Aguardando confirmação" e aparece "A consulta já começou." com `role="alert"`, sem botão.

**CA-418. Falha de rede, de servidor e de tempo (D-84)**
Dado o adaptador,
Quando o `fetch` rejeita (rede fora), quando a API responde 500, quando o corpo não é JSON, ou quando a resposta não chega em 10 segundos,
Então as alterações rejeitam com um `Error` comum (não `ActionRefusedError`), e a tela faz a volta atrás com os textos da D-28 e da D-60,
E as leituras rejeitam com um `Error` comum, e a tela mostra o bloco de erro de carga de sempre.
E um 404 `APPOINTMENT_NOT_FOUND` numa alteração rejeita com `Error("Consulta não encontrada.")`, como a fake.

### Relógio e simulação

**CA-419. Aviso quando os relógios não batem (D-83)**
Dado o navegador em `2026-12-25T10:00:00-03:00`,
Quando a API devolve `now` = `2027-02-26T09:00:00-03:00` (servidor com `API_NOW`),
Então o aviso de modo ganha a frase "O relógio da API está em sex, 26 fev, 09:00, diferente do seu. Algumas ações podem ser recusadas.".
E quando a diferença é de 5 minutos ou menos, a frase não aparece.
E em nenhum caso a tela troca o próprio relógio pelo da API.

**CA-420. `?falhas=1` no modo API falha antes de enviar (D-88, D-29)**
Dado o modo API, `?falhas=1` e o sorteio forçado a falhar,
Quando confirmo, remarco, cancelo, desfaço ou crio,
Então nenhum pedido de alteração chega ao fetch falso, a promessa rejeita com `Error("Não foi possível salvar a alteração.")` e a tela faz a volta atrás de sempre,
E as leituras nunca falham de propósito,
E o aviso "Simulação de falhas ligada…" aparece como hoje, junto com o aviso de modo.

### De ponta a ponta

**CA-421. Front, API e banco juntos (Playwright, só com `E2E_API_URL`)**
Dado o Postgres migrado com o seed de demonstração (API-D-31), a API no ar sem `API_NOW` e o front com `NEXT_PUBLIC_API_URL` = `E2E_API_URL`,
Quando abro a agenda, confirmo uma consulta Aguardando do futuro e recarrego a página,
Então ela continua Confirmada.
E quando cancelo outra consulta e clico em "Desfazer", e recarrego, ela está no status de antes.
E quando crio uma consulta e recarrego, ela aparece no dia dela.
E o console do navegador não mostra erro de CORS.
E sem `E2E_API_URL`, este teste é pulado com um aviso, e o `npm run test:e2e` de sempre não muda.

### Deploy e revisão

**CA-422. A Vercel continua com a fake (D-89)**
Dado o projeto da Vercel sem `NEXT_PUBLIC_API_URL`,
Quando o deploy roda `npm run build`,
Então o build passa e a versão publicada se comporta como no CA-401.

**CA-423. Rodar os dois juntos (D-89)**
Dado um clone novo com Docker, Node e Bun,
Quando sigo a seção nova do README,
Então com estes comandos tenho a agenda na 3000 falando com a API na 3001: `npm install`, `cp apps/api/.env.example apps/api/.env`, `npm run db:up`, `npm run db:migrate`, `npm run db:seed:demo`, `npm run dev:api` num terminal e `NEXT_PUBLIC_API_URL=http://localhost:3001 npm run dev` no outro.

**CA-424. README (revisão)**
Dado o README depois desta história,
Quando o leio,
Então existe uma seção "Ligar o front à API" com: os comandos do CA-423; a tabela das variáveis `NEXT_PUBLIC_API_URL` e `NEXT_PUBLIC_CLINIC_ID`; o aviso de não usar `API_NOW` no modo integrado (D-83); o motivo fixo do cancelamento (D-86); as diferenças de regra que levam a "Revisar" (D-84); e o que ficou de fora.
E a lista "O que ficou de fora" do `apps/api/README.md` deixa de dizer que o front não fala com a API.
E a tabela de decisões traz as D-80 a D-90.

**CA-425. Tudo verde**
Dado o código desta história,
Quando rodo `npm test`, `npm run test:tz`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`, `npm run build` e `npm run test:api`,
Então tudo passa, e nenhum teste das histórias 01 a 06 mudou de valor esperado.

## Critérios das histórias anteriores que mudam

- Nenhum. Todos rodam com a API fake, que não muda.
- No modo API, valem com duas diferenças aceitas e documentadas: o id de uma consulta nova é UUID em vez de `nova-001` (D-42, item 4), e o "Desfazer" pode ser recusado com "Horário já ocupado." (D-35, consequência, agora conferida pelo banco).

## Pendências

- As decisões **D-80 a D-90 foram aprovadas em 2026-12-25**. Dependem delas: CA-401 a CA-404 (D-80); CA-402 e CA-408 (D-81); CA-405 a CA-409, CA-410 e CA-413 (D-82); CA-410 e CA-419 (D-83); CA-416 a CA-418 (D-84); CA-414 e CA-415 (D-85); CA-411 (D-86); CA-412 (D-87); CA-420 (D-88); CA-422 e CA-423 (D-89); CA-421 e CA-425 (D-90).
- Esta história só pode ser entregue depois da história 02 do backend. A parte de leitura (CA-401 a CA-409) pode começar com o fetch falso antes do backend ficar pronto.
- Motivo do cancelamento (D-86): o texto fixo atende a regra do backend, mas não registra o motivo de verdade. A alternativa é um campo no diálogo da D-22, que muda os CA-117 a CA-121. Precisa de aval.
- Publicar o backend (D-89): fora desta história. Se a dona quiser a versão publicada falando com a API, é outra história, com hospedagem, banco e proteção contra escrita aberta.
- Horários oferecidos (D-84): a lista da D-24 não conhece o almoço da Ana nem os dias do Bruno. No modo API, escolher um desses horários dá volta atrás com "Revisar". Usar a disponibilidade da API nos modais resolve, mas é outra história e precisa conversar com a grade da história 07.
