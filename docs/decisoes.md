# Decisões de produto

Este arquivo guarda as decisões sobre o que o enunciado (`desafios/agenda-dropdown.md`) não diz.
Cada decisão tem data, o que foi decidido, o motivo e o que muda no código e nos testes.

Situação de cada decisão:

- **Aprovada**: já estava no plano de entrega.
- **Pendente de aval da Camila**: decidida pela PM nesta fase. Vale como padrão até a Camila aprovar ou mudar.

Termos usados aqui:

- **Status**: Aguardando confirmação, Confirmada, Realizada, Cancelada, Não compareceu. No código (`lib/types.ts`) os ids são, na mesma ordem, `awaiting_confirmation`, `confirmed`, `completed`, `cancelled` e `no_show`. O texto em português aparece só na tela (`STATUS_LABEL`).
- **Ações**: Confirmar, Remarcar, Cancelar, Realizada, Não compareceu. Ids no código: `confirm`, `reschedule`, `cancel`, `mark_completed` e `mark_no_show` (`ACTION_LABEL` traz o texto da tela).
- **Já passou**: a consulta está no passado em relação a `now` (definição na D-01 e na D-04; função `isPast` em `lib/appointment-rules.ts`).
- **Fuso da clínica**: `America/Sao_Paulo` (`CLINIC_TIME_ZONE` em `lib/clinic-time.ts`).

---

## D-01. "Já passou" usa o início da consulta, comparado como instante absoluto

- **Data:** 2026-12-18
- **Situação:** Aprovada (plano de entrega)
- **Decisão:** uma consulta "já passou" quando o **início** dela é anterior ou igual a `now` (o caso de igualdade está na D-04). A comparação é feita entre instantes absolutos (milissegundos desde a época, sem fuso). O fim e a duração da consulta não entram na conta. As datas que aparecem na tela e o cálculo da semana usam sempre o fuso `America/Sao_Paulo`, não o fuso do navegador.
- **Motivo:** comparar instantes absolutos dá o mesmo resultado em qualquer fuso do navegador, então o fuso não pode causar erro nessa regra. Usar o início, e não o fim, é o que faz sentido para a clínica: depois que o horário marcado chega, não adianta mais pedir confirmação ao paciente, e a recepção já precisa poder marcar "Realizada" ou "Não compareceu".
- **Impacto no código:**
  - A regra recebe `now` como parâmetro (`Instant`, isto é, `Date` ou número em ms) e nunca chama `new Date()` por conta própria.
  - O modelo guarda o início em `Appointment.start` como ISO 8601 em UTC (tipo `IsoUtcDateTime`, por exemplo `2026-12-18T17:00:00.000Z`, que é 14:00 em São Paulo).
  - A conversão entre instante e horário de São Paulo usa o `Intl.DateTimeFormat` nativo com `timeZone: "America/Sao_Paulo"`, em `lib/clinic-time.ts` (`toClinicWallClock` e `fromClinicWallClock`), sem nenhuma biblioteca de datas. Motivo: o Intl já conhece todos os fusos e é atualizado junto com o navegador e o Node. O caminho inverso (horário de parede para instante) cabe em poucas linhas, e o código lê o offset do próprio Intl, então continua certo se o horário de verão voltar. Assim evitamos uma dependência a mais para instalar, manter e carregar no bundle por causa de duas conversões.
- **Impacto nos testes:** todo teste da regra passa um `now` fixo. Pelo menos um teste roda com o processo em outro fuso (por exemplo `TZ=UTC` ou `TZ=Asia/Tokyo`) e precisa dar o mesmo resultado.

## D-02. Remarcar volta o status para "Aguardando confirmação"

- **Data:** 2026-12-18
- **Situação:** Aprovada (plano de entrega)
- **Decisão:** remarcar troca o início da consulta para a nova data e hora e coloca o status em "Aguardando confirmação", seja qual for o status anterior (Aguardando, Confirmada ou Não compareceu).
- **Motivo:** o paciente ainda não confirmou a nova data. Se a consulta continuasse "Confirmada", a clínica acharia que o paciente vem num horário que ele nunca aceitou.
- **Impacto no código:** a função de domínio `applyAction(appointment, "reschedule", now, newStart)` devolve uma nova consulta com `start = newStart.toISOString()` e `status = "awaiting_confirmation"`. Ela não altera o objeto recebido.
- **Impacto nos testes:** um caso para cada status de origem permitido (`awaiting_confirmation`, `confirmed`, `no_show`), sempre esperando `awaiting_confirmation` e o novo início.

