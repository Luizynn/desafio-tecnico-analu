# Decisões do backend (motor de disponibilidade)

Este arquivo guarda as decisões sobre o que o enunciado do backend (`desafios/disponibilidade-agenda.md`, "Motor de disponibilidade de agenda") não diz. O código fica em `apps/api/`. As decisões do front continuam em `docs/decisoes.md`, com prefixo `D-`. Aqui o prefixo é `API-D-`.

Cada decisão tem data, situação, o que foi decidido, o motivo e o que muda no código e nos testes.

Situação de cada decisão:

- **Aprovada**: decidida pela dona do projeto. As API-D-01 a API-D-05 (arquitetura) foram aprovadas em 2026-12-22 e as API-D-06 a API-D-23 em 2026-12-24, com dois ajustes: a API-D-11 explica que uma consulta fora da grade ocupa o tempo inteiro dela, e a API-D-17 passa a exigir o motivo do cancelamento. As API-D-24 a API-D-32 (integração com o front) foram aprovadas em 2026-12-25.
- **Pendente de aval**: proposta da PM. Vale como referência para o planejamento, mas pode mudar até ser aprovada. Nenhuma está assim hoje.
- **Substituída**: deixou de valer porque uma decisão mais nova tomou o lugar dela.

Termos usados aqui:

- **Clínica**: fuso horário, antecedência mínima (minutos), horizonte (dias) e bloqueios.
- **Profissional**: expediente por dia da semana (um ou mais intervalos), duração padrão da consulta (minutos) e bloqueios próprios.
- **Relógio de parede**: data e hora como aparecem no relógio da clínica, no fuso dela (por exemplo `2027-03-02 09:00` em `America/Sao_Paulo`).
- **Instante**: um ponto absoluto no tempo, sem fuso (guardado em UTC).
- **Slot**: um horário livre devolvido pelo `GET /professionals/:id/availability`.
- **`now`**: o instante atual, que vem sempre do relógio injetado (porta `Clock`), nunca de `new Date()` dentro do domínio.
- **Status da consulta**: `scheduled` (marcada) e `cancelled` (cancelada).

---

## API-D-01. Stack do backend

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** TypeScript com Bun como runtime, Hono no HTTP, Drizzle ORM, PostgreSQL (Docker na máquina local e serviço `postgres` na CI), Zod para validar a entrada e `bun test` nos testes.
- **Motivo:** decisão da dona do projeto. Bun e Hono já estão no esqueleto de `apps/api/`. Postgres permite a exclusion constraint da API-D-04, que é a garantia contra marcação dupla.
- **Impacto no código:** dependências novas em `apps/api/package.json` (Drizzle, driver do Postgres, Zod). Um `docker-compose` (ou equivalente) sobe o Postgres local. A CI ganha um serviço Postgres para os testes de adaptador e de concorrência.
- **Impacto nos testes:** testes de domínio e de caso de uso rodam sem banco. Testes de adaptador Postgres, de rota com banco e de concorrência precisam do Postgres no ar.

## API-D-02. Arquitetura de ports e adapters (hexagonal)

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** o código de `apps/api/src/` fica em camadas:
  - `domain/`: entidades e regras puras. Recebem `now` e os dados como parâmetro. Não importam Hono, Drizzle, Zod de rota nem nada de I/O.
  - `application/`: casos de uso (consultar disponibilidade, marcar, cancelar).
  - `application/ports/`: interfaces que os casos de uso usam: repositórios de clínica, de profissional e de consulta, e o relógio (`Clock`).
  - `adapters/inbound/http/`: rotas Hono. Validam a entrada com Zod, chamam o caso de uso e traduzem o resultado em HTTP.
  - `adapters/outbound/postgres/`: Drizzle (schema, migrações, seed e repositórios).
  - `adapters/outbound/memory/`: repositórios em memória para os testes de caso de uso.
  - `main.ts`: composition root. Monta os adaptadores reais e injeta nos casos de uso.
- **Motivo:** o enunciado avalia a "separação entre regra de negócio (função pura, testável) e HTTP/banco". Com portas, a mesma regra roda com repositório em memória (teste rápido) e com Postgres (teste de integração).
- **Impacto no código:** dependências só apontam para dentro: adaptadores conhecem a aplicação, a aplicação conhece o domínio, o domínio não conhece ninguém.
- **Impacto nos testes:** domínio testado com dados montados à mão e `now` fixo. Casos de uso testados com os repositórios em memória e um relógio fixo. Rotas testadas com `app.request` (sem abrir porta).

## API-D-03. Instantes em UTC e conversão com `Intl`

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:**
  1. O banco guarda início e fim da consulta como `timestamptz` (instante em UTC).
  2. O domínio converte instante para relógio de parede da clínica, e o caminho inverso, com `Intl.DateTimeFormat` e `timeZone` da clínica. Sem biblioteca de datas (mesma linha da D-01 do front).
  3. Para andar de um dia para outro (intervalo do `GET`, horizonte, bloqueios de vários dias), o domínio soma dias no calendário (`YYYY-MM-DD`), nunca 24 horas em milissegundos.
- **Motivo:** decisão da dona do projeto. Instante em UTC não depende do fuso do servidor. Somar dias no calendário não quebra no dia em que o relógio muda (horário de verão).
- **Impacto no código:** um módulo de tempo da clínica no domínio (relógio de parede para instante, instante para relógio de parede, soma de dias, dia da semana). O processo pode rodar com qualquer `TZ`.
- **Impacto nos testes:** os testes de regra rodam também com `TZ=UTC` e `TZ=Asia/Tokyo` e dão o mesmo resultado.

## API-D-04. Marcação dupla: o domínio confere, a constraint garante

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:**
  1. A tabela de consultas tem uma exclusion constraint no Postgres: mesmo profissional e intervalo `[início, fim)` sobreposto não podem coexistir, ignorando as consultas canceladas (constraint parcial, `WHERE status <> 'cancelled'`, com `btree_gist`).
  2. Antes de gravar, o caso de uso carrega as consultas do profissional e o domínio confere a sobreposição, para devolver o motivo "Horário já ocupado." (API-D-16).
  3. Se duas marcações passam juntas pela conferência, a constraint recusa a segunda. O adaptador traduz essa violação (SQLSTATE `23P01`) no mesmo motivo `SLOT_TAKEN`, com HTTP 409.
  4. Ajuste de 2026-12-24 (B5-T2, aprovado em 2026-12-25): duas inserções sobrepostas ao mesmo tempo podem entrar em deadlock (`40P01`) no índice da constraint. O adaptador repete a inserção até 3 vezes; a nova tentativa recebe `23P01` (409) ou grava. Deadlock que persiste sobe como erro (500).