## D-03. "Não compareceu" ainda pode ser remarcada ou cancelada

- **Data:** 2026-12-18
- **Situação:** Aprovada (plano de entrega)
- **Decisão:** a regra do enunciado vale ao pé da letra. Remarcar e Cancelar só ficam bloqueadas para "Cancelada" e "Realizada", então continuam habilitadas para "Não compareceu", no passado e no futuro.
- **Motivo:** o enunciado não abre exceção. E isso tem uso real: o paciente faltou e a clínica quer remarcar (caso mais comum) ou encerrar o atendimento cancelando.
- **Consequência que aceitamos:** cancelar uma consulta "Não compareceu" troca o status para "Cancelada", e a falta deixa de aparecer na tela. Como não existe histórico de status no escopo, aceitamos essa perda.
- **Impacto no código:** nenhuma exceção na regra. Em `getAvailableActions`, as ações `reschedule` e `cancel` olham só se o status é `cancelled` ou `completed`.
- **Impacto nos testes:** linhas 5 e 10 da tabela de ações (D-07).

## D-04. Consulta que começa exatamente agora conta como "já passou"

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** `isPast(appointment, now)` é verdadeiro quando `start <= now`. Quando `start === now`, a consulta já passou.
- **Motivo:**
  1. Começou é o mesmo que já passou: no minuto marcado o paciente já devia estar na clínica, então pedir confirmação não faz mais sentido.
  2. Não fica nenhum instante sem ação. Se a igualdade contasse como futuro, no instante exato do início o menu ainda mostraria "Confirmar" e esconderia "Realizada" e "Não compareceu", que é justamente o que a recepção precisa nessa hora.
  3. Uma regra só (`<=`) é fácil de testar e de explicar.
- **Impacto no código:** uma única função `isPast(appointment, now)` com `<=`. `getAvailableActions` e `applyAction` usam essa função, e nenhuma outra parte faz a própria comparação.
- **Impacto nos testes:** três casos de fronteira com `now` fixo: início 1 ms antes (passou), início igual (passou) e início 1 ms depois (não passou).

## D-05. A semana da clínica vai de segunda a domingo

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** a semana começa na **segunda-feira** e termina no **domingo**, com os dias contados no fuso `America/Sao_Paulo`. O botão "Hoje" leva para a semana que contém a data de hoje em São Paulo e seleciona esse dia. Uma consulta entra no dia (e na semana) da data do seu início em São Paulo, mesmo que no navegador ou em UTC seja outro dia.
- **Motivo:** a clínica funciona principalmente de segunda a sexta (às vezes sábado). Começar na segunda deixa os dias úteis juntos e o fim de semana no final da faixa. Também é o padrão ISO 8601. Começar no domingo poria um dia quase sempre vazio no começo da faixa.
- **Impacto no código (`lib/week.ts`):**
  - `toDayKey(instant)` devolve o dia em São Paulo no formato `YYYY-MM-DD` (tipo `DayKey`). `todayKey(now)` é o mesmo para o botão "Hoje".
  - `startOfWeek(day)` devolve a segunda-feira da semana do dia, e `weekDays(weekStart)` devolve os 7 dias, de segunda a domingo.
  - `addWeeks(weekStart, amount)` navega para a semana anterior ou a próxima somando ou subtraindo 7 dias de calendário, sem somar milissegundos (assim não quebra em mudança de horário de verão, caso ela volte).
  - `countByDay(appointments, weekStart)` agrupa pela data de início em São Paulo.
- **Impacto nos testes:** testes da semana com virada de ano, com consultas perto da meia-noite em São Paulo e com o processo rodando em outro fuso (critérios na história 01).

## D-06. Remarcar uma consulta "Confirmada" que já passou

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** vale a regra do enunciado. Remarcar fica habilitado e faz o mesmo que em qualquer outro caso (D-02): troca o início para a nova data e volta o status para "Aguardando confirmação". Não tem tratamento especial.
- **Motivo:** o enunciado permite, e existem casos reais: o profissional se atrasou, o paciente chegou atrasado e não foi atendido, ou a consulta não aconteceu e a recepção ainda não marcou nada. Nesses casos, remarcar é uma alternativa a "Realizada" ou "Não compareceu", e quem escolhe é a recepção. Bloquear seria criar uma regra que o enunciado não tem.
- **Impacto no código:** nenhum além da D-02 e da D-08.
- **Impacto nos testes:** linha 7 da tabela (D-07) e um teste de transição: `confirmed` no passado, depois `applyAction(appointment, "reschedule", now, newStart)` para o futuro, resulta em `awaiting_confirmation` com o novo início.

## D-07. Tabela de ações por status e passado/futuro (oráculo dos testes)

- **Data:** 2026-12-18
- **Situação:** derivada direto da regra do enunciado, junto com a D-01 e a D-04. Muda só se essas decisões mudarem.
- **Decisão:** a tabela abaixo é a fonte da verdade dos testes das regras do menu. "Passou" significa `isPast(appointment, now)`, ou seja, `start <= now`.

| #   | Status                 | Passou? | Confirmar | Remarcar | Cancelar | Realizada | Não compareceu |
| --- | ---------------------- | ------- | --------- | -------- | -------- | --------- | -------------- |
| 1   | Aguardando confirmação | Não     | Sim       | Sim      | Sim      | Não       | Não            |
| 2   | Confirmada             | Não     | Não       | Sim      | Sim      | Não       | Não            |
| 3   | Realizada              | Não     | Não       | Não      | Não      | Não       | Não            |
| 4   | Cancelada              | Não     | Não       | Não      | Não      | Não       | Não            |
| 5   | Não compareceu         | Não     | Não       | Sim      | Sim      | Não       | Não            |
| 6   | Aguardando confirmação | Sim     | Não       | Sim      | Sim      | Sim       | Sim            |
| 7   | Confirmada             | Sim     | Não       | Sim      | Sim      | Sim       | Sim            |
| 8   | Realizada              | Sim     | Não       | Não      | Não      | Não       | Não            |
| 9   | Cancelada              | Sim     | Não       | Não      | Não      | Não       | Não            |
| 10  | Não compareceu         | Sim     | Não       | Sim      | Sim      | Não       | Não            |

- **Observações:**
  - As linhas 3 e 5 (Realizada ou Não compareceu no futuro) não aparecem usando o menu, porque essas ações exigem que a consulta já tenha passado. Elas também não estão no mock (D-10), mas podem chegar de uma API. A tabela cobre esses casos para que a regra seja total, sem nenhuma combinação indefinida, e os testes de unidade conferem essas linhas.
  - Nas linhas 3, 4, 8 e 9 todas as ações ficam desabilitadas. O menu continua abrindo e mostra as 5 ações desabilitadas, como pede o enunciado ("uma ação desabilitada aparece no menu, mas não pode ser escolhida").
- **Impacto no código:** a regra é uma função pura, `getAvailableActions(appointment, now)`, que devolve as 5 ações na ordem de `ACTIONS`, cada uma com `enabled` e, quando desabilitada, um `reason` em português para a interface mostrar. A interface só lê esse resultado.
- **Impacto nos testes:** um teste parametrizado (`it.each`) com as 10 linhas, conferindo as 5 ações de cada uma (50 verificações).

## D-08. Ação escolhida, status resultante e revalidação

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:**
  1. Status resultante de cada ação: `confirm` vira `confirmed`. `cancel` vira `cancelled`. `mark_completed` vira `completed`. `mark_no_show` vira `no_show`. `reschedule` segue a D-02.
  2. O domínio confere a regra outra vez antes de aplicar a ação, usando o `now` do momento do clique. Se a ação não estiver habilitada (porque a tela ficou desatualizada ou o horário passou com o menu aberto), a consulta não muda e a função devolve um erro que a interface pode mostrar.
  3. A interface calcula `now` quando o menu abre, e não só quando a página carrega. Assim, uma tela que ficou aberta por horas mostra as ações certas.