- **Motivo:** decisão da dona do projeto. Conferir no domínio dá a mensagem certa no caso comum. A constraint é a única garantia que vale com pedidos simultâneos, sem lock manual nem transação serializável.
- **Impacto no código:** migração com `btree_gist` e a constraint. O repositório de consultas devolve um erro de conflito tipado quando a constraint dispara. O repositório em memória imita a mesma regra.
- **Impacto nos testes:** teste de migração que insere direto no banco (sobreposição recusada, cancelada aceita, encostada aceita), no API-CA-38. Teste de concorrência do bônus (API-CA-44).

## API-D-05. Prioridade de entrega do backend

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** primeiro tudo o que é obrigatório (regras, três rotas, banco com seed, testes exigidos). Depois os bônus nesta ordem: concorrência, durações diferentes, OpenAPI. Por último o hard core: fuso de verdade (Manaus e horário de verão) e encaixe.
- **Motivo:** decisão da dona do projeto. Concorrência vem primeiro porque a constraint já é obrigatória pela API-D-04 e só falta o teste.
- **Impacto no código:** nenhum bônus atrasa uma rota obrigatória.
- **Impacto nos testes:** cada bônus e cada item de hard core traz os próprios critérios (seções F e G da história 01 do backend).

## API-D-06. Intervalos semiabertos: encostar não conflita

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:** todo intervalo de tempo é semiaberto, `[início, fim)`. Vale para expediente, trecho de bloqueio e consulta.
  1. Uma consulta cabe no expediente quando `início >= início do intervalo` e `fim <= fim do intervalo`. Consulta de 11:30 a 12:00 cabe em `08:00–12:00`.
  2. Dois intervalos se sobrepõem quando `inícioA < fimB` e `inícioB < fimA`. Consulta que termina às 09:00 não conflita com outra que começa às 09:00, nem com um bloqueio que começa às 09:00.
- **Motivo:** é a regra usual de agenda e a mesma do tipo `tstzrange` com `[)` usado na constraint (API-D-04). Assim o domínio e o banco nunca discordam sobre um caso de borda.
- **Impacto no código:** uma única função de sobreposição no domínio, usada para bloqueios e consultas.
- **Impacto nos testes:** API-CA-02, API-CA-08 e API-CA-12.

## API-D-07. Grade de horários: passo igual à duração padrão, ancorada no início do intervalo

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. Os slots de um dia começam no início de cada intervalo de trabalho e andam de `duração padrão do profissional` em `duração padrão` minutos, no relógio de parede.
  2. Um slot só entra se a consulta inteira cabe no intervalo (API-D-06). Exemplo: intervalo `08:00–12:00` e duração 45 dá 08:00, 08:45, 09:30, 10:15 e 11:00. O 11:45 terminaria 12:30 e fica de fora.
  3. Cada intervalo tem a sua própria âncora. Com `08:00–12:00` e `14:00–18:00`, a tarde começa em 14:00, seja qual for o passo.
  4. A grade não muda com a antecedência: com `now` às 07:10 e antecedência de 120 minutos, o primeiro slot é 09:30 (o 09:10 não está na grade).
  5. Com serviços de durações diferentes (bônus, API-D-21), o passo continua sendo a duração padrão do profissional. Só muda o tamanho da consulta que precisa caber.
- **Motivo:** a lista fica curta e previsível, igual à agenda que a recepção já usa (de 30 em 30, por exemplo). Ancorar no intervalo evita slots tortos como 14:15 só porque a manhã não fechou a conta.
- **Consequência que aceitamos:** uma consulta fora da grade (marcada pelo `POST`, API-D-11) pode esconder dois slots e deixar um buraco que o `GET` não oferece.
- **Impacto no código:** geração da grade no domínio, separada do filtro de regras.
- **Impacto nos testes:** API-CA-01, API-CA-04 e API-CA-17.

## API-D-08. Antecedência mínima medida de instante a instante

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. Um horário respeita a antecedência quando `início >= now + antecedência` (em minutos reais). A igualdade passa.
  2. Um início anterior a `now` (`início < now`) é recusado com o motivo próprio de passado (`IN_THE_PAST`, API-D-16), não com o de antecedência.
  3. `now` não é arredondado.
- **Motivo:** a antecedência existe para a clínica se preparar, e isso se mede em tempo real, não em dias de calendário. Separar "já passou" de "em cima da hora" dá uma mensagem mais clara a quem chama.
- **Impacto no código:** a regra recebe `now` e a antecedência da clínica como parâmetros.
- **Impacto nos testes:** API-CA-16 a API-CA-18, com relógio fixo e fronteira exata (igual passa, 1 minuto a menos recusa).

## API-D-09. Horizonte: até o fim do dia N no calendário da clínica

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. O último dia marcável é `hoje no fuso da clínica + N dias de calendário`. Um horário respeita o horizonte quando a data do seu início, no relógio de parede da clínica, é menor ou igual a esse dia.
  2. Exemplo: `now` = `2027-03-01 07:00` em São Paulo e horizonte de 60 dias. O último dia é `2027-04-30`, e todos os horários desse dia valem, inclusive 17:30 (que fica depois de `now + 60 × 24 h`).
- **Motivo:** a recepção pensa em dias ("dá para marcar até 30 de abril"). Com a regra por instante, o último dia mudaria ao longo do dia e mostraria só parte dos horários dele. Somar dias no calendário também não quebra com horário de verão (API-D-03).
- **Impacto no código:** a regra recebe `now`, o horizonte e o fuso. O texto do motivo mostra a data limite (API-D-16).
- **Impacto nos testes:** API-CA-19.