- **Motivo:** o status de uma consulta pode mudar só porque o tempo passou (por exemplo, "Confirmar" deixa de valer no horário de início). Conferir de novo no domínio evita uma mudança que a regra proíbe, e deixa a regra isolada da interface, que é um dos pontos avaliados.
- **Impacto no código:** a função `applyAction(appointment, action, now, newStart?)` devolve `{ ok: true, appointment }` ou `{ ok: false, reason }`.
- **Impacto nos testes:** um teste para cada ação no caminho feliz, mais pelo menos um caso de rejeição (por exemplo, `confirm` com `now` igual ao início, que a D-04 trata como já passou).

## D-09. A nova data de uma remarcação precisa estar no futuro

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** `applyAction(appointment, "reschedule", now, newStart)` só aceita `newStart > now`. Se a nova data for no passado ou igual a `now`, ou se `newStart` não for informado, a função devolve `ok: false` e a consulta não muda. Enquanto o modal (bônus) não existir, escolher Remarcar aplica direto uma data sugerida: a mesma hora, 7 dias depois do início atual. Se essa data também já tiver passado, usa a mesma hora 7 dias depois de hoje (em São Paulo). Quando o modal existir, ele mostra essa sugestão como valor inicial e o usuário escolhe a data final.
- **Motivo:** remarcar para o passado criaria uma consulta "Aguardando confirmação" que já passou, o que não faz sentido. E o enunciado obriga Remarcar a mudar o status antes de o modal existir. Por isso precisamos de uma sugestão automática que não atrase a entrega do menu.
- **Impacto no código:** validação dentro de `applyAction`, no caminho de `reschedule`. A sugestão de data fica numa função pura separada, `suggestRescheduleDate(appointment, now)`, que devolve um `Date`.
- **Impacto nos testes:** remarcar para o passado e para `now` dá erro. Remarcar para o futuro dá certo. A sugestão é testada com consulta no futuro e com consulta já passada.

## D-10. O mock só gera consultas futuras Aguardando, Confirmadas ou Canceladas

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** os dados mockados só têm consultas no futuro com status `awaiting_confirmation`, `confirmed` ou `cancelled`. Não existem no mock consultas futuras `completed` (Realizada) ou `no_show` (Não compareceu). No passado, o mock pode ter qualquer um dos 5 status. Esta decisão substitui o critério da issue #4 que pedia "cada status em passado e futuro".
- **Motivo:** uma consulta que ainda não aconteceu não pode ter sido realizada nem ter tido falta. Mostrar isso na agenda confundiria quem avalia a tela e pareceria um erro do produto. As duas combinações continuam cobertas pela regra: os testes de unidade da tabela D-07 (linhas 3 e 5) conferem que, se elas chegarem de uma API, o menu se comporta certo.
- **Impacto no código:** o gerador do mock só sorteia esses 3 status para consultas com início depois do `now` usado na geração.
- **Impacto nos testes:** um teste do mock confere que nenhuma consulta futura tem status `completed` ou `no_show`, e que cada um dos 5 status aparece pelo menos uma vez no passado. As linhas 3 e 5 da D-07 seguem nos testes de unidade de `getAvailableActions`.

## D-11. Data inválida nunca derruba a tela

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** se o `start` de uma consulta ou a nova data de uma remarcação (`newStart`) não for uma data válida, a tela continua funcionando:
  1. Consulta com `start` inválido: `getAvailableActions` devolve as 5 ações desabilitadas, cada uma com um `reason` em português (por exemplo, "Data da consulta inválida"). O menu abre normalmente e mostra as ações desabilitadas.
  2. `applyAction` com consulta de `start` inválido, ou com `newStart` inválido em `reschedule`, devolve `{ ok: false, reason }` e não lança exceção. A consulta não muda.
- **Motivo:** um dado ruim vindo do mock ou de uma API não pode quebrar a agenda inteira da recepção. Desabilitar tudo é o lado seguro: sem saber quando é a consulta, não dá para dizer se ela já passou, então nenhuma ação é garantidamente válida. Devolver `ok: false` em vez de lançar erro mantém o mesmo contrato da D-08, que a interface já sabe mostrar.
- **Impacto no código:** `isPast` e `applyAction` precisam tratar `Date.parse(start)` igual a `NaN` e `newStart` com `getTime()` igual a `NaN` antes de comparar ou de chamar `toISOString()`.
- **Impacto nos testes:** consulta com `start` inválido (por exemplo `"não é data"`) em qualquer status dá as 5 ações desabilitadas com `reason`. `applyAction` com `start` inválido e com `newStart = new Date("inválida")` devolve `ok: false` sem lançar exceção, e o objeto original não muda.

## D-12. Feriados nacionais e domingos

- **Data:** 2026-12-19
- **Situação:** Aprovada pela Camila
- **Decisão:**
  1. A clínica não atende aos domingos nem nos feriados nacionais. Os feriados considerados são os da lei federal: 1º de janeiro, Sexta-feira Santa, 21 de abril, 1º de maio, 7 de setembro, 12 de outubro, 2 de novembro, 15 de novembro, 20 de novembro e 25 de dezembro. Carnaval e Corpus Christi ficam de fora, porque são ponto facultativo, não feriado. Feriados estaduais e municipais também ficam de fora.
  2. A data sugerida para remarcar (D-09) pula domingos e feriados: se cair num deles, avança para o próximo dia de atendimento, mantendo a hora.
  3. A faixa de dias continua mostrando os 7 dias. A tela pode usar `holidayName(day)` para marcar o feriado no dia.
  4. Uma consulta já marcada num feriado continua valendo: a regra do menu não muda por causa do feriado.
- **Motivo:** sugerir remarcação para o Natal ou para um domingo seria um erro óbvio para a recepção. A Sexta-feira Santa muda de data todo ano, então é calculada a partir da Páscoa, sem lista fixa por ano.
- **Impacto no código:** `lib/holidays.ts` com `nationalHolidays(year)`, `holidayName(day)`, `isHoliday(day)` e `isClinicClosed(day)`. `suggestRescheduleDate` usa `isClinicClosed`.
- **Impacto nos testes:** feriados fixos e móveis de anos diferentes, domingo fechado, e a sugestão de remarcação pulando Natal e domingo.

## D-13. Contagem da faixa de dias

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:** o número de cada dia na faixa é a quantidade de consultas daquele dia (em São Paulo, D-05) que passam pelo **filtro de profissional**, **sem contar as canceladas**. O filtro de status e a busca **não** mudam a contagem.
- **Motivo:**
  1. A faixa serve para responder "quão cheio está cada dia" e escolher para onde ir. Uma consulta cancelada não ocupa a agenda, então contar ela faria um dia parecer mais cheio do que está.
  2. O filtro de profissional muda a pergunta de forma natural ("quantas consultas a Dra. Ana tem em cada dia"), por isso entra.
  3. O filtro de status não entra porque deixaria a faixa com números que mudam de sentido: com "Canceladas" escolhido, a faixa mostraria só canceladas e esconderia o tamanho real do dia. Com a regra fixa, o número da faixa quer dizer sempre a mesma coisa.
  4. A busca é só dentro do dia selecionado (enunciado), então não faz sentido ela mudar o número dos outros dias.
  5. Consequência aceita: com um filtro de status ativo, o número do dia pode ser diferente do tamanho da lista. O vazio "Nenhuma consulta com esses filtros" explica a diferença.
- **Impacto no código:** a tela filtra por profissional e tira as canceladas antes de chamar `countByDay(appointments, weekStart)`. `countByDay` continua uma função simples que só agrupa. Consultas com `start` inválido não contam (D-11).
- **Impacto nos testes:** CA-45 a CA-49 (história 02). O CA-35 da história 01 continua valendo.