## API-D-10. Bloqueios: datas inclusivas, dia inteiro ou trecho

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. `from` e `to` são datas `YYYY-MM-DD` no calendário da clínica, as duas inclusivas. `from` igual a `to` é um dia só. `from` maior que `to` é dado inválido e é recusado ao gravar (seed ou cadastro futuro).
  2. Sem `start` e `end`, o bloqueio pega o dia inteiro, de 00:00 de `from` até o fim de `to`.
  3. Com `start` e `end` (`HH:MM`, `start < end`, no mesmo dia), o bloqueio pega esse trecho **em cada dia** de `from` a `to`. Informar só um dos dois é dado inválido.
  4. O trecho bloqueia qualquer consulta que se sobreponha a ele (API-D-06), não só as que começam dentro dele. Bloqueio `10:15–11:00` tira os slots 10:00 e 10:30 e deixa 09:30 e 11:00.
  5. Um trecho pode cruzar o intervalo de almoço. Bloqueio `11:00–15:00` com expediente `08:00–12:00` e `14:00–18:00` deixa 08:00 a 10:30 e 15:00 a 17:30.
  6. Bloqueios da clínica valem para todos os profissionais. Bloqueios do profissional valem só para ele.
  7. Todo bloqueio tem `reason` (texto curto, obrigatório). Ele aparece no motivo da recusa.
- **Motivo:** é a leitura mais natural do exemplo do enunciado (Carnaval de 15 a 17, Reunião no dia 10 das 14:00 às 16:00). Repetir o trecho em cada dia cobre casos reais ("reunião das 8 às 10 de segunda a quarta") sem um modelo novo.
- **Impacto no código:** o domínio transforma cada bloqueio em intervalos de instantes por dia e usa a mesma sobreposição das consultas.
- **Impacto nos testes:** API-CA-06 a API-CA-11.

## API-D-11. O `POST` aceita qualquer início em minuto cheio que passe nas regras

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:** o `POST /appointments` não exige que o início esteja na grade da API-D-07. Ele aceita qualquer início com segundos e milissegundos zerados que passe nas quatro regras do enunciado. A grade só define o que o `GET` lista. Uma consulta fora da grade ocupa o tempo inteiro dela (`início + duração` do serviço: Consulta, Retorno ou Procedimento, API-D-21), então os slots que se sobrepõem a ela saem do `GET`. Exemplo com 30 minutos: marcar às 09:10 ocupa 09:10–09:40 e tira os slots 09:00 e 09:30.
- **Motivo:** o enunciado define "livre" por quatro regras, e a grade não é uma delas. Recusar 08:10 seria criar uma regra a mais. A recíproca vale sempre: todo slot do `GET` é aceito pelo `POST` com o mesmo `now` (API-CA-22).
- **Impacto no código:** a validação de "livre" é uma função de domínio única, usada pelo `GET` (em cada slot da grade) e pelo `POST`.
- **Impacto nos testes:** API-CA-05 e API-CA-22.

## API-D-12. Intervalo do `GET` de disponibilidade

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. `from` e `to` são obrigatórios, no formato `YYYY-MM-DD`, e precisam ser datas reais (`2027-02-30` é inválida). São datas do calendário da clínica, as duas inclusivas.
  2. `from` precisa ser menor ou igual a `to`. O intervalo tem no máximo 31 dias, contando os dois extremos (`2027-03-01` a `2027-03-31` passa; até `2027-04-01` não).
  3. Qualquer violação dá 400 `VALIDATION_ERROR`, com o campo em `details` (API-D-15).
  4. Dias no passado, dias depois do horizonte e dias sem expediente **não** são erro: aparecem na resposta com a lista de slots vazia.
  5. `serviceId` é opcional (bônus, API-D-21). Sem ele, vale a duração padrão do profissional.
- **Motivo:** 31 dias cobrem a visão de um mês e limitam o custo de uma chamada. Devolver dias vazios em vez de erro deixa o cliente montar o calendário sem tratar exceção.
- **Impacto no código:** validação Zod na rota. A conferência de data real e de tamanho do intervalo fica numa função pura reaproveitável.
- **Impacto nos testes:** API-CA-24 a API-CA-26.

## API-D-13. Formato da resposta do `GET` de disponibilidade

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:** HTTP 200 com este corpo:

  ```json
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
          }
        ]
      }
    ]
  }
  ```

  1. `days` tem **todos** os dias de `from` a `to`, em ordem crescente, mesmo os vazios.
  2. `slots` vem em ordem crescente de início.
  3. `start` e `end` são ISO 8601 com o offset da clínica naquele instante (não `Z`). `time` é o `HH:MM` do relógio de parede, para exibir.
  4. `weekday` usa os nomes em inglês, minúsculos (`monday` a `sunday`), como os ids de máquina do front.

- **Motivo:** o enunciado pede "agrupados por dia, no fuso da clínica". O offset no `start` deixa cada slot sem ambiguidade, até na hora repetida do horário de verão (API-D-18). `time` poupa o cliente de converter.
- **Impacto no código:** a rota formata a saída do caso de uso. O domínio devolve instantes, e a formatação com offset usa o módulo de tempo da clínica.
- **Impacto nos testes:** API-CA-23 e API-CA-28.

## API-D-14. Corpo e resposta do `POST /appointments`

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24). Ajuste de 2026-12-24, aprovado em 2026-12-25: a resposta passa a trazer `cancellationReason` (nulo até o cancelamento), para o `POST` e o `DELETE` terem o mesmo formato, como pede a API-D-17.
- **Decisão:**
  1. Corpo:

     ```json
     {
       "professionalId": "22222222-2222-4222-8222-222222222222",
       "start": "2027-03-02T09:00:00-03:00",
       "patientName": "Paula Reis",
       "serviceId": "opcional (bônus)",
       "override": { "reason": "opcional (hard core)" }
     }
     ```

  2. `start` é ISO 8601 **com** offset ou `Z`. Sem offset é 400, porque o horário fica ambíguo. Segundos e milissegundos precisam ser zero. Offsets diferentes para o mesmo instante dão o mesmo resultado.
  3. `patientName` é obrigatório, de 1 a 120 caracteres depois de tirar os espaços das pontas. Nenhum outro dado do paciente (CPF, telefone, e-mail) é pedido nem guardado (LGPD: só o mínimo).
  4. Campos desconhecidos são ignorados.
  5. Sucesso: HTTP 201, cabeçalho `Location: /appointments/{id}` e o corpo:

     ```json
     {
       "id": "uuid",
       "professionalId": "22222222-2222-4222-8222-222222222222",
       "patientName": "Paula Reis",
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

  6. Datas da resposta sempre com o offset da clínica, como no `GET`.
- **Motivo:** o enunciado não define o corpo. Pedir o offset explícito evita o erro mais comum com fuso (um `09:00` sem fuso que o servidor lê em UTC). Guardar só o nome basta para a recepção reconhecer a consulta.
- **Impacto no código:** schema Zod na rota. O caso de uso recebe um instante já validado.
- **Impacto nos testes:** API-CA-29, API-CA-31 e API-CA-33.

## API-D-15. Códigos HTTP e formato de erro

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. Todo erro tem o mesmo formato: `{ "error": { "code": "CODIGO_DE_MAQUINA", "message": "Texto em português." } }`. Erros de validação trazem também `details`: lista de `{ "field": "from", "message": "..." }`.
  2. Códigos:
     - **400 `VALIDATION_ERROR`** (mensagem "Dados inválidos."): parâmetro ou corpo fora do formato, corpo que não é JSON, data que não existe, intervalo do `GET` inválido.
     - **404 `PROFESSIONAL_NOT_FOUND`** ("Profissional não encontrado."): no `GET` e no `POST` (inclusive quando o id está no corpo).
     - **404 `APPOINTMENT_NOT_FOUND`** ("Consulta não encontrada."): no `DELETE`.
     - **404 `SERVICE_NOT_FOUND`** ("Serviço não encontrado."): bônus, API-D-21.
     - **409 `SLOT_TAKEN`**: o horário se sobrepõe a outra consulta marcada (inclusive quando a constraint dispara, API-D-04).
     - **422** para as outras recusas de regra (`IN_THE_PAST`, `TOO_SOON`, `BEYOND_HORIZON`, `CLINIC_BLOCKED`, `PROFESSIONAL_BLOCKED`, `OUTSIDE_WORKING_HOURS`).
  3. Ids são UUID. Um id mal formado é tratado como inexistente: 404, nunca 400 nem 500.
  4. O texto de `details` em erros de validação não é fixo. Os testes conferem `code` e `field`.
- **Motivo:** 409 é o código padrão de conflito com o estado atual (outra consulta). 422 diz "pedido bem formado, mas a regra não deixa". O código de máquina deixa o cliente decidir o que fazer sem ler o texto. Id mal formado como 404 evita expor detalhe do banco.
- **Impacto no código:** um tradutor central de resultado de caso de uso para HTTP na camada `adapters/inbound/http/`.
- **Impacto nos testes:** API-CA-25, API-CA-27, API-CA-30 a API-CA-32 e API-CA-36.

## API-D-16. Motivos de recusa: código, texto exato e ordem

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. Textos exatos (com ponto final):

     | Ordem | Código                  | HTTP | Mensagem                                                                              |
     | ----- | ----------------------- | ---- | ------------------------------------------------------------------------------------- |
     | 1     | `IN_THE_PAST`           | 422  | `Horário já passou.`                                                                  |
     | 2     | `TOO_SOON`              | 422  | `Antecedência mínima de {N} minutos não respeitada.`                                  |
     | 3     | `BEYOND_HORIZON`        | 422  | `Fora do horizonte de agendamento: só é possível marcar até {dd/mm/aaaa}.`            |
     | 4     | `CLINIC_BLOCKED`        | 422  | Dia inteiro: `Data indisponível: {reason}.` Trecho: `Horário indisponível: {reason}.` |
     | 5     | `PROFESSIONAL_BLOCKED`  | 422  | Mesmos textos do item 4, com o `reason` do bloqueio do profissional.                  |
     | 6     | `OUTSIDE_WORKING_HOURS` | 422  | `Fora do horário de atendimento.`                                                     |
     | 7     | `SLOT_TAKEN`            | 409  | `Horário já ocupado.`                                                                 |

  2. `{N}` é a antecedência da clínica em minutos. `{dd/mm/aaaa}` é o último dia marcável (API-D-09). `{reason}` é o texto do bloqueio, sem mudar nada.
  3. Quando mais de uma regra falha, a resposta traz **só o primeiro motivo** pela ordem da tabela. Se dois bloqueios do mesmo tipo pegam o horário, vale o que começa antes, e em empate o de dia inteiro.
  4. `OUTSIDE_WORKING_HOURS` cobre: dia da semana sem expediente, início fora de qualquer intervalo e consulta que começa dentro de um intervalo mas termina depois dele.
- **Motivo:** os textos seguem os exemplos do enunciado ("fora do horário de atendimento", "data indisponível: Carnaval", "horário já ocupado"). A ordem põe primeiro o que não muda com o tempo nem com outras consultas, e os bloqueios antes do expediente porque trazem o nome do evento, que explica mais ao paciente. "Já ocupado" fica por último porque é o único que depende de outras marcações.
- **Impacto no código:** os motivos são valores do domínio (código e dados para o texto). O texto em português é montado num lugar só.
- **Impacto nos testes:** API-CA-21 e API-CA-30 conferem código, HTTP e texto exato de cada motivo.

## API-D-17. Cancelar: status, idempotência e id inexistente

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. `DELETE /appointments/:id` não apaga a linha. Muda `status` para `cancelled` e grava `cancelledAt` (instante do relógio). A constraint ignora canceladas, então o horário volta a ficar livre.
  2. Resposta 200 com a consulta no mesmo formato do `POST` (API-D-14).
  3. Cancelar de novo uma consulta já cancelada é **idempotente**: 200 com o mesmo corpo, sem mudar `cancelledAt`.
  4. Id que não existe, ou mal formado: 404 `APPOINTMENT_NOT_FOUND`.
  5. Cancelar uma consulta que já passou é permitido. O enunciado não proíbe.
  6. **Motivo obrigatório:** o `DELETE` recebe o corpo JSON `{ "reason": "..." }`, com 3 a 200 caracteres depois de tirar os espaços das pontas. Sem corpo, sem `reason` ou fora do tamanho: 400 `VALIDATION_ERROR` com `field` = `reason`. A consulta guarda `cancellationReason` e a resposta o devolve. Num segundo cancelamento (item 3) o motivo novo é ignorado e o primeiro fica.
- **Motivo:** guardar a cancelada mantém o histórico e é o que a constraint parcial espera. Idempotência deixa o cliente repetir o pedido depois de uma falha de rede sem tratar um erro falso. 200 com corpo, em vez de 204, mostra o estado final.
- **Impacto no código:** caso de uso de cancelar com leitura e atualização condicional (só muda se `status = 'scheduled'`).
- **Impacto nos testes:** API-CA-34 a API-CA-37 e API-CA-51.

## API-D-18. Horário de verão: hora que não existe e hora repetida

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. A grade (API-D-07) é montada em relógio de parede. Cada início de parede vira instante assim:
     - **Hora que não existe** (o relógio pula, por exemplo 02:00 a 02:59 em `America/New_York` em `2027-03-14`): o slot não é oferecido.
     - **Hora repetida** (o relógio volta, por exemplo 01:00 a 01:59 em `America/New_York` em `2027-11-07`): vale só a primeira ocorrência (o offset de antes da mudança).
  2. O início e o fim de um intervalo de trabalho seguem a mesma conversão. Se caem numa hora que não existe, vão para o primeiro instante válido depois do pulo. Se caem numa hora repetida, vale a primeira ocorrência.
  3. A duração da consulta é sempre em minutos reais: fim = início + duração em instantes. Uma consulta de 30 minutos que começa 01:30 (EST) no dia do pulo termina 03:00 (EDT). Ela cabe no intervalo se o instante do fim não passa do instante do fim do intervalo.
  4. O `POST` recebe instante com offset (API-D-14), então não tem ambiguidade: a segunda ocorrência de 01:30 (`-05:00`) é aceita se passar nas regras, mesmo sem aparecer na grade.
  5. O offset de cada `start` e `end` na resposta é o do instante (pode mudar dentro do mesmo dia).
  6. **Bloqueio por trecho na hora repetida (aprovado em 2026-12-25):** pega as duas ocorrências. O início é a primeira ocorrência. O fim é um minuto depois da última ocorrência do minuto anterior a ele. Em `America/New_York`, `2027-11-07`, o bloqueio 01:00–01:30 vai de `05:00Z` a `06:30Z`, e o 00:30–01:00, que não tem minuto repetido, termina na primeira 01:00 (`05:00Z`). O bloqueio de dia inteiro não muda.
- **Motivo:** é a mesma escolha do `Temporal` com `disambiguation: "compatible"` para horas repetidas, sem oferecer um horário que o relógio da clínica nunca mostra. O Brasil não tem horário de verão desde 2019, mas o hard core pede um país que tenha, e o código lê o offset do próprio `Intl`, então continua certo se a regra voltar.
- **Consequência que aceitamos:** no dia em que o relógio volta, a hora repetida aparece uma vez só na grade. A clínica raramente atende nesse horário.
- **Impacto no código:** a conversão de parede para instante devolve "não existe" ou o instante escolhido, e a grade pula o "não existe".
- **Impacto nos testes:** API-CA-48 e API-CA-49, com profissional de teste que atende de madrugada no domingo da mudança.

## API-D-19. Seed fictício

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:** o seed cria os dados abaixo com ids fixos. Rodar o seed de novo apaga e recria esses mesmos registros (idempotente). Todos os nomes são inventados, no mesmo estilo do front (`apps/web/data/seed.ts`), sem pessoa real (LGPD).
  1. **Clínica Exemplo** (`11111111-1111-4111-8111-111111111111`): fuso `America/Sao_Paulo`, antecedência de 120 minutos, horizonte de 90 dias.
     - Bloqueios: Carnaval de `2027-02-08` a `2027-02-10` (dia inteiro). Reunião geral em `2027-03-10`, das 14:00 às 16:00. Sexta-feira Santa em `2027-03-26`. Tiradentes em `2027-04-21`.
  2. **Dra. Ana Exemplo** (`22222222-2222-4222-8222-222222222222`), Clínica geral, consulta de 30 minutos.
     - Segunda a sexta, `08:00–12:00` e `14:00–18:00` (intervalo de almoço das 12:00 às 14:00). Sábado e domingo sem atendimento.
     - Bloqueios próprios: Congresso em `2027-03-03` (dia inteiro). Reunião de equipe em `2027-03-04`, das 14:00 às 16:00.
  3. **Dr. Bruno Fictício** (`33333333-3333-4333-8333-333333333333`), Dermatologia, consulta de 45 minutos.
     - Terça a sábado, `09:00–15:00` sem intervalo. Domingo e segunda sem atendimento.
     - Bloqueio próprio: Férias de `2027-03-15` a `2027-03-19`.
  4. **Consultas de exemplo** com a Dra. Ana: Paula Reis em `2027-03-01` às 09:00 (marcada) e Marcos Exemplo em `2027-03-01` às 10:00 (cancelada).
  5. **Serviços** (só quando o bônus API-D-21 entrar): Consulta (30 min), Retorno (15 min) e Procedimento (60 min).
- **Motivo:** dois expedientes bem diferentes (com e sem almoço, durações 30 e 45, dias diferentes) mostram a grade, o almoço e os dias sem atendimento. A semana do exemplo do enunciado (`2027-03-01` a `2027-03-07`) mostra numa chamada só: consulta marcada, cancelada liberando o horário, bloqueio de dia inteiro e bloqueio de meio período. O horizonte de 90 dias (e não 60) faz essa semana aparecer com o relógio real de hoje (2026-12-22 + 90 dias = 2027-03-22). As datas de Carnaval e Sexta-feira Santa são as reais de 2027 (Páscoa em 28/03/2027).
- **Impacto no código:** `adapters/outbound/postgres/` com o script de seed. Os mesmos dados podem alimentar os repositórios em memória em testes que queiram usá-los.
- **Impacto nos testes:** API-CA-39 a API-CA-41.

## API-D-20. Relógio fixo opcional para demonstração

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:** se a variável de ambiente `API_NOW` tiver um instante ISO 8601 com offset, o `main.ts` usa um relógio fixo nesse instante. Sem a variável, usa o relógio real. Com valor inválido, o servidor não sobe e diz por quê. O instante em uso aparece no log de partida.
- **Motivo:** antecedência e horizonte dependem do relógio. Sem isso, quem avalia o desafio daqui a alguns meses veria a semana do seed toda vazia. Com `API_NOW=2027-02-26T09:00:00-03:00` os exemplos do README dão sempre o mesmo resultado.
- **Impacto no código:** só o composition root escolhe o relógio. O domínio e os casos de uso não sabem da variável.
- **Impacto nos testes:** API-CA-41 usa esse relógio fixo para a demonstração do seed.

## API-D-21. Serviços com durações diferentes (bônus)

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. A clínica tem uma lista de serviços, cada um com `id`, `name` e `durationMinutes` (seed: Consulta 30, Retorno 15, Procedimento 60). Qualquer profissional atende qualquer serviço.
  2. `serviceId` é opcional no `GET` (query) e no `POST` (corpo). Sem ele, vale a duração padrão do profissional. Com ele, vale a duração do serviço.
  3. A grade continua com o passo da duração padrão do profissional (API-D-07, item 5).
  4. `serviceId` que não existe: 404 `SERVICE_NOT_FOUND`.
  5. A consulta guarda `serviceId` e `durationMinutes`, e o fim é calculado na hora de marcar.
- **Motivo:** é o menor modelo que atende o bônus sem mudar as regras obrigatórias. Guardar o fim na consulta deixa a constraint independente de mudanças futuras no serviço.
- **Impacto no código:** tabela de serviços, coluna opcional na consulta e um parâmetro a mais nos casos de uso.
- **Impacto nos testes:** API-CA-45.

## API-D-22. Encaixe: marcar fora das regras, de forma explícita e registrada (hard core)

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:**
  1. O `POST` aceita `override: { "reason": "..." }`. `reason` é obrigatório no encaixe, com 3 a 200 caracteres depois de tirar os espaços das pontas.
  2. Com `override`, a consulta é marcada mesmo que falhe em `TOO_SOON`, `BEYOND_HORIZON`, `CLINIC_BLOCKED`, `PROFESSIONAL_BLOCKED` ou `OUTSIDE_WORKING_HOURS`.
  3. O encaixe **nunca** passa por cima de `IN_THE_PAST` nem de `SLOT_TAKEN`. A constraint contra marcação dupla vale para todos.
  4. A consulta guarda e devolve `override: { "reason": "...", "overriddenRules": ["OUTSIDE_WORKING_HOURS"], "at": "..." }`. `overriddenRules` lista os códigos que teriam recusado o pedido, na ordem da API-D-16 (lista vazia se nenhuma regra falhou).
  5. Não existe login no escopo, então o registro não guarda quem fez o encaixe.
- **Motivo:** o encaixe real é "atender fora do horário", não "dois pacientes no mesmo horário". Manter a constraint preserva a garantia central do desafio. Guardar as regras ignoradas deixa claro, depois, o que foi excepcional.
- **Impacto no código:** o domínio devolve a lista completa de motivos (não só o primeiro) para o caso de uso decidir. Colunas de encaixe na tabela de consultas.
- **Impacto nos testes:** API-CA-50.

## API-D-23. Documentação da API em OpenAPI (bônus)

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-24)
- **Decisão:** `GET /openapi.json` devolve um documento OpenAPI 3.1 com as três rotas, os parâmetros, os corpos, as respostas de sucesso e todos os códigos de erro da API-D-15 e da API-D-16. `GET /docs` mostra esse documento numa página navegável. O documento sai dos mesmos schemas Zod usados na validação, para não ficar desatualizado.
- **Motivo:** OpenAPI é o formato que o enunciado cita primeiro e pode ser testado. Gerar dos schemas evita duas fontes da verdade.
- **Impacto no código:** a forma de gerar fica a cargo do planejamento.
- **Impacto nos testes:** API-CA-46.

---

As decisões abaixo são da história 02 do backend (`docs/backend/historias/02-integracao-com-o-front.md`), que liga o front a esta API. O lado do front está nas D-80 a D-90 de `docs/decisoes.md`.

## API-D-24. Os cinco status da agenda

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. A consulta passa a ter cinco status: `scheduled` (Aguardando confirmação), `confirmed` (Confirmada), `completed` (Realizada), `no_show` (Não compareceu) e `cancelled` (Cancelada).
  2. `scheduled` continua com esse nome e continua sendo o status de toda consulta nova. Ele passa a querer dizer "Aguardando confirmação". O front traduz `scheduled` para `awaiting_confirmation` no adaptador (D-82).
  3. Só `cancelled` libera o horário. A exclusion constraint (`WHERE status <> 'cancelled'`) não muda: Confirmada, Realizada e Não compareceu ocupam a agenda.
  4. Uma migração nova troca o CHECK `appointments_status_check` para aceitar os cinco. As linhas que já existem não mudam.
  5. O termo "Status da consulta" do topo deste arquivo passa a valer com os cinco.
- **Motivo:** o front precisa dos cinco status para o menu ⋯ (D-07). Manter `scheduled` não quebra a API-D-14, os testes da história 01 nem quem já usa a API. Uma Realizada ou uma falta continuam ocupando o horário porque o horário de fato foi usado.
- **Impacto no código:** `appointmentStatuses` no schema, migração do CHECK, tipo do status no domínio e no schema Zod da resposta.
- **Impacto nos testes:** API-CA-52.

## API-D-25. Confirmar, Realizada e Não compareceu: a tabela da D-07 no backend

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. Rota nova `POST /appointments/:id/status` com o corpo `{ "status": "confirmed" | "completed" | "no_show" }`. Outro valor, inclusive `scheduled` e `cancelled`, dá 400 `VALIDATION_ERROR` com `field` = `status`. Cancelar continua no `DELETE`.
  2. A regra é a tabela da D-07 do front, como função pura no domínio, com o `now` do relógio da API (nunca o do front):
     - `confirmed`: só a partir de `scheduled` e com o início depois de `now`.
     - `completed` e `no_show`: só a partir de `scheduled` ou `confirmed` e com o início menor ou igual a `now` (D-04 do front: começar agora já é passado).
  3. Recusa: 409 `TRANSITION_NOT_ALLOWED`, com o mesmo texto do motivo do front (`lib/appointment-rules.ts`) e ponto final. Os textos estão na API-CA-55. Quando mais de um requisito falha, vale o primeiro na ordem da D-07 (status final, status de origem, passado ou futuro).
  4. Pedir o status que a consulta já tem é recusa, não idempotência ("A consulta já está confirmada."), como no front.
  5. Sucesso: 200 com a consulta no formato da API-D-14.
  6. A atualização é condicional no banco: só muda se o status e o início ainda são os que a regra conferiu, comparando instantes. Assim dois pedidos ao mesmo tempo não passam pela mesma regra, e uma remarcação no meio não deixa marcar como Realizada ou Não compareceu uma consulta que, no horário novo, ainda não começou. Se a condição falhar, a rota lê de novo e confere a regra com o que achou: responde com a recusa certa ou, se a mudança ainda vale, grava a partir do status e do início novos. Depois de 3 tentativas seguidas sem gravar, o erro sobe como 500.
- **Motivo:** uma regra só para o menu, nos dois lados. Usar os textos do front deixa a recusa da API pronta para a tela (D-27, item 6, do front), sem tradução. 409 é o código de "o estado atual não deixa" (API-D-15). O relógio é o da API porque o do navegador pode estar errado ou ser forjado.
- **Consequência que aceitamos:** perto do início da consulta, o front e a API podem discordar por alguns segundos. A API decide, e o front faz a volta atrás com o motivo.
- **Impacto no código:** função pura de transição em `src/domain/`, caso de uso novo, rota e schema Zod. Método novo no repositório para mudar o status com condição.
- **Impacto nos testes:** API-CA-55 e API-CA-56.

## API-D-26. Cancelar com os status novos

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25. Ajusta a API-D-17.
- **Decisão:**
  1. O `DELETE` cancela consultas `scheduled`, `confirmed` e `no_show`, no passado e no futuro (D-03 do front, API-D-17, item 5).
  2. Consulta `completed` é recusada com 409 `TRANSITION_NOT_ALLOWED` e "Consultas realizadas não podem ser alteradas.".
  3. Cancelar uma já cancelada continua idempotente (API-D-17, item 3).
  4. Ao cancelar, a consulta guarda o status de antes numa coluna nova (`status_before_cancel`), que nunca sai na resposta. O cancelamento idempotente não troca esse valor. O CHECK `appointments_status_before_cancel_check` (migração `0006`) garante no banco que a coluna é nula ou, só em consulta `cancelled`, um dos status abertos: `scheduled`, `confirmed` ou `no_show`, gerados da mesma lista `OPEN_STATUSES` do domínio.
  5. O motivo continua obrigatório (API-D-17, item 6).
- **Motivo:** Realizada é final na D-07. Guardar o status anterior no banco é o que a D-35 do front pede para o desfazer não virar um jeito de pôr qualquer status.
- **Impacto no código:** migração com a coluna nova, migração `0006` com o CHECK do item 4, caso de uso de cancelar com a regra do item 2, repositórios.
- **Impacto nos testes:** API-CA-57. A API-CA-35 continua valendo.

## API-D-27. Remarcar

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. Rota nova `POST /appointments/:id/reschedule` com o corpo `{ "start": "..." }`, no mesmo formato do `start` do `POST` (API-D-14, item 2).
  2. Ordem das conferências:
     1. A consulta existe (senão 404 `APPOINTMENT_NOT_FOUND`).
     2. O status deixa remarcar: `scheduled`, `confirmed` ou `no_show`, no passado ou no futuro (D-03 e D-06 do front). `cancelled` e `completed` dão 409 `TRANSITION_NOT_ALLOWED` com os textos da API-D-25.
     3. O novo início é diferente do atual. Igual dá 422 `SAME_START` com "Escolha uma data ou um horário diferente do atual." (texto da D-23 do front).
     4. As regras de horário livre da API-D-16, na mesma ordem e com os mesmos textos do `POST`, com a duração gravada na consulta. A própria consulta não conta como conflito.
  3. Sucesso: 200 com o mesmo id, o novo `start` e `end`, a mesma duração, o mesmo serviço, o mesmo paciente e `status` = `scheduled` (D-02 do front).
  4. O encaixe não vale aqui. Se a consulta era encaixe, o `override` dela é apagado, porque o novo horário passou por todas as regras.
  5. A gravação é um `UPDATE` sob a mesma exclusion constraint, condicionado ao status aberto e ao início que as conferências leram (comparando instantes). Se outra remarcação, um cancelamento ou uma mudança para Realizada entrou no meio, nada muda: a rota lê de novo e confere tudo outra vez. Se a outra remarcação levou a consulta para o mesmo horário pedido, a resposta é 422 `SAME_START`; senão, as regras rodam com o início novo e, se passarem, grava. Depois de 3 tentativas seguidas sem gravar, o erro sobe como 500. `23P01` vira 409 `SLOT_TAKEN`, e o `40P01` repete até 3 vezes, como na API-D-04, item 4.
- **Motivo:** remarcar é marcar de novo no mesmo registro: as regras precisam ser as mesmas do `POST`, senão remarcar seria um jeito de furar a antecedência ou o expediente. Atualizar o registro, em vez de cancelar e criar outro, mantém o id que o front já tem na tela. Ignorar a própria consulta deixa mover 15 minutos para frente.
- **Impacto no código:** caso de uso novo, que reaproveita a validação de horário livre do `POST` com uma opção para ignorar um id. Método novo no repositório. Rota e schema Zod.
- **Impacto nos testes:** API-CA-60 a API-CA-62.

## API-D-28. Desfazer um cancelamento

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. Rota nova `POST /appointments/:id/undo-cancellation`, sem corpo.
  2. Só desfaz uma consulta `cancelled` com `status_before_cancel` preenchido (API-D-26, item 4). O CHECK `appointments_status_before_cancel_check` garante que esse valor é sempre um status aberto, então o desfazer nunca devolve uma consulta como Realizada ou Cancelada. Fora disso, 409 `UNDO_NOT_ALLOWED` com "Este cancelamento não pode mais ser desfeito." (texto da D-35 do front). Id inexistente dá 404 `APPOINTMENT_NOT_FOUND`.
  3. Sucesso: 200, com o status de antes, o mesmo início, e `cancelledAt`, `cancellationReason` e `status_before_cancel` limpos.
  4. Não confere relógio nem regra de horário (D-35, item 4, do front). Só a constraint: se outra consulta ocupou o horário, 409 `SLOT_TAKEN`, e nada muda.
  5. O backend não tem prazo para desfazer. Quem decide quando oferecer o botão é a tela (D-34 do front).
- **Motivo:** é o modelo da D-35: a API guarda o status anterior e a tela manda só o id. A constraint protege o caso que a D-35 deixou de fora (alguém ocupou o horário entre cancelar e desfazer). Um prazo no backend pediria mais uma regra de relógio sem ganho no escopo, que não tem login nem efeito externo do cancelamento.
- **Consequência que aceitamos:** sem login, qualquer cliente da API pode desfazer um cancelamento antigo que tenha o status anterior guardado.
- **Impacto no código:** caso de uso, rota e método no repositório.
- **Impacto nos testes:** API-CA-58 e API-CA-59.

## API-D-29. Leituras para a agenda: clínica e consultas de um período

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. `GET /clinics/:clinicId` devolve 200 com `id`, `name`, `timeZone`, `now` (o instante do relógio da API, com o offset da clínica), `minNoticeMinutes`, `horizonDays`, `professionals` (`id`, `name`, `specialty`, `durationMinutes`, por nome) e `services` (`id`, `name`, `durationMinutes`, por nome). Clínica que não existe, ou id mal formado: 404 `CLINIC_NOT_FOUND` com "Clínica não encontrada.".
  2. `GET /clinics/:clinicId/appointments?from=YYYY-MM-DD&to=YYYY-MM-DD` devolve 200 com `{ "appointments": [...] }`: as consultas dos profissionais da clínica cujo início, no calendário da clínica, cai entre `from` e `to`, inclusive. Entram todos os status, também as canceladas. Ordem por início e, no empate, por id. Cada consulta no formato da API-D-14.
  3. `from` e `to` seguem a API-D-12 (datas reais, `from <= to`, até 31 dias). Período vazio é 200 com lista vazia.
  4. As leituras não mudam nada no banco.
- **Motivo:** são as duas leituras que a `AgendaApi` do front precisa. Uma rota da clínica traz numa chamada só o que a tela precisa antes de mostrar a semana: profissionais, serviço de 30 minutos (D-85 do front), fuso e relógio (D-82 e D-83 do front). Listar por clínica, e não por profissional, é o que a agenda mostra: todos os profissionais na mesma semana, com o filtro na tela. O limite de 31 dias reaproveita a regra que já existe e cobre a semana (7 dias) que o front pede.
- **Impacto no código:** casos de uso de leitura, repositório de clínica com profissionais e serviços, método novo de consultas por clínica e período, rotas e schemas Zod.
- **Impacto nos testes:** API-CA-53 e API-CA-54.

## API-D-30. CORS com lista de origens

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. A variável nova `CORS_ORIGINS` tem as origens permitidas, separadas por vírgula. Sem valor, vale `http://localhost:3000`, a porta do `next dev`.
  2. Só essas origens recebem `Access-Control-Allow-Origin` (o valor exato, nunca `*`). Um `*` em `CORS_ORIGINS`, sozinho, com espaços, no meio da lista ou dentro de uma origem, é configuração inválida: o servidor não sobe, explica o motivo citando `CORS_ORIGINS` e sai com código 1. Métodos `GET`, `POST`, `DELETE` e `OPTIONS`. Cabeçalho permitido `Content-Type`. Sem credenciais.
  3. Pedidos sem `Origin` (curl, testes) funcionam como hoje.