## D-14. Estado na URL: valores padrão, validação e histórico

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:** a URL é a fonte da verdade da tela. Parâmetros: `semana`, `dia`, `prof`, `status` e `q`.
  1. **Padrões:** `semana` = semana de hoje em São Paulo. `dia` = hoje, se hoje estiver na semana; senão, a segunda da semana. `prof=all`, `status=all`, `q` vazio.
  2. **Validação:** valor inválido cai para o padrão, sem mensagem de erro.
     - `semana`: precisa ser uma data real `YYYY-MM-DD`. Uma data válida que não é segunda é ajustada para a segunda da sua semana (`startOfWeek`).
     - `dia`: precisa ser uma data real dentro da semana; senão vale o padrão do item 1. Se só `dia` vier na URL (sem `semana`), a semana é a do dia.
     - `prof`: `all` ou um id de profissional que existe. `status`: `all` ou um dos 5 ids de `STATUSES`.
     - `q`: qualquer texto; espaços nas pontas são ignorados (D-16).
  3. **Trocar de semana** (Anterior ou Próxima): o dia selecionado vira a segunda da nova semana, ou hoje se a nova semana for a atual. "Hoje" vai para a semana atual e seleciona hoje. Profissional, status e busca continuam os mesmos.
  4. **Trocar de dia** mantém profissional, status e busca. "Limpar filtros" volta profissional, status e busca para o padrão e não muda semana nem dia.
  5. **Escrita na URL:** `semana` e `dia` são gravados assim que o usuário navega; `prof`, `status` e `q` só aparecem quando são diferentes do padrão. Abrir a tela sem parâmetros não reescreve a URL.
  6. **Histórico:** trocar semana, dia, profissional ou status cria uma entrada nova (Voltar desfaz um passo). Digitar na busca substitui a entrada atual, para não criar uma entrada por letra. Corrigir um valor inválido também substitui a entrada atual.
- **Motivo:** é o comportamento mais simples que atende o bônus ("recarregar mantém a tela") sem nenhum caso que quebre a tela. Manter o "mesmo dia da semana" ao trocar de semana seria mais um cálculo e mais casos de teste, sem ganho claro para a recepção. Ajustar uma semana que não é segunda, em vez de descartar, aproveita links escritos à mão.
- **Impacto no código:** uma função pura de leitura (`parseAgendaParams(searchParams, now, professionals)`, nome sugerido) que devolve um estado sempre válido, e uma de escrita (`toAgendaSearch(state, now)`) que omite padrões. Os componentes leem o estado só por essas funções.
- **Impacto nos testes:** testes de unidade da leitura com cada valor inválido, e CA-39 a CA-44 e CA-73 a CA-83 (história 02).

## D-15. Ordem da lista e consultas canceladas

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:** a lista do dia é ordenada pelo horário de início. Em empate, pelo nome do paciente (ordem alfabética em português, sem diferenciar acento e maiúscula), e depois pelo id, para a ordem ser sempre a mesma. Consultas canceladas **aparecem** na lista, com hora e nome riscados e a pílula "Cancelada". Elas só somem quando o filtro de status as exclui (qualquer status diferente de "Todos" e de "Canceladas").
- **Motivo:** a recepção precisa saber que o horário foi cancelado (por exemplo, para encaixar outro paciente ou responder uma ligação). Esconder daria a impressão de horário livre sem explicação. O desempate deixa a tela e os testes previsíveis.
- **Impacto no código:** ordenação numa função pura (por exemplo `sortAppointments`), usando `Date.parse(start)` e `localeCompare(..., 'pt-BR', { sensitivity: 'base' })`. O estilo riscado segue `docs/design/agenda.md`.
- **Impacto nos testes:** CA-51 a CA-53 e CA-56 (história 02).

## D-16. Como a busca compara o nome do paciente

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:** a busca procura o termo **em qualquer parte** do nome do paciente, sem diferenciar maiúsculas e minúsculas e sem diferenciar acentos (inclui "ç" = "c"). Espaços nas pontas do termo são ignorados; um termo vazio ou só com espaços não filtra nada. A busca vale só para o dia selecionado e se soma aos filtros de profissional e status.
- **Motivo:** a recepção digita rápido e muitas vezes sem acento ("jose", "conceicao"). Procurar em qualquer parte do nome acha o paciente pelo sobrenome também, que é como a recepção costuma perguntar.
- **Impacto no código:** uma função pura de normalização (`normalize('NFD')`, remover as marcas diacríticas, `toLocaleLowerCase('pt-BR')`, `trim`) aplicada ao nome e ao termo, e `includes` para comparar.
- **Impacto nos testes:** CA-58 a CA-62 (história 02), mais testes de unidade da normalização.

## D-17. Remarcar na fase 4 aplica a data sugerida direto, sem modal

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:**
  1. Nesta fase, escolher "Remarcar" no menu aplica direto `suggestRescheduleDate(appointment, now)` (D-09 e D-12), com o `now` do clique, e não pede confirmação. O status vira "Aguardando confirmação" (D-02).
  2. A tela mostra uma mensagem com a nova data, no formato "Consulta de {paciente} remarcada para {dia da semana}, {dia} {mês}, {hora}." (por exemplo "Consulta de Paula Reis remarcada para sáb, 26 dez, 15:00."), no horário de São Paulo.
  3. Como a nova data é sempre outro dia, a consulta sai da lista do dia atual (e muitas vezes da semana). A contagem do dia de origem cai na hora, e a do dia de destino sobe quando aquela semana for aberta. A tela não navega sozinha para a nova data.
  4. A issue #23 (fase 5, modal de remarcar) troca o passo 1 por um modal que abre com essa mesma sugestão como valor inicial. A mensagem do passo 2 e o passo 3 continuam valendo.
- **Motivo:** o enunciado exige que Remarcar funcione e mude o status. Aplicar a sugestão é o menor passo que cumpre isso sem atrasar o menu (o modal é bônus). A mensagem com a data é indispensável: sem ela a consulta some da lista e a recepção não sabe para onde foi. Navegar sozinha para a nova semana tiraria a recepção do dia que ela estava tratando.
- **Impacto no código:** a ação de remarcar chama a API com a data sugerida. Depois do sucesso, o cache da semana de origem e o da semana de destino (se for outra) precisam ser atualizados ou invalidados.
- **Impacto nos testes:** CA-111 e CA-112 (história 03).

## D-18. Cancelar não pede confirmação na fase 4

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:** nesta fase, escolher "Cancelar" cancela na hora, sem diálogo de confirmação. A confirmação de cancelamento é a issue #22 (fase 5, segundo bônus da lista) e entra logo depois do menu.
- **Motivo:** a ordem de prioridade põe o menu obrigatório antes de qualquer bônus, e a confirmação é um diálogo com foco e teclado próprios (mais um padrão para testar). O risco é real: cancelar é definitivo, porque uma consulta cancelada não aceita mais nenhuma ação (D-07). Aceitamos esse risco só até a #22, e a mensagem de sucesso deixa claro o que aconteceu.
- **Impacto no código:** nenhum além da chamada da ação. A #22 deve entrar entre a escolha do item e a chamada da API, sem mudar o resto do fluxo.
- **Impacto nos testes:** CA-110 (história 03). Quando a #22 entrar, esse critério é substituído pelos dela.

## D-19. Depois da ação: lista, contagem, foco e aviso

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:**
  1. Depois que a ação dá certo, a lista, os filtros e a contagem da faixa usam o novo status na hora (mesmas regras da D-13 e da D-15). Se a consulta deixa de passar pelo filtro atual (por exemplo, filtro "Aguardando confirmação" e a recepção confirma), ela **sai da lista na hora**. Os filtros não mudam sozinhos.
  2. Foco: o menu fecha e o foco volta para o ⋯ da mesma consulta. Se a consulta saiu da lista, o foco vai para o ⋯ da consulta que ficou no lugar dela (a seguinte); se ela era a última, para o ⋯ da anterior; se a lista ficou vazia, para o título do card do dia.
  3. Aviso: uma mensagem curta numa região `role="status"` (por exemplo "Consulta de Paula Reis confirmada."). Ela não some por tempo; fica até a próxima ação ou até a recepção trocar de dia, de semana ou de filtro.
- **Motivo:** os filtros são o que a recepção pediu para ver, então manter na lista uma consulta que não passa mais por eles mostraria dados errados. Como a linha some, o aviso confirma que a ação aconteceu, e o foco precisa ir para um lugar previsível, senão quem usa teclado ou leitor de tela fica perdido no topo da página. Mensagem sem tempo de sumir segue a WCAG 2.2.1.
- **Impacto no código:** a tela continua derivando a lista e a contagem dos dados da semana, sem cópia separada. O foco depois da ação é decidido pela posição da consulta na lista de antes da ação.
- **Impacto nos testes:** CA-104 a CA-109 (história 03).