- **Motivo:** o front roda numa porta e a API em outra, então o navegador exige CORS. Uma lista explícita, e não `*`, evita que qualquer site escreva na agenda de quem tem a API rodando na máquina. O padrão serve o caso comum sem configurar nada.
- **Impacto no código:** o middleware de CORS do Hono no `app.ts`, com a lista vinda do `main.ts`, que recusa `*` na partida. Linha nova no `.env.example`.
- **Impacto nos testes:** API-CA-63.

## API-D-31. Seed de demonstração em volta de hoje

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. Script novo `npm run db:seed:demo`. Ele roda o seed fixo (API-D-19) e depois cria consultas fictícias da Ana e do Bruno na semana anterior, na atual e na seguinte à data de hoje do relógio da API (com `API_NOW`, a data dele).
  2. As consultas respeitam o expediente, os bloqueios e a duração de cada profissional, nunca se sobrepõem e não colidem com as do seed fixo.
  3. Entre as que já passaram há pelo menos uma em cada um dos cinco status. Entre as do futuro há pelo menos uma `scheduled`, uma `confirmed` e uma `cancelled` (mesma ideia da D-10 do front). As canceladas têm motivo fictício e não têm status anterior guardado.
  4. Para o mesmo instante do relógio, o resultado é sempre o mesmo (gerador com semente fixa, como o `generateSeed` do front). Os nomes são fictícios, no estilo dos dois seeds.
  5. Rodar de novo apaga e recria, porque o seed fixo já apaga todas as consultas da Ana e do Bruno (aprovado na história 01).
  6. O `db:seed` fixo não muda.
  7. **Complemento (revisão da história 08, 2026-12-25):** nenhuma consulta de demonstração cai num feriado nacional da lista do front (`apps/web/lib/holidays.ts`, D-12 e D-59 do front): os de data fixa e a Sexta-feira Santa, calculada pela Páscoa. Carnaval e Corpus Christi são ponto facultativo e continuam com expediente. O backend não importa do front: a lista fica espelhada em `src/adapters/outbound/postgres/national-holidays.ts`, com um comentário apontando a origem, e as duas mudam juntas. O sorteio de cada horário continua acontecendo no feriado, e só a consulta fica de fora, para os outros dias saírem iguais. O motor de disponibilidade não passa a conhecer feriados (D-84, item 3, do front): a lista só vale para o seed.