## D-20. Falha ao salvar uma ação, sem atualização otimista

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:**
  1. Nesta fase a tela espera a resposta da API antes de mudar o status (não é otimista). Enquanto espera, o ⋯ daquela consulta fica indisponível (`aria-disabled="true"`) e a linha mostra "Salvando…"; as outras linhas continuam usáveis. Uma mesma consulta nunca tem duas ações em andamento.
  2. Se a API falhar, o status não muda, a lista e a contagem ficam como estavam, e aparece uma mensagem com `role="alert"`: "Não foi possível {ação no infinitivo} a consulta de {paciente}. Tente de novo." (por exemplo "Não foi possível confirmar a consulta de Paula Reis. Tente de novo."). O ⋯ volta a ficar disponível e recebe o foco.
  3. A API fake confere a regra de novo com o seu próprio `now` (D-08, usando `applyAction`). Se recusar, a tela mostra o `reason` da regra no mesmo lugar do erro (por exemplo "A consulta já começou.").
  4. A atualização otimista com volta atrás em caso de falha é a issue #25 (fase 5) e substitui o item 1. A simulação de falha na página (`failureRate` maior que zero) também é da fase 5; nesta fase a falha só é provocada nos testes, injetando `failureRate: 1`.
- **Motivo:** esperar a resposta é o caminho mais simples que nunca mostra um status que não foi salvo. Bloquear só a linha em andamento evita clique duplo sem travar a agenda inteira. Conferir a regra na API protege contra tela desatualizada (o horário de início chegou com o menu aberto).
- **Impacto no código:** a `AgendaApi` ganha um método para aplicar uma ação numa consulta (nome a cargo do planejamento), que usa `applyAction` e devolve a consulta atualizada ou rejeita com a mensagem.
- **Impacto nos testes:** CA-113 a CA-116 (história 03).

## D-21. Detalhes de teclado e foco do menu que o padrão deixa em aberto

- **Data:** 2026-12-19
- **Situação:** Pendente de aval da Camila
- **Decisão:**
  1. As setas pulam itens desabilitados e dão a volta. Home e End vão para o primeiro e o último item **habilitado**.
  2. Se **todos** os itens estiverem desabilitados (consulta Cancelada, Realizada ou com data inválida), o menu abre mesmo assim, o foco vai para o primeiro item e as setas percorrem os itens desabilitados, para quem usa leitor de tela ouvir os motivos. Enter e Espaço não fazem nada.
  3. Abrir com Enter, Espaço, seta para baixo ou clique foca o primeiro item habilitado; abrir com seta para cima foca o último habilitado.
  4. O motivo de um item desabilitado aparece escrito no próprio item, abaixo do nome da ação, e está ligado a ele por `aria-describedby`. Não usamos tooltip.
  5. Esc e clique numa área que não recebe foco fecham o menu e devolvem o foco ao ⋯. Clique num elemento que recebe foco (outro ⋯, busca, filtro) fecha o menu e deixa o foco onde foi o clique; se foi outro ⋯, ele abre o seu menu no mesmo clique. Tab e Shift+Tab fecham o menu e seguem a ordem normal da página a partir do ⋯.
  6. Busca por letra dentro do menu (typeahead) fica fora: são só 5 itens.
- **Motivo:** pular desabilitados é o pedido da issue e deixa o teclado rápido, mas no caso de tudo desabilitado o menu ficaria sem nenhum lugar para o foco e o motivo seria invisível para leitor de tela. Motivo escrito no item funciona com mouse, toque e teclado, enquanto tooltip não funciona bem no toque. Devolver o foco ao ⋯ só quando o clique não cai noutro controle evita "roubar" o foco de onde a recepção clicou.
- **Impacto no código:** a lógica de qual item recebe foco pode ser uma função pura (próximo, anterior, primeiro e último habilitado, com volta) testada à parte do componente.
- **Impacto nos testes:** CA-88 a CA-97 e CA-100 (história 03).