- **Motivo:** o front abre na semana de hoje. Com só o seed fixo, a agenda integrada abriria vazia, e o menu ⋯ não teria nenhum caso para mostrar, porque o seed fixo tem só uma marcada e uma cancelada em março de 2027. Gerar em volta do relógio da API mantém os dois lados de acordo sobre o que é passado e futuro. Manter o seed fixo intacto preserva a API-CA-41 e os exemplos do README.
- **Consequência que aceitamos:** o seed de demonstração depende da data em que roda. Rodar de novo em outro dia gera outras consultas. A lista de feriados existe em dois lugares (item 7): mudar a do front sem mudar a do backend faria a demonstração ter consulta num dia que o front mostra fechado.
- **Impacto no código:** função de geração pura (data e semente por parâmetro) e um script em `scripts/`. A lista de feriados espelhada (item 7).
- **Impacto nos testes:** API-CA-64. O item 7 tem os testes de feriado em `test/adapters/outbound/postgres/demo-seed.test.ts`.

## API-D-32. Documentação e escopo da integração

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. O OpenAPI (API-D-23) ganha as cinco rotas novas e os códigos `CLINIC_NOT_FOUND` (404), `TRANSITION_NOT_ALLOWED` (409), `UNDO_NOT_ALLOWED` (409) e `SAME_START` (422), gerados dos schemas Zod.
  2. O README da API ganha a seção das rotas novas com exemplos de curl, a variável `CORS_ORIGINS` e o `db:seed:demo`, e tira "Ligar o front a esta API" de "O que ficou de fora". O deploy da API continua fora.
  3. Continuam fora: login, encaixe na remarcação, trocar profissional ou serviço ao remarcar, prazo para desfazer e paginação.
- **Motivo:** a documentação sai dos mesmos schemas para não ficar desatualizada (API-D-23). Dizer o que fica fora evita que a integração pareça maior do que é.
- **Impacto no código:** `openapi.ts`, tradutor de erros e README.
- **Impacto nos testes:** API-CA-65.
