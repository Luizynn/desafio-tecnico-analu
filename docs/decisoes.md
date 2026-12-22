# Decisões de produto

Este arquivo guarda as decisões sobre o que o enunciado (`desafios/agenda-dropdown.md`) não diz.
Cada decisão tem data, o que foi decidido, o motivo e o que muda no código e nos testes.

Situação de cada decisão:

- **Aprovada**: já estava no plano de entrega.
- **Pendente de aval**: decidida pela PM nesta fase. Vale como padrão até aprovar ou mudar.
- **Substituída**: deixou de valer porque uma decisão mais nova tomou o lugar dela (indicada na própria decisão). O texto fica para histórico.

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
- **Situação:** Pendente de aval
- **Decisão:** `isPast(appointment, now)` é verdadeiro quando `start <= now`. Quando `start === now`, a consulta já passou.
- **Motivo:**
  1. Começou é o mesmo que já passou: no minuto marcado o paciente já devia estar na clínica, então pedir confirmação não faz mais sentido.
  2. Não fica nenhum instante sem ação. Se a igualdade contasse como futuro, no instante exato do início o menu ainda mostraria "Confirmar" e esconderia "Realizada" e "Não compareceu", que é justamente o que a recepção precisa nessa hora.
  3. Uma regra só (`<=`) é fácil de testar e de explicar.
- **Impacto no código:** uma única função `isPast(appointment, now)` com `<=`. `getAvailableActions` e `applyAction` usam essa função, e nenhuma outra parte faz a própria comparação.
- **Impacto nos testes:** três casos de fronteira com `now` fixo: início 1 ms antes (passou), início igual (passou) e início 1 ms depois (não passou).

## D-05. A semana da clínica vai de segunda a domingo

- **Data:** 2026-12-18
- **Situação:** Pendente de aval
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
- **Situação:** Pendente de aval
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
- **Situação:** Pendente de aval
- **Decisão:**
  1. Status resultante de cada ação: `confirm` vira `confirmed`. `cancel` vira `cancelled`. `mark_completed` vira `completed`. `mark_no_show` vira `no_show`. `reschedule` segue a D-02.
  2. O domínio confere a regra outra vez antes de aplicar a ação, usando o `now` do momento do clique. Se a ação não estiver habilitada (porque a tela ficou desatualizada ou o horário passou com o menu aberto), a consulta não muda e a função devolve um erro que a interface pode mostrar.
  3. A interface calcula `now` quando o menu abre, e não só quando a página carrega. Assim, uma tela que ficou aberta por horas mostra as ações certas.
- **Motivo:** o status de uma consulta pode mudar só porque o tempo passou (por exemplo, "Confirmar" deixa de valer no horário de início). Conferir de novo no domínio evita uma mudança que a regra proíbe, e deixa a regra isolada da interface, que é um dos pontos avaliados.
- **Impacto no código:** a função `applyAction(appointment, action, now, newStart?)` devolve `{ ok: true, appointment }` ou `{ ok: false, reason }`.
- **Impacto nos testes:** um teste para cada ação no caminho feliz, mais pelo menos um caso de rejeição (por exemplo, `confirm` com `now` igual ao início, que a D-04 trata como já passou).

## D-09. A nova data de uma remarcação precisa estar no futuro

- **Data:** 2026-12-18
- **Situação:** Pendente de aval
- **Decisão:** `applyAction(appointment, "reschedule", now, newStart)` só aceita `newStart > now`. Se a nova data for no passado ou igual a `now`, ou se `newStart` não for informado, a função devolve `ok: false` e a consulta não muda. Enquanto o modal (bônus) não existir, escolher Remarcar aplica direto uma data sugerida: a mesma hora, 7 dias depois do início atual. Se essa data também já tiver passado, usa a mesma hora 7 dias depois de hoje (em São Paulo). Quando o modal existir, ele mostra essa sugestão como valor inicial e o usuário escolhe a data final.
- **Motivo:** remarcar para o passado criaria uma consulta "Aguardando confirmação" que já passou, o que não faz sentido. E o enunciado obriga Remarcar a mudar o status antes de o modal existir. Por isso precisamos de uma sugestão automática que não atrase a entrega do menu.
- **Impacto no código:** validação dentro de `applyAction`, no caminho de `reschedule`. A sugestão de data fica numa função pura separada, `suggestRescheduleDate(appointment, now)`, que devolve um `Date`.
- **Impacto nos testes:** remarcar para o passado e para `now` dá erro. Remarcar para o futuro dá certo. A sugestão é testada com consulta no futuro e com consulta já passada.

## D-10. O mock só gera consultas futuras Aguardando, Confirmadas ou Canceladas

- **Data:** 2026-12-18
- **Situação:** Pendente de aval
- **Decisão:** os dados mockados só têm consultas no futuro com status `awaiting_confirmation`, `confirmed` ou `cancelled`. Não existem no mock consultas futuras `completed` (Realizada) ou `no_show` (Não compareceu). No passado, o mock pode ter qualquer um dos 5 status. Esta decisão substitui o critério da issue #4 que pedia "cada status em passado e futuro".
- **Motivo:** uma consulta que ainda não aconteceu não pode ter sido realizada nem ter tido falta. Mostrar isso na agenda confundiria quem avalia a tela e pareceria um erro do produto. As duas combinações continuam cobertas pela regra: os testes de unidade da tabela D-07 (linhas 3 e 5) conferem que, se elas chegarem de uma API, o menu se comporta certo.
- **Impacto no código:** o gerador do mock só sorteia esses 3 status para consultas com início depois do `now` usado na geração.
- **Impacto nos testes:** um teste do mock confere que nenhuma consulta futura tem status `completed` ou `no_show`, e que cada um dos 5 status aparece pelo menos uma vez no passado. As linhas 3 e 5 da D-07 seguem nos testes de unidade de `getAvailableActions`.

## D-11. Data inválida nunca derruba a tela

- **Data:** 2026-12-18
- **Situação:** Pendente de aval
- **Decisão:** se o `start` de uma consulta ou a nova data de uma remarcação (`newStart`) não for uma data válida, a tela continua funcionando:
  1. Consulta com `start` inválido: `getAvailableActions` devolve as 5 ações desabilitadas, cada uma com um `reason` em português (por exemplo, "Data da consulta inválida"). O menu abre normalmente e mostra as ações desabilitadas.
  2. `applyAction` com consulta de `start` inválido, ou com `newStart` inválido em `reschedule`, devolve `{ ok: false, reason }` e não lança exceção. A consulta não muda.
- **Motivo:** um dado ruim vindo do mock ou de uma API não pode quebrar a agenda inteira da recepção. Desabilitar tudo é o lado seguro: sem saber quando é a consulta, não dá para dizer se ela já passou, então nenhuma ação é garantidamente válida. Devolver `ok: false` em vez de lançar erro mantém o mesmo contrato da D-08, que a interface já sabe mostrar.
- **Impacto no código:** `isPast` e `applyAction` precisam tratar `Date.parse(start)` igual a `NaN` e `newStart` com `getTime()` igual a `NaN` antes de comparar ou de chamar `toISOString()`.
- **Impacto nos testes:** consulta com `start` inválido (por exemplo `"não é data"`) em qualquer status dá as 5 ações desabilitadas com `reason`. `applyAction` com `start` inválido e com `newStart = new Date("inválida")` devolve `ok: false` sem lançar exceção, e o objeto original não muda.

## D-12. Feriados nacionais e domingos

- **Data:** 2026-12-19
- **Situação:** Aprovada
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
- **Situação:** Pendente de aval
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
- **Situação:** Pendente de aval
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
- **Situação:** Pendente de aval
- **Decisão:** a lista do dia é ordenada pelo horário de início. Em empate, pelo nome do paciente (ordem alfabética em português, sem diferenciar acento e maiúscula), e depois pelo id, para a ordem ser sempre a mesma. Consultas canceladas **aparecem** na lista, com hora e nome riscados e a pílula "Cancelada". Elas só somem quando o filtro de status as exclui (qualquer status diferente de "Todos" e de "Canceladas").
- **Motivo:** a recepção precisa saber que o horário foi cancelado (por exemplo, para encaixar outro paciente ou responder uma ligação). Esconder daria a impressão de horário livre sem explicação. O desempate deixa a tela e os testes previsíveis.
- **Impacto no código:** ordenação numa função pura (por exemplo `sortAppointments`), usando `Date.parse(start)` e `localeCompare(..., 'pt-BR', { sensitivity: 'base' })`. O estilo riscado segue `docs/design/agenda.md`.
- **Impacto nos testes:** CA-51 a CA-53 e CA-56 (história 02).

## D-16. Como a busca compara o nome do paciente

- **Data:** 2026-12-19
- **Situação:** Pendente de aval
- **Decisão:** a busca procura o termo **em qualquer parte** do nome do paciente, sem diferenciar maiúsculas e minúsculas e sem diferenciar acentos (inclui "ç" = "c"). Espaços nas pontas do termo são ignorados; um termo vazio ou só com espaços não filtra nada. A busca vale só para o dia selecionado e se soma aos filtros de profissional e status.
- **Motivo:** a recepção digita rápido e muitas vezes sem acento ("jose", "conceicao"). Procurar em qualquer parte do nome acha o paciente pelo sobrenome também, que é como a recepção costuma perguntar.
- **Impacto no código:** uma função pura de normalização (`normalize('NFD')`, remover as marcas diacríticas, `toLocaleLowerCase('pt-BR')`, `trim`) aplicada ao nome e ao termo, e `includes` para comparar.
- **Impacto nos testes:** CA-58 a CA-62 (história 02), mais testes de unidade da normalização.

## D-17. Remarcar na fase 4 aplica a data sugerida direto, sem modal

- **Data:** 2026-12-19
- **Situação:** Substituída pela D-23 (fase 5, 2026-12-19). O passo 1 virou o modal, que abre com a sugestão como valor inicial; a mensagem do passo 2 e o passo 3 continuam valendo dentro da D-23. Antes: Pendente de aval.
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
- **Situação:** Substituída pela D-22 (fase 5, 2026-12-19): Cancelar passa a abrir um diálogo de confirmação. Antes: Pendente de aval.
- **Decisão:** nesta fase, escolher "Cancelar" cancela na hora, sem diálogo de confirmação. A confirmação de cancelamento é a issue #22 (fase 5, segundo bônus da lista) e entra logo depois do menu.
- **Motivo:** a ordem de prioridade põe o menu obrigatório antes de qualquer bônus, e a confirmação é um diálogo com foco e teclado próprios (mais um padrão para testar). O risco é real: cancelar é definitivo, porque uma consulta cancelada não aceita mais nenhuma ação (D-07). Aceitamos esse risco só até a #22, e a mensagem de sucesso deixa claro o que aconteceu.
- **Impacto no código:** nenhum além da chamada da ação. A #22 deve entrar entre a escolha do item e a chamada da API, sem mudar o resto do fluxo.
- **Impacto nos testes:** CA-110 (história 03). Quando a #22 entrar, esse critério é substituído pelos dela.

## D-19. Depois da ação: lista, contagem, foco e aviso

- **Data:** 2026-12-19
- **Situação:** Pendente de aval
- **Decisão:**
  1. Depois que a ação dá certo, a lista, os filtros e a contagem da faixa usam o novo status na hora (mesmas regras da D-13 e da D-15). Se a consulta deixa de passar pelo filtro atual (por exemplo, filtro "Aguardando confirmação" e a recepção confirma), ela **sai da lista na hora**. Os filtros não mudam sozinhos.
  2. Foco: o menu fecha e o foco volta para o ⋯ da mesma consulta. Se a consulta saiu da lista, o foco vai para o ⋯ da consulta que ficou no lugar dela (a seguinte); se ela era a última, para o ⋯ da anterior; se a lista ficou vazia, para o título do card do dia.
  3. Aviso: uma mensagem curta numa região `role="status"` (por exemplo "Consulta de Paula Reis confirmada."). Ela não some por tempo; fica até a próxima ação ou até a recepção trocar de dia, de semana ou de filtro.
- **Motivo:** os filtros são o que a recepção pediu para ver, então manter na lista uma consulta que não passa mais por eles mostraria dados errados. Como a linha some, o aviso confirma que a ação aconteceu, e o foco precisa ir para um lugar previsível, senão quem usa teclado ou leitor de tela fica perdido no topo da página. Mensagem sem tempo de sumir segue a WCAG 2.2.1.
- **Impacto no código:** a tela continua derivando a lista e a contagem dos dados da semana, sem cópia separada. O foco depois da ação é decidido pela posição da consulta na lista de antes da ação.
- **Impacto nos testes:** CA-104 a CA-109 (história 03).

## D-20. Falha ao salvar uma ação, sem atualização otimista

- **Data:** 2026-12-19
- **Situação:** Substituída pelas D-27 (atualização otimista, troca os itens 1 e 2), D-28 (textos de falha, troca o texto do item 2) e D-29 (simulação de falha na página, troca o item 4), na fase 5, 2026-12-19. O item 3 (a API confere a regra de novo e a tela mostra o `reason`) continua valendo e foi incorporado na D-27. Antes: Pendente de aval.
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
- **Situação:** Pendente de aval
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

## D-22. Cancelar pede confirmação num diálogo

- **Data:** 2026-12-19
- **Situação:** Pendente de aval. Substitui a D-18.
- **Decisão:**
  1. Escolher "Cancelar" no menu fecha o menu e abre um diálogo (`role="dialog"`, `aria-modal="true"`) com título "Cancelar a consulta?" e o texto "Consulta de {paciente} com {profissional}, {dia da semana}, {dia} {mês}, {hora}. Depois de cancelada, a consulta não pode mais ser alterada." Nada muda e nenhuma chamada à API é feita enquanto o diálogo está aberto.
  2. Botões: "Manter consulta" e "Cancelar consulta" (destrutivo). O foco inicial vai para "Manter consulta". Nenhum botão de fechar se chama só "Cancelar", para não confundir com a ação.
  3. O foco fica preso no diálogo (Tab e Shift+Tab dão a volta) e o resto da página não recebe foco nem clique. Esc, "Manter consulta" e clique no fundo fecham sem mudar nada, e o foco volta para o ⋯ da consulta.
  4. "Cancelar consulta" fecha o diálogo e segue o fluxo otimista da D-27, com o `now` desse clique (D-08). O foco depois segue a D-19.
- **Motivo:** cancelar é a única ação sem volta (D-07: cancelada não aceita mais nada). Pôr o foco inicial no botão que não destrói segue o padrão de diálogo de alerta do WAI-ARIA: um Enter por reflexo não cancela. O texto diz de quem é a consulta e a consequência, porque o diálogo cobre a linha.
- **Impacto no código:** um componente de diálogo com foco preso, reaproveitado pelo modal de remarcar (D-23). Ele entra entre a escolha do item e a chamada da ação, sem mudar o resto do fluxo (como a D-18 previa).
- **Impacto nos testes:** CA-117 a CA-121 (história 04), que substituem o CA-110.

## D-23. Modal de remarcar com data e horário

- **Data:** 2026-12-19
- **Situação:** Pendente de aval. Substitui a D-17.
- **Decisão:**
  1. Escolher "Remarcar" abre um modal (`role="dialog"`, `aria-modal="true"`, mesmo foco preso da D-22) com título "Remarcar consulta" e o texto "Consulta de {paciente} com {profissional}, marcada para {dia da semana}, {dia} {mês}, {hora}.".
  2. Campos: "Nova data" (data, mínimo hoje em São Paulo) e "Horário" (lista com os horários da D-24). Os dois vêm preenchidos com `suggestRescheduleDate(appointment, now)` (D-09, D-12), em São Paulo. O foco inicial vai para "Nova data". Data e horário são sempre de São Paulo, seja qual for o fuso do navegador (D-01).
  3. Botões: "Salvar nova data" e "Voltar". Esc, "Voltar" e clique no fundo fecham sem mudar nada, o foco volta para o ⋯, e a próxima abertura recomeça da sugestão.
  4. Validação ao salvar, nesta ordem, mostrando só o primeiro erro, escrito abaixo do campo, com `aria-invalid="true"` e `aria-describedby` no campo e o foco indo para ele. A mensagem some quando o campo muda.
     - Data vazia: "Escolha a nova data." (Nova data)
     - Horário vazio: "Escolha o horário." (Horário)
     - Dia antes de hoje: "Escolha uma data e um horário no futuro." (Nova data). Hoje com horário menor ou igual a agora (D-04, D-09): a mesma mensagem, em Horário.
     - Domingo ou feriado: textos da D-25 (Nova data).
     - Mesma data e mesmo horário de agora: "Escolha uma data ou um horário diferente do atual." (Horário). Remarcar para o mesmo instante só voltaria o status para Aguardando sem mudar nada.
     - Conflito com o mesmo profissional: texto da D-26 (Horário). Só a API confere isso.
  5. Remarcar **não é otimista**: ao salvar, o modal continua aberto, o botão mostra "Salvando…" com `aria-disabled="true"` e os campos ficam só leitura até a API responder. Sucesso: o modal fecha, aparece "Consulta de {paciente} remarcada para {dia da semana}, {dia} {mês}, {hora}." (texto da D-17), a tela não navega sozinha para a nova data, e o foco segue a D-19. Falha simulada: o modal continua aberto com os valores escolhidos e mostra o texto da D-28 no topo, com `role="alert"`; o foco vai para "Salvar nova data". Recusa da regra (D-24 a D-26): mensagem no campo, como no item 4.
  6. Remarcar para outro horário do mesmo dia: a consulta continua na lista, na nova posição pela ordem da D-15, e o foco vai para o ⋯ dela.
- **Motivo:** o enunciado pede a data e o horário no modal; começar pela sugestão poupa digitação no caso comum (mesma hora, semana seguinte). Não ser otimista aqui é de propósito: só a API conhece todas as semanas para conferir conflito (D-26), e tirar a consulta do dia para depois devolvê-la confunde muito mais do que voltar uma pílula. O modal aberto guarda o que a recepção escolheu para tentar de novo. "Voltar" no lugar de "Cancelar" evita confundir com a ação Cancelar.
- **Impacto no código:** `AgendaApi.applyAppointmentAction` passa a receber a nova data em `reschedule` e deixa de calcular a sugestão. A validação da nova data é uma função pura em `lib/` (nome a cargo do planejamento), usada pelo modal e pela API fake; o conflito recebe as consultas do profissional. A recusa da API diz em qual campo o erro aparece.
- **Impacto nos testes:** CA-122 a CA-135 (história 04), que substituem o CA-111 e o CA-112.

## D-24. Horários válidos ao remarcar

- **Data:** 2026-12-19
- **Situação:** Pendente de aval
- **Decisão:**
  1. A clínica atende das 08:00 às 18:00, de segunda a sábado, com a mesma faixa no sábado. São os valores que o seed já usa (`OPENING_HOUR = 8`, `CLOSING_HOUR = 18` em `data/seed.ts`, início em :00 ou :30, nada passando das 18:00).
  2. A lista de horários vai de 08:00 até o último início em que a consulta termina até 18:00, de 30 em 30 minutos. A duração não muda ao remarcar. Exemplos: 30 min vai de 08:00 a 17:30 (20 opções); 45 min e 60 min, de 08:00 a 17:00 (19 opções).
  3. A lista não muda com a data escolhida. Horários de hoje que já passaram aparecem e são recusados ao salvar (D-23, item 4).
  4. Se o horário da sugestão não estiver na lista (consulta vinda da API às 08:15, por exemplo), "Horário" vem sem escolha.
  5. A API recusa horário fora da lista com "Horário fora do atendimento da clínica." (só alcançável sem passar pelo modal).
- **Motivo:** usar a faixa que o seed já gera mantém os dados e o modal coerentes, sem inventar horário por profissional. Passo de 30 minutos é o mesmo dos dados e deixa a lista curta. Mudar as opções conforme a data faria o horário escolhido sumir quando a recepção troca o dia, e daria mais casos de teste.
- **Impacto no código:** abertura, fechamento e passo saem de `data/seed.ts` para uma fonte única em `lib/`, usada pelo seed, pela validação e pelo modal.
- **Impacto nos testes:** CA-123 e CA-135 (história 04), mais testes de unidade da lista para 30, 45 e 60 minutos.

## D-25. Remarcar para domingo ou feriado é bloqueado

- **Data:** 2026-12-19
- **Situação:** Pendente de aval
- **Decisão:** a nova data não pode cair num dia em que a clínica não atende (`isClinicClosed`, D-12). Textos, abaixo de "Nova data":
  - Domingo: "A clínica não atende aos domingos. Escolha outro dia."
  - Feriado: "{dd/mm} é feriado ({nome}). Escolha outro dia." (por exemplo "25/12 é feriado (Natal). Escolha outro dia."). O nome vem de `holidayName`.
  - Feriado que cai num domingo usa o texto do feriado.
    A regra vale só para a nova data: uma consulta já marcada num feriado continua valendo (D-12, item 4).
- **Motivo:** a sugestão já pula esses dias (D-12); deixar a recepção escolher um deles à mão seria incoerente. A mensagem diz o motivo e o que fazer, e o nome do feriado evita a dúvida "por que não posso nesse dia?".
- **Impacto no código:** a validação da D-23 usa `isClinicClosed` e `holidayName`. O campo de data nativo não consegue desabilitar dias soltos, por isso a checagem é ao salvar.
- **Impacto nos testes:** CA-128 (história 04).

## D-26. Conflito com o mesmo profissional bloqueia a remarcação

- **Data:** 2026-12-19
- **Situação:** Pendente de aval
- **Decisão:**
  1. Há conflito quando o intervalo da nova data, `[início, início + duração)`, se sobrepõe ao de outra consulta do **mesmo profissional**. Intervalos que só encostam (uma termina 10:00, a outra começa 10:00) não conflitam.
  2. Não contam: a própria consulta, as consultas Canceladas (não ocupam a agenda, como na D-13) e consultas de outro profissional. Os outros status contam.
  3. Com conflito, a remarcação é **recusada** (sem opção de salvar mesmo assim), com o texto "{profissional} já tem uma consulta das {início} às {fim} neste dia. Escolha outro horário." abaixo de "Horário". O texto não diz o nome do outro paciente.
  4. Quem confere é a API, que tem todas as semanas. A tela não precisa ter a semana de destino carregada.
  5. A sugestão inicial (D-09) não desvia de conflitos; se cair num, o erro aparece ao salvar.
- **Motivo:** sobrepor duas consultas do mesmo profissional quase sempre é engano. Encaixe de propósito existe nas clínicas, mas pediria um "salvar mesmo assim" com mais um diálogo e mais estados, e fica fora do escopo. Conferir na API evita dar resposta errada por falta de dados de semanas que a tela ainda não abriu.
- **Impacto no código:** a validação recebe as consultas do profissional; a API fake chama com a lista dela e recusa com `ActionRefusedError` indicando o campo Horário.
- **Impacto nos testes:** CA-131 e CA-132 (história 04), mais testes de unidade de sobreposição (encostado, dentro, cobrindo, cancelada, outro profissional).

## D-27. Atualização otimista nas ações sem data

- **Data:** 2026-12-19
- **Situação:** Pendente de aval. Substitui os itens 1 e 2 da D-20; o item 3 dela continua aqui (item 6).
- **Decisão:**
  1. Vale para Confirmar, Cancelar (depois do "Cancelar consulta" da D-22), Realizada e Não compareceu. Remarcar não é otimista (D-23, item 5).
  2. Antes de mudar a tela, a ação é conferida com `applyAction` e o `now` do clique (D-08). Se for recusada, nada muda, nenhuma chamada à API é feita e aparece o `reason` com `role="alert"` (a pílula nunca pisca).
  3. Se passar, o novo status aparece na hora: pílula, filtros e contagem da faixa (regras da D-13, D-15 e D-19), e a linha mostra "Salvando…". O foco segue a D-19 na hora, com a lista já mudada.
  4. O aviso de sucesso (D-19) só aparece quando a API confirma. Aí "Salvando…" some.
  5. Se a API falhar, **só aquela consulta** volta para a versão de antes da ação (não a semana inteira, para não desfazer ações de outras linhas que deram certo nesse meio tempo). A contagem e a lista voltam junto, e aparece o texto da D-28 com `role="alert"`.
  6. Se a API recusar pela regra (`ActionRefusedError`, item 3 da D-20), acontece o mesmo que no item 5, mas a mensagem é o `reason`.
  7. **Foco na volta atrás:** não se move. A recepção pode já estar em outra linha ou na busca, e mover o foco sem ela pedir atrapalha (WCAG 3.2.2). Exceção: se o elemento com foco deixou de existir, o foco vai para o ⋯ da consulta que voltou.
  8. **Aviso:** fica na mesma região da D-19, não some por tempo e é substituído pela próxima mensagem. Consequência aceita: se duas linhas falharem quase juntas, fica só o último texto; as linhas mostram o status restaurado.
  9. **Duas ações na mesma consulta:** enquanto ela salva, o ⋯ dela fica com `aria-disabled="true"` (continua focável, para o foco não se perder), não abre com clique nem com teclado, e diálogo e modal dela não abrem. Uma consulta nunca tem duas ações em andamento; as outras linhas continuam livres e podem salvar ao mesmo tempo.
- **Motivo:** o enunciado pede a mudança na hora e a volta atrás com aviso. Anunciar sucesso só depois da resposta evita dizer "confirmada" e logo em seguida "não foi possível". Desfazer só a consulta que falhou é o que mantém certas as ações paralelas. Bloquear só a linha que salva impede o clique duplo sem travar a agenda.
- **Impacto no código:** a mutação guarda a versão anterior da consulta e devolve ela ao cache das semanas afetadas na falha. Antes de gravar a versão otimista, cancelar a busca em andamento da semana, para uma resposta antiga não apagar a mudança.
- **Impacto nos testes:** CA-136 a CA-142 (história 04), que substituem o CA-113 e o CA-114.

## D-28. Textos de falha e de volta atrás

- **Data:** 2026-12-19
- **Situação:** Pendente de aval. Substitui o texto do item 2 da D-20.
- **Decisão:**
  1. Volta atrás (D-27): "Não foi possível {verbo}. A consulta voltou para {status anterior}.", seguindo ao pé da letra o modelo do enunciado.
     - {verbo}: confirmar, cancelar, marcar como realizada, marcar como não compareceu.
     - {status anterior}, em forma curta como no enunciado: Aguardando (`awaiting_confirmation`), Confirmada (`confirmed`), Não compareceu (`no_show`). Pela D-07, só esses três podem ser o status de origem dessas ações.
     - Exemplos: "Não foi possível confirmar. A consulta voltou para Aguardando." "Não foi possível cancelar. A consulta voltou para Não compareceu." "Não foi possível marcar como realizada. A consulta voltou para Confirmada."
  2. Falha ao remarcar (D-23), no topo do modal: "Não foi possível remarcar. A consulta continua em {dia da semana}, {dia} {mês}, {hora}." (data atual da consulta, em São Paulo).
  3. Recusa pela regra: o `reason` com ponto final (por exemplo "A consulta já começou."), como já era na D-20.
  4. Os textos não dizem o nome do paciente, para manter o texto do enunciado igual.
- **Motivo:** o enunciado dá o texto de confirmar; usar a mesma forma nas outras ações deixa tudo previsível. "Voltou para" com o status de antes diz o que a recepção está vendo na linha. No remarcar nada voltou (a consulta nunca saiu do lugar), então o texto diz onde ela continua.
- **Consequência que aceitamos:** com falhas quase juntas em duas linhas, o texto sozinho não diz qual consulta falhou. Se for preferível, troca para "A consulta de {paciente} voltou para {status}.".
- **Impacto no código:** um mapa de verbo por ação e um de status curto, ao lado de `ACTION_LABEL` e `STATUS_LABEL`.
- **Impacto nos testes:** CA-134, CA-137 a CA-139 e CA-141 (história 04). O CA-116 da história 03 passa a usar o texto do item 1.

## D-29. A simulação de falha liga com `?falhas=1`

- **Data:** 2026-12-19
- **Situação:** Pendente de aval. Substitui o item 4 da D-20.
- **Decisão:**
  1. Por padrão a página não falha de propósito (`failureRate: 0`).
  2. Com `?falhas=1` na URL, as **alterações** (`applyAppointmentAction`) falham quando `random() < 0.2` (cerca de 1 em 5). Carregar profissionais e consultas nunca falha de propósito na página.
  3. Com a simulação ligada, aparece no topo da agenda "Simulação de falhas ligada: cerca de 1 em cada 5 alterações falha de propósito." com o link "Desligar simulação", que leva para a mesma tela sem `falhas`. O README explica o parâmetro e traz um link pronto.
  4. O valor é lido quando a página carrega. Trocar semana, dia ou filtro mantém `falhas=1` na URL (assim recarregar mantém a simulação). Qualquer outro valor (`0`, `abc`) deixa desligado, sem aviso e sem reescrever a URL.
  5. Os testes nunca dependem de sorte: forçam a falha com `failureRate: 1` ou com `random` injetado.
- **Motivo:** quem avalia começa pelo menu obrigatório. Uma ação que falha 1 em cada 5 sem aviso parece bug e atrapalha conferir as regras, e uma falha ao carregar a agenda no primeiro acesso seria pior ainda. Com o parâmetro, o bônus fica a um clique (link no README) e, quando ligado, o aviso deixa claro que a falha é de propósito.
- **Impacto no código:** a API da página é criada com `failureRate` vindo do parâmetro, aplicado só no método de alteração. A escrita da URL (D-14) preserva `falhas`.
- **Impacto nos testes:** CA-143 a CA-145 (história 04).

## D-30. Layout de celular abaixo de 760 px

- **Data:** 2026-12-19
- **Situação:** Pendente de aval
- **Decisão:**
  1. A issue #24 fala em "abaixo de 640px". Mantemos o corte que a tela já usa, 760 px (`--breakpoint-desktop`, `docs/design/agenda.md`): tudo abaixo de 760 px é celular, o que inclui tudo abaixo de 640 px.
  2. Largura mínima suportada: 320 px. Em nenhuma largura a página rola na horizontal; só a faixa de dias rola, e o dia selecionado é rolado para a vista ao carregar e ao trocar de semana.
  3. Abaixo de 760 px, todo controle tem pelo menos 44×44 px: ‹ Hoje ›, dias, filtros, busca, "Limpar filtros", ⋯, itens do menu, botões do diálogo e campos e botões do modal.
  4. Menu, diálogo e modal ficam inteiros na janela, com 8 px de margem; se forem mais altos que a janela, rolam por dentro. Os botões do diálogo e do modal passam para uma coluna quando não cabem lado a lado.
- **Motivo:** entre 640 e 759 px a faixa de 7 dias e os filtros em linha ficam apertados; trocar o corte agora mexeria em toda a tela da fase 3 sem ganho. 320 px é a largura da WCAG 1.4.10 (reflow) e 44 px é o alvo de toque já usado no projeto (`--spacing-touch`).
- **Impacto no código:** nenhum token novo. Diálogo e modal nascem com as mesmas regras de largura do menu.
- **Impacto nos testes:** CA-146 a CA-150 (história 04), no Playwright.

## D-31. Botão "Remarcar" no aviso de "Não compareceu"

- **Data:** 2026-12-21
- **Situação:** Pendente de aval. O item 6 foi substituído pela D-34, item 7 (2026-12-21).
- **Decisão:**
  1. Só o aviso de sucesso de "Não compareceu" (`mark_no_show`) ganha o botão. Confirmar, Cancelar, Realizada e Remarcar continuam com o aviso só de texto.
  2. **Quando aparece:** junto com o aviso de sucesso, ou seja, só depois que a API confirma (D-27, item 4). Durante a atualização otimista não há botão. Na volta atrás (D-27, item 5) e na recusa pela regra (item 6) aparece o aviso de falha com `role="alert"`, sem botão.
  3. **Quanto tempo fica:** o mesmo do aviso (D-19, item 3). Não some por tempo. Some quando a recepção troca de dia, de semana, de profissional, de status ou digita na busca, e é substituído pela próxima mensagem (sucesso ou falha de qualquer ação). Um aviso novo de "Não compareceu" traz o botão da nova consulta, e o anterior some.
  4. **O que o botão faz:** abre o mesmo modal da D-23, com a versão atual da consulta no cache (a que a API devolveu, já "Não compareceu") e o `now` do clique no botão, que define a sugestão (D-09, D-12) e a validação. Daí em diante vale tudo da D-23: salvar, falha no modal, recusa por campo e aviso de remarcada (que não tem botão).
  5. **Consulta salvando outra ação:** se a mesma consulta tiver uma ação em andamento (por exemplo, a recepção cancelou pelo menu antes de usar o atalho), o botão fica com `aria-disabled="true"`, continua focável e não abre o modal, como o ⋯ da D-27, item 9. Quando a resposta chega, o aviso é substituído e o botão some.
  6. **Convivência com "Desfazer" (#38 a #40):** o aviso aceita até duas ações, no mesmo componente (`docs/design/aviso-com-acao.md`). No aviso de "Não compareceu", "Remarcar" vem primeiro e "Desfazer" depois. Usar uma das duas troca o aviso inteiro, e a outra some junto. O que o "Desfazer" faz e se ele tem prazo é decisão da seção 2 da história 05; se ela tiver prazo, precisa seguir a WCAG 2.2.1 sem fazer o "Remarcar" sumir antes do aviso.
- **Motivo:** depois de uma falta, remarcar é o passo mais comum (D-03). O atalho poupa achar a linha de novo, o que importa quando a consulta saiu da lista pelo filtro. Mostrar o botão só depois da API evita oferecer remarcar uma falta que vai voltar atrás. Seguir a vida útil do aviso que já existe não cria um temporizador novo, mantém a WCAG 2.2.1 e não faz o botão sumir enquanto a recepção ainda está lendo. Usar a versão do cache e o `now` do clique evita sugerir data a partir de um retrato velho da consulta.
- **Impacto no código:** o aviso de sucesso passa a guardar, além do texto, a ação opcional e o id da consulta. A ação só é criada no caminho de sucesso de `mark_no_show`. O botão abre o modal pelo mesmo caminho do item "Remarcar" do menu, lendo a consulta do cache pelo id. Nenhuma regra nova em `lib/appointment-rules.ts`.
- **Impacto nos testes:** CA-151, CA-153, CA-157 e CA-159 a CA-161 (história 05).

## D-32. Foco e teclado do botão "Remarcar" do aviso

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Não rouba o foco.** Quando o aviso aparece, o foco fica onde a D-19 e a D-27 deixaram (em geral o ⋯ da consulta, ou o título do card se ela saiu da lista). O botão só recebe foco se a recepção for até ele.
  2. **Ordem do Tab:** o botão fica na ordem normal da página, onde o aviso está: depois do campo de busca e antes do card do dia.
  3. **Nome acessível:** texto visível "Remarcar" e nome acessível "Remarcar consulta de {paciente}" (o nome começa pelo texto visível, WCAG 2.5.3). Assim, quem chega pelo Tab sabe de qual consulta é.
  4. **Anúncio:** a região `role="status"` (sempre montada, como hoje) tem só o texto do aviso. O botão fica fora dela, logo depois no DOM, dentro da mesma caixa visual. O leitor de tela anuncia a mesma frase de hoje, sem ler o botão como parte da mensagem.
  5. **Abrir:** clique, Enter ou Espaço abrem o modal com o foco em "Nova data" (D-23, item 2).
  6. **Fechar sem salvar** (Voltar, Esc, clique no fundo): o foco volta para o botão "Remarcar" do aviso, que abriu o modal e continua na tela, porque nada mudou.
  7. **Fechar por falha no modal:** a falha fica no modal (D-23, item 5); se depois a recepção fechar sem salvar, vale o item 6.
  8. **Salvar com sucesso:** o aviso é substituído e o botão some, então o foco segue a D-19 pela lista de antes de salvar: o ⋯ da consulta se ela continua na lista (mesmo dia), senão o ⋯ da seguinte, senão o da anterior, senão o título do card. Se a consulta já não estava na lista quando o modal abriu (D-33), o foco vai para o título do card do dia.
- **Motivo:** puxar o foco para o botão tiraria a recepção da lista, que é onde ela está trabalhando (WCAG 3.2.2); quem quer o atalho chega nele com um Tab a partir da busca ou com o mouse. Devolver o foco a quem abriu o modal é o padrão do WAI-ARIA para diálogos e, aqui, quem abriu foi o botão do aviso, não o ⋯. Deixar o botão fora da região viva mantém o anúncio igual ao de hoje.
- **Impacto no código:** o fechamento do modal passa a saber de onde ele foi aberto (menu ou aviso) para devolver o foco. O cálculo do foco depois de salvar continua em `focusTargetAfterAction` (`lib/action-feedback.ts`), com o caso de a consulta não estar na lista de antes indo para o título.
- **Impacto nos testes:** CA-151 a CA-156 e CA-158 (história 05).

## D-33. Atalho com a consulta fora da lista pelo filtro

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:** se a consulta sai da lista por causa do filtro ao virar "Não compareceu" (por exemplo, filtro "Confirmadas"), o aviso aparece com o botão do mesmo jeito, e o botão abre o modal dela normalmente. Os filtros não mudam, a tela não navega e, depois de salvar, o aviso de remarcada aparece e o foco vai para o título do card do dia (D-32, item 8). Se a consulta não existir mais no cache da semana (caso raro, por exemplo uma recarga da semana que a tirou), o botão fica com `aria-disabled="true"` e não abre nada.
- **Motivo:** é justamente quando a linha sumiu que o atalho mais ajuda: sem ele, a recepção teria de trocar o filtro para achar a consulta. Mudar o filtro sozinho iria contra a D-19 (os filtros são escolha da recepção).
- **Impacto no código:** o botão procura a consulta pelo id no cache da semana, não na lista filtrada.
- **Impacto nos testes:** CA-158 (história 05).

## D-34. "Desfazer" só depois de Cancelar, sem prazo próprio

- **Data:** 2026-12-21
- **Situação:** Pendente de aval. Substitui o item 6 da D-31.
- **Decisão:**
  1. **Escopo:** só o aviso de sucesso de Cancelar ganha o botão "Desfazer". Confirmar, Realizada, Não compareceu e Remarcar não têm desfazer.
  2. **Quando aparece:** junto com o aviso "Consulta de {paciente} cancelada.", ou seja, só depois que a API confirma o cancelamento (D-27, item 4). Durante a atualização otimista não há botão; na volta atrás e na recusa (D-27, itens 5 e 6) aparece o aviso de falha, sem botão.
  3. **Quanto tempo fica: sem prazo próprio.** O botão vive o mesmo tanto que o aviso (D-19, item 3): não some por tempo, nem ao perder o foco ou o hover. Some quando a recepção troca de dia, de semana, de profissional, de status ou digita na busca, e quando o aviso é substituído pela próxima mensagem (sucesso ou falha de qualquer ação, inclusive o resultado do próprio desfazer). Depois disso o cancelamento fica definitivo (D-07).
  4. **Um por vez:** só o último cancelamento confirmado pode ser desfeito. Cancelar outra consulta troca o aviso e o botão passa a ser o dela.
  5. **Diálogo de confirmação (D-22):** continua antes de cancelar. O "Desfazer" não pede confirmação (ele não destrói nada). Com um diálogo ou modal aberto, o resto da página fica inerte e o botão não recebe foco nem clique.
  6. **Atalho de teclado:** não tem (D-36, item 6).
  7. **Convivência com o "Remarcar" do aviso (troca a D-31, item 6):** como o "Desfazer" vale só para Cancelar, nenhum aviso tem dois botões hoje. O componente continua aceitando até duas ações, para uso futuro.
- **Motivo:**
  - Cancelar é a única ação que o produto trata como destrutiva (D-22) e, sem desfazer, um engano não tem volta pela tela. É o escopo da issue #38. Realizada também é final pela D-07, mas não passa por diálogo e o erro é raro; fica para depois, e o modelo da D-35 serve para ela se for pedida.
  - A issue fala em "alguns segundos". Um prazo de 10 s, para seguir a WCAG 2.2.1, precisaria de pausar, estender ou desligar. Pausar com foco ou hover não basta: no toque não existe hover, e quem usa leitor de tela costuma ler o aviso sem pôr o foco no botão. Uma contagem visível com "estender" seria mais um controle e mais testes de relógio. Deixar o botão viver o tempo do aviso atende a 2.2.1 sem controle nenhum, reaproveita a regra que já existe (D-19, D-31) e é o mais simples.
  - O risco de "desfazer muito tempo depois" é limitado: qualquer navegação, filtro ou nova ação tira o botão. Não há efeito externo do cancelamento no escopo (aviso ao paciente, por exemplo), que exigiria um prazo de verdade.
- **Consequências que aceitamos:**
  - Se a recepção troca de dia logo depois de cancelar, perde o desfazer. Contraria o texto da issue ("por alguns segundos"); precisa de aval.
  - Corrida conhecida: com o desfazer de A ainda pendente, a recepção pode cancelar B. Quando a resposta do desfazer de A chega, ela substitui o aviso de B e o "Desfazer" de B some. Segue a regra do item 3 (o resultado mais recente substitui o anterior), e a latência da API fake é curta.
- **Impacto no código:** a ação do aviso só é criada no caminho de sucesso de `cancel`, guardando o id da consulta. Nenhum temporizador.
- **Impacto nos testes:** CA-163, CA-168, CA-169, CA-173 e CA-174 (história 05).

## D-35. O que o "Desfazer" faz: volta ao status anterior, guardado pela API

- **Data:** 2026-12-21
- **Situação:** Pendente de aval. Abre uma exceção controlada à D-07.
- **Decisão:**
  1. **Modelo:** o desfazer **não é uma ação do menu** e não entra em `ACTIONS`, `getAvailableActions` nem na tabela da D-07 (uma Cancelada continua com as 5 ações desabilitadas). É uma operação à parte, com uma função pura em `lib/appointment-rules.ts` (`undoCancellation(appointment, previousStatus)`, nome sugerido) que só aceita consulta `cancelled` e `previousStatus` em `awaiting_confirmation`, `confirmed` ou `no_show` (os únicos status de onde Cancelar sai, D-07), e devolve `{ ok, appointment | reason }` como a D-08. Data inválida dá `ok: false` (D-11).
  2. **Quem guarda o status anterior é a API**, não a tela. A API fake anota, a cada cancelamento que ela aplica, o status de antes daquela consulta. O desfazer manda só o id (método novo da `AgendaApi`, nome a cargo do planejamento). Sem anotação (consulta já cancelada nos dados, já desfeita, ou que não está cancelada), a API recusa com `ActionRefusedError("Este cancelamento não pode mais ser desfeito.")`. Desfazer com sucesso apaga a anotação. Assim a tela não consegue "desfazer" para um status qualquer, por exemplo Realizada.
  3. **Volta exatamente para o status anterior** (Aguardando confirmação, Confirmada ou Não compareceu), com o mesmo início. Nenhum outro campo muda.
  4. **Se o horário passou entre cancelar e desfazer**, volta assim mesmo para o status de antes, sem conferir `now`. Uma "Aguardando confirmação" que já passou é um estado que a D-07 já cobre (linha 6): o menu não deixa mais confirmar e oferece Realizada, Não compareceu, Remarcar e Cancelar. Bloquear ou trocar o status aqui criaria uma regra nova sem ganho: a recepção resolve pelo menu.
  5. **Não é otimista.** Ao clicar, a pílula continua "Cancelada" até a API responder; a linha mostra "Salvando…" e o ⋯ dela fica com `aria-disabled="true"` (mesmo bloqueio da D-27, item 9), e o botão mostra "Desfazendo…" com `aria-disabled="true"`. Clique duplo faz uma chamada só.
  6. **Sucesso:** a consulta volta no cache (lista, filtros e contagem da faixa pelas D-13, D-15 e D-19) e o aviso passa a ser "Cancelamento desfeito. A consulta de {paciente} voltou para {status anterior}.", sem botão, com o status na forma curta da D-28 (Aguardando, Confirmada, Não compareceu). Os filtros não mudam; se a consulta volta a passar pelo filtro, ela reaparece na lista.
  7. **Falha simulada:** nada muda (a consulta nunca saiu de "Cancelada"). Aparece "Não foi possível desfazer o cancelamento. A consulta continua Cancelada." com `role="alert"`, e o botão "Desfazer" **continua** na caixa do alerta, para tentar de novo. É a única falha com botão (o resto da D-27 e da D-28 segue sem).
  8. **Recusa pela API:** aparece o `reason` com `role="alert"`, sem botão (tentar de novo daria a mesma recusa).
  9. A falha sorteada de `?falhas=1` vale para o desfazer, que é uma alteração (D-29).
- **Motivo:** tratar o desfazer como operação separada mantém a D-07 intacta e testável como está, e deixa a exceção num lugar só. Guardar o status anterior na API, e não confiar no que a tela manda, é o que impede usar o desfazer para burlar a regra. Não ser otimista evita a consulta reaparecer na lista filtrada e sumir de novo numa falha, e deixa a falha com um texto simples ("continua Cancelada"). Manter o botão na falha é necessário porque, sem ele, uma falha simulada tornaria o engano definitivo.
- **Consequências que aceitamos:**
  - O desfazer não confere conflito de horário (D-26). Na mesma tela isso não acontece: só uma remarcação poderia ocupar o horário liberado, e qualquer remarcação salva troca o aviso e tira o botão. Entre abas ou usuários diferentes ficaria possível, mas não há concorrência no escopo.
  - A anotação da API fake vive só na memória e some ao recarregar, junto com o aviso.
- **Impacto no código:** função pura nova em `lib/appointment-rules.ts`; método novo na `AgendaApi` e na API fake, com a anotação por id preenchida no caminho de `cancel`; no hook, um caminho de "espera a resposta" como o de remarcar (`applyAndWait`), com o mesmo controle de pendentes; textos novos em `lib/action-feedback.ts`.
- **Impacto nos testes:** CA-165 a CA-167, CA-170 a CA-172, CA-176 e CA-177 (história 05).

## D-36. Foco e teclado do botão "Desfazer"

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Não rouba o foco**, como na D-32, item 1: quando o aviso aparece, o foco fica onde a D-19 e a D-27 deixaram.
  2. **Ordem do Tab** e **anúncio**: os da D-32, itens 2 e 4 (depois da busca, antes do card; a região `role="status"` só com o texto, o botão fora dela). Na falha, o mesmo vale para a região `role="alert"`.
  3. **Nome acessível:** texto visível "Desfazer" e nome "Desfazer cancelamento de {paciente}" (começa pelo texto visível, WCAG 2.5.3). Salvando: texto visível "Desfazendo…" e nome "Desfazendo cancelamento de {paciente}".
  4. **Depois do sucesso:** o botão some. Se o foco estava nele (ou se perdeu), vai para o ⋯ da consulta que voltou, se ela está na lista; senão, para o título do card do dia. Se a recepção já tinha ido para outro lugar, o foco não se move (D-27, item 7).
  5. **Depois da falha simulada:** o botão continua (D-35, item 7) e o foco fica nele. **Depois da recusa:** o botão some e o foco segue o item 4 (a consulta continua Cancelada; ⋯ dela se está na lista, senão título).
  6. **Sem atalho de teclado.** Ctrl+Z (ou Cmd+Z) já desfaz a digitação no campo de busca e ninguém descobre um atalho que não está escrito na tela; uma tecla solta esbarraria na WCAG 2.1.4. O botão fica a um Tab da busca, o que basta.
- **Motivo:** o mesmo da D-32 para não puxar o foco. Mandar o foco para a consulta que voltou responde "onde ela está?" e é de onde a recepção continua; manter o foco no botão na falha deixa tentar de novo com um Enter.
- **Impacto no código:** o cálculo do foco depois do desfazer reaproveita `findMenuButton` e o título do card; a falha precisa manter o mesmo botão (mesmo `data-notice-action`) para devolver o foco a ele.
- **Impacto nos testes:** CA-163 a CA-165 e CA-170 a CA-172 (história 05).

## D-37. Os cinco atalhos de teclado e o que cada um faz

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:**
  1. **← e →** fazem exatamente o que os botões "Semana anterior" e "Próxima semana" fazem, e **T** faz o que o botão "Hoje" faz: a mesma troca (`changeWeek`) com o mesmo relógio da tela. Vale tudo da D-14, item 3 (o dia vira a segunda da nova semana, ou hoje se for a semana atual; profissional, status e busca continuam), da D-14, item 6 (cada troca cria uma entrada no histórico) e da D-29 (`falhas` continua na URL). Uma troca pedida antes de a anterior chegar à tela parte da anterior (← ← rápido anda duas semanas), e o mesmo vale para dia, filtro e busca mudados logo depois de uma troca (ficam na semana nova). O aviso da ação some como no clique (CA-109, D-34, item 3). Se o botão mudar um dia, o atalho muda junto.
  2. **"Hoje" do T** é a data de hoje em São Paulo pelo relógio da tela, o mesmo que o botão "Hoje" e o destaque "HOJE" da faixa usam (D-05), seja qual for o fuso do navegador. T vale minúsculo e maiúsculo (Shift ou Caps Lock).
  3. **/** leva o foco para o campo "Buscar paciente" sem escrever a barra (a tecla é consumida), com ou sem Shift: em vários layouts a própria barra pede Shift (alemão, francês, espanhol e PT-PT). O texto que já estava no campo continua, o cursor fica no fim e nada fica selecionado; a busca, a URL e o aviso não mudam.
  4. **?** abre o painel de ajuda (D-41). Só o caractere "?" abre a ajuda: uma tecla informada como "/" é sempre a busca, mesmo com Shift.
  5. As teclas são reconhecidas pelo caractere que produzem (`event.key`), não pela posição física (`event.code`) nem pelo Shift, para funcionar igual em ABNT2, US e outros layouts. No ABNT2 e no US, ? é Shift + a tecla da barra; no alemão, / é Shift + 7 e ? é Shift + ß.
  6. Quando um atalho vale, a página chama `preventDefault` (a seta não rola nada, a barra não é escrita, a Busca rápida do Firefox não abre). Quando não vale (D-38, D-39), não chama.
  7. Não há outros atalhos: nada para as ações do menu, para dia anterior e seguinte, nem para o "Desfazer" (a D-36, item 6, continua valendo).
- **Motivo:** quem usa a agenda o dia todo troca de semana e procura paciente o tempo inteiro, e os botões ficam longe da lista. Fazer o atalho chamar a mesma troca dos botões garante que não exista um segundo comportamento para testar e manter (URL, histórico, aviso e foco ficam iguais). As letras e símbolos escolhidos são os de costume em aplicações web (/ para buscar, ? para ajuda). Reconhecer pelo caractere evita que ? e / falhem no ABNT2.
- **Impacto no código:** um único ouvinte de `keydown` na tela da agenda. A tradução de tecla, modificadores e contexto em atalho é uma função pura em `lib/` (nome a cargo do planejamento, sugestão: `shortcutFromKey` em `lib/keyboard-shortcuts.ts`); a tela só resolve o contexto (D-38) e chama as mesmas funções dos botões e o `focus()` do campo de busca. Até os `params` novos chegarem da URL, a tela guarda a mudança pedida e parte dela (`PendingParamsChange` em `AgendaScreen`).
- **Consequência que aceitamos:** trocas mais rápidas do que a URL consegue aplicar andam todas as semanas, mas viram uma entrada só no histórico. O `router.push` do Next aplica a URL numa transição e grava a entrada quando ela termina; dois `push` na mesma transição (← ← rápido, duplo clique em ›) gravam uma entrada só, com a última semana. Trocar o `router.push` por `window.history.pushState` (que o Next integra ao router) grava uma entrada por troca, mas a URL passa a mudar antes de a tela desenhar a semana nova, e o E2E `e2e/home.spec.ts` ("Próxima semana" grava a semana na URL) lê a semana logo depois da URL e fica instável; fica para quando esse teste puder esperar a tela.
- **Impacto nos testes:** CA-178 a CA-183 e CA-191 (história 05).

## D-38. Onde os atalhos não valem

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:** nenhum atalho vale, e a tecla faz o que faria sem eles, nestes casos:
  1. **Foco num campo de texto ou de escolha:** `input` de qualquer tipo, `textarea`, `select`, elemento editável (`contenteditable`) e elementos com papel `textbox`, `combobox`, `listbox`, `spinbutton` ou `slider`. Assim T, / e ? são escritos na busca e as setas andam o cursor.
  2. **Menu ⋯ aberto:** existe na página um botão com `aria-haspopup="menu"` e `aria-expanded="true"`, esteja o foco onde estiver. As teclas do menu (D-21) continuam iguais, e ← e → não fazem nada dentro dele.
  3. **Diálogo aberto:** qualquer `<dialog>` aberto (cancelar, remarcar ou a própria ajuda). Esc continua com o diálogo.
  4. **Ctrl, Alt ou Meta (Cmd) pressionados:** nenhum atalho vale, para não tirar atalhos do navegador e do sistema (Alt+← e Cmd+← voltam a página, Ctrl+T e Cmd+T abrem aba, Ctrl+Option é o VoiceOver). Exceção: AltGr (`getModifierState('AltGraph')`), que em alguns layouts é o jeito de digitar / (ABNT2 no Windows: AltGr+Q). **Shift** vale em T, / e ?, porque faz parte do caractere, e não vale em ← e →, porque Shift+seta seleciona texto.
  5. **Setas com o foco na faixa de dias** (grupo "Dias da semana"): ← e → não trocam de semana; T, / e ? valem. Hoje a faixa não usa setas (é um grupo de botões navegado por Tab, `docs/design/agenda.md`), mas no celular ela rola na horizontal e o navegador pode rolá-la com as setas. A exceção também deixa as setas livres caso a faixa passe a ter navegação por setas entre os dias.
  6. **Tecla segurada** (`repeat`), **composição de texto** (`isComposing`, tecla morta ou IME) e **evento já tratado** por outro componente (`defaultPrevented`). Segurar → troca uma semana só, em vez de criar dezenas de entradas no histórico e de buscas na API.
- **Motivo:** o atalho de uma tecla só é seguro quando nunca disputa a tecla com quem está digitando ou usando um controle que já tem teclado próprio (menu, diálogo, seletor). Conferir o menu e o diálogo pela página, e não só pelo foco, cobre o instante em que o foco ainda não chegou neles. A lista de papéis cobre os controles nativos de hoje e os que a tela pode ganhar, sem depender de qual elemento recebeu o evento. ← e → não são teclas de caractere e não entram na WCAG 2.1.4, mas a regra dos modificadores evita brigar com Voltar do navegador.
- **Consequência que aceitamos:** com o foco no ⋯ de uma consulta (fechado), ← e → trocam de semana. O ⋯ só usa seta para cima e para baixo (D-21), então não há conflito, mas a linha some e o foco segue a D-40.
- **Impacto no código:** o contexto (campo, menu aberto, diálogo aberto, faixa de dias, desligado) é resolvido na tela a partir do alvo do evento e do documento, e entra como dado na função pura da D-37.
- **Impacto nos testes:** CA-184 a CA-188 (história 05).

## D-39. WCAG 2.1.4: um controle para desligar os atalhos, lembrado no navegador

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:**
  1. Os atalhos vêm **ligados** por padrão.
  2. O painel de ajuda (D-41) tem a caixa de seleção **"Usar atalhos de teclado"**. Desmarcar desliga os cinco atalhos na hora, inclusive ← e →; marcar religa na hora, sem recarregar.
  3. A escolha fica no `localStorage` do navegador, na chave `agenda:atalhos`, com o valor `desligados`. Ligado = sem a chave. Ela é lida quando a tela abre. Se o `localStorage` não estiver disponível ou der erro, os atalhos ficam ligados e a escolha dura até recarregar, sem mensagem de erro.
  4. Desligados, o botão "?" do cabeçalho continua abrindo o painel, que é o caminho para religar.
  5. **Leitores de tela:** no modo de navegação do NVDA, do JAWS e do Narrador, e com a navegação rápida do VoiceOver, letras e setas ficam com o leitor e não chegam à página, então não há conflito; quem usa leitor abre a ajuda pelo botão. Os comandos do leitor com modificador (Insert, Caps Lock, Ctrl+Option) não chegam à página ou caem na D-38, item 4. Onde as teclas chegam à página (modo de foco), o desligar resolve.
  6. **Navegador:** com os atalhos ligados, / fora de um campo foca a busca da agenda em vez de abrir a Busca rápida do Firefox; desligados, o Firefox volta ao normal. Ctrl+F e Cmd+F não mudam. ← e → não tiram nada da página, que nunca rola na horizontal (D-30); com a navegação por cursor (F7) ligada, as setas trocariam de semana, e o desligar resolve.
- **Motivo:** a WCAG 2.1.4 pede que um atalho de uma tecla de caractere (T, / e ?) possa ser desligado, remapeado ou valha só com o foco no componente. Só "não valer em campos" (D-38) protege quem digita, mas não quem usa comando de voz (uma palavra ditada fora de um campo vira uma sequência de teclas, e um "t" troca a semana) nem quem usa leitor de tela em modo de foco. Remapear pede uma tela de escolha de teclas e muitos testes. "Só com o foco no componente" contradiz a issue, que pede atalhos globais. Um controle de desligar é o menor caminho que atende a regra; guardar a escolha evita obrigar a pessoa a desligar a cada visita. Desligar também as setas, que a 2.1.4 não exige, deixa um controle só e uma frase só para explicar.
- **Consequências que aceitamos:** a escolha vale por navegador, não por pessoa (não há login), e uma aba já aberta só percebe a mudança feita em outra aba depois de recarregar.
- **Impacto no código:** leitura e gravação da preferência isoladas (com `try`), em `lib/` ou num hook pequeno; nenhuma outra parte lê o `localStorage`.
- **Impacto nos testes:** CA-195 e CA-196 (história 05).

## D-40. Foco e anúncio depois de cada atalho

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:**
  1. **←, → e T:** o foco não se move, como no clique dos botões. Se o elemento com foco deixou de existir com a troca (o ⋯ de uma consulta que não está na nova lista, o botão do aviso que sumiu, "Limpar filtros"), o foco vai para o título do card do dia, o mesmo destino da D-19 com lista vazia. Se o foco estava no corpo da página, continua lá.
  2. **Anúncio:** a região `aria-live="polite"` que a tela já tem anuncia o resultado, igual ao clique nos botões (por exemplo "Nenhuma consulta em segunda, 21 de dezembro"). Nenhuma região nova, nenhum `role="alert"`. Se nada muda (T com hoje já selecionado), nada novo é anunciado.
  3. **/:** o foco no campo já é anunciado pelo leitor de tela ("Buscar paciente", campo de pesquisa). Nada a mais.
  4. **?:** o foco ao abrir e ao fechar o painel está na D-41.
- **Motivo:** o atalho é a mesma troca dos botões, então o anúncio também deve ser o mesmo; a região atual já diz o dia e a quantidade de consultas, que é o que importa depois de trocar de semana. Levar o foco para o título quando ele se perde segue a regra que a tela já usa e evita que quem usa teclado volte ao topo da página.
- **Impacto no código:** depois da troca, conferir se o elemento com foco ainda está na página (como a volta atrás da D-27, item 7) e, se não estiver, focar o título do card.
- **Impacto nos testes:** CA-189 e CA-190 (história 05).

## D-41. Painel de ajuda (?) e botão "?"

- **Data:** 2026-12-21
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Botão visível:** "?", quadrado como ‹ e ›, logo depois do intervalo de datas, no cabeçalho da agenda, logo depois do grupo ‹ Hoje › na ordem do Tab e antes da faixa de dias, em todas as larguras (44×44 px no celular, D-30). Nome acessível "Atalhos de teclado" e dica (`title`) com o mesmo texto, para quem usa mouse; o "?" é um símbolo, como ‹ e ›, e não um rótulo de texto para a WCAG 2.5.3. Tem `aria-haspopup="dialog"`. O intervalo de datas tem a altura dos botões, para ficar alinhado com ‹ Hoje › e "?". Clique, Enter ou Espaço abrem o painel, com os atalhos ligados ou desligados.
  2. **Casco:** o painel usa o `ModalDialog` da D-22, sem mudanças nele: foco preso, resto da página inerte, Esc e clique no fundo fecham, regras de celular da D-30.
  3. **Conteúdo, nesta ordem:**
     - título (`h2`, nome do diálogo): "Atalhos de teclado";
     - descrição do diálogo: "Valem fora dos campos de texto e de escolha, com o menu ⋯ e os diálogos fechados.";
     - lista de descrição (`dl`), cada tecla em `<kbd>`: ← "Semana anterior", → "Próxima semana", T "Ir para hoje", / "Buscar paciente", ? "Abrir esta ajuda". Nas setas, o símbolo fica escondido do leitor de tela, que lê "Seta para a esquerda" e "Seta para a direita";
     - caixa de seleção "Usar atalhos de teclado" (D-39), com a dica "Desligue se as teclas atrapalham o leitor de tela, o comando de voz ou outro programa. A escolha fica salva neste navegador." ligada por `aria-describedby`;
     - botão "Fechar".
  4. **Foco ao abrir:** no botão "Fechar", o controle que não muda nada (um Enter por reflexo só fecha). Tab dá a volta entre a caixa de seleção e "Fechar".
  5. **Fechar:** "Fechar", Esc ou clique no fundo. Mudar a caixa de seleção não fecha. O foco volta para o elemento que tinha o foco antes de abrir, se ele ainda está na página e não era o corpo da página; senão, vai para o botão "?".
  6. Com o painel aberto, nenhum atalho vale (D-38, item 3), e ? não abre um segundo painel.
  7. Sem botão "×", sem ícones e sem tabela: a lista de descrição é a estrutura que o leitor de tela lê como "termo e definição", sem cabeçalhos de coluna para anunciar.
- **Motivo:** ninguém descobre um atalho que não está escrito na tela; o botão resolve isso para quem não conhece o ?, e é o único caminho para religar os atalhos depois de desligados. Reaproveitar o `ModalDialog` traz de graça o foco preso, o Esc e o celular já testados. Pôr o foco inicial em "Fechar", e não na caixa, evita desligar os atalhos com um Espaço por engano. Devolver o foco a quem estava com ele é o padrão do WAI-ARIA para diálogos.
- **Consequência que aceitamos:** o botão aparece também no celular, onde quase ninguém tem teclado físico; sem ele, quem desligasse os atalhos num tablet com teclado não teria como religar.
- **Impacto no código:** um componente novo do painel sobre o `ModalDialog` e um botão no cabeçalho; o fechar devolve o foco depois que o diálogo sai da tela, como os outros diálogos (a página fica inerte enquanto ele está aberto).
- **Impacto nos testes:** CA-183 e CA-192 a CA-194 (história 05).

## D-42. Nova consulta: o que ela cria e o que fica de fora

- **Data:** 2026-12-22
- **Situação:** Pendente de aval
- **Decisão:**
  1. O botão "Nova consulta" (D-48) abre um modal com quatro campos, nesta ordem: Paciente, Profissional, Data e Horário. Não há campo de duração, de telefone nem de status.
  2. **Duração:** 30 minutos, sempre. É o passo da lista de horários (`SLOT_MINUTES`, D-24) e a menor duração do seed. A "duração padrão da agenda" da issue #31 vira uma constante ao lado de `SLOT_MINUTES` em `lib/clinic-hours.ts` (nome sugerido `DEFAULT_APPOINTMENT_MINUTES`). A lista de horários do modal é `availableStartTimes(30)`: de 08:00 a 17:30, 20 opções (D-24, item 2). O modal mostra a duração na descrição (D-45).
  3. **Status:** a consulta nasce "Aguardando confirmação" (`awaiting_confirmation`), seja qual for o dia escolhido.
  4. **Id:** gerado pela API, nunca pela tela. A API fake usa `nova-001`, `nova-002` e assim por diante, em sequência por instância da API, pulando um id que já exista. Enquanto a API não responde, a tela usa um id provisório só dela (D-46).
  5. **Telefone:** `patientPhone` fica `""`. O tipo `Appointment` não muda; a tela não mostra telefone em lugar nenhum.
  6. **Menu ⋯:** a consulta criada segue as mesmas regras de qualquer outra (D-07, D-08). No futuro e Aguardando, Confirmar, Remarcar e Cancelar ficam habilitadas e Realizada e Não compareceu desabilitadas (D-07, linha 1). Cancelar oferece o "Desfazer" (D-34, D-35) e Remarcar abre o modal da D-23. Enquanto a criação salva, o ⋯ dela fica com `aria-disabled="true"` (D-27, item 9).
  7. **Fora do escopo:** backend real (a API continua fake e em memória, e a consulta criada some ao recarregar a página, como qualquer outra mudança), cadastro de paciente, login, escolher a duração, encaixe (D-26), consulta recorrente, avisar o paciente (SMS, e-mail) e atalho de teclado (D-48, item 6).
- **Motivo:** são os campos que a issue #31 pede, e cada um a mais seria mais um erro para validar e testar. Uma duração fixa evita um quinto campo e uma lista de horários que muda conforme a duração; 30 minutos cabe em todos os horários da lista e é a duração mais comum do seed. Nascer "Aguardando confirmação" é o mesmo raciocínio da D-02: o paciente ainda não confirmou nada. O id vem da API porque é ela quem guarda as consultas; a tela não tem como garantir um id único.
- **Impacto no código:** `AgendaApi.createAppointment(input, now)` (nome da issue #33), com a mesma espera, a mesma falha sorteada e o mesmo `failOnlyOnChanges` das outras alterações (D-29). Devolve a consulta criada; `listAppointments` passa a trazê-la na semana dela.
- **Impacto nos testes:** CA-200, CA-210, CA-211 e CA-223 (história 05).

## D-43. Paciente em texto livre, com regras de nome

- **Data:** 2026-12-22
- **Situação:** Pendente de aval
- **Decisão:**
  1. "Paciente" é um campo de texto livre (`input type="text"`, `autocomplete="off"`), sem lista e sem sugestões.
  2. **Normalização:** ao criar, tira os espaços das pontas e junta espaços seguidos num só. Maiúsculas e acentos ficam como foram digitados. O nome normalizado é o que vai para a API, para a lista, para a busca (D-16) e para os avisos.
  3. **Validação**, abaixo do campo Paciente (forma da D-45):
     - Vazio ou só com espaços: "Informe o nome do paciente."
     - Mais de 80 caracteres depois de normalizar (contados como caracteres, não bytes): "O nome do paciente pode ter no máximo 80 caracteres."
  4. O campo **não** tem `maxlength`. Assim, colar um nome longo não corta o texto em silêncio, e a mensagem diz o limite.
  5. Nenhuma outra regra: números e pontuação são aceitos, e o nome repetido não é conferido (o mesmo paciente pode ter várias consultas).
  6. A API fake normaliza e confere de novo, com as mesmas mensagens e o campo Paciente.
- **Motivo:** não existe cadastro de paciente (fora do escopo, README). Uma lista com os 20 nomes do seed não deixaria marcar nenhum paciente novo, que é justamente o caso comum de uma consulta marcada por telefone, e esses nomes são só exemplo. Sugestões ao digitar (combobox com autocompletar) trariam o padrão de combobox do WAI-ARIA, com teclado, anúncio e testes próprios, para um ganho pequeno. 80 caracteres cobrem nomes completos longos e deixam a linha legível a 320 px; o limite evita colar um texto qualquer no campo.
- **Consequência que aceitamos:** o mesmo paciente pode aparecer com grafias diferentes. A busca (D-16) já ignora acento e maiúscula, o que reduz o problema.
- **Impacto no código:** normalização e validação do nome na função pura da D-45, usada pelo modal e pela API fake.
- **Impacto nos testes:** CA-204, CA-222 e CA-223 (história 05).

## D-44. Profissional e valores iniciais de data e horário

- **Data:** 2026-12-22
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Profissional:** um `select` com os profissionais de `listProfessionals`, na ordem da API, com a primeira opção vazia "Escolha o profissional". Valor inicial: o profissional do filtro, se o filtro não for "Todos"; senão, a opção vazia. O modal nunca escolhe o primeiro da lista por conta própria.
  2. **Data inicial:** parte do dia selecionado na faixa. Se ele for antes de hoje (em São Paulo), parte de hoje. Se for hoje e não sobrar nenhum horário da lista com início depois de `now` (D-04: às 17:30 em ponto, o horário de 17:30 já não serve), passa para amanhã. Depois avança enquanto a clínica estiver fechada no dia (`isClinicClosed`, D-12). Exemplos com `agora` = sexta 18 dez 14:00: quarta 16 dá sexta 18; sábado 19 dá sábado 19; domingo 20 dá segunda 21; sexta 25 (Natal) dá sábado 26. Com `agora` = sexta 17:45 e a sexta selecionada, dá sábado 19.
  3. **Horário inicial:** sem escolha ("Escolha o horário").
  4. **Mínimo do campo Data:** hoje em São Paulo, como na D-23.
  5. **Relógio:** os valores iniciais usam o `now` da abertura do modal; a validação usa o `now` do clique em "Criar consulta" (D-08).
  6. Os valores iniciais saem de uma função pura em `lib/` (nome sugerido `initialNewAppointmentValues(selectedDay, professionalFilter, now)`).
- **Motivo:** o dia selecionado é o que a recepção está olhando, então é o palpite mais provável; pular passado e dia fechado evita abrir o modal já com um erro. No horário é diferente do remarcar: lá existe uma hora de referência (a da consulta, D-09), aqui não. 08:00 seria um palpite, e "o primeiro horário livre" de verdade pediria a agenda de todas as semanas na tela (D-26, item 4). Um horário salvo sem a recepção perceber é pior do que uma escolha a mais. O profissional vem vazio pelo mesmo motivo; quando há filtro, ele mostra a intenção da recepção.
- **Impacto no código:** a função da issue #33 usa `todayKey`, `availableStartTimes` e `isClinicClosed`, que já existem.
- **Impacto nos testes:** CA-200 a CA-202 (história 05).

## D-45. Validação da nova consulta: ordem, mensagens e onde aparecem

- **Data:** 2026-12-22
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Modal:** título "Nova consulta" e descrição do diálogo "A consulta nasce como Aguardando confirmação e dura 30 minutos.". Campos "Paciente", "Profissional", "Data" e "Horário" (rótulos visíveis). Botões "Voltar" e "Criar consulta".
  2. **Ao clicar em "Criar consulta"** (ou apertar Enter num campo), a tela confere nesta ordem e mostra só o primeiro erro, como na D-23, item 4: texto abaixo do campo, com "!" além da cor, `aria-invalid="true"` e `aria-describedby` apontando para o texto, e o foco vai para o campo. O leitor de tela anuncia o nome do campo, o estado inválido e a mensagem quando o foco chega nele; não há região viva a mais, para não anunciar duas vezes. A mensagem some quando o campo muda. O modal não fecha e nada é enviado.
     - Paciente vazio ou longo: textos da D-43 (Paciente).
     - Profissional vazio: "Escolha o profissional." (Profissional).
     - Data vazia ou inválida: "Escolha a data." (Data).
     - Horário vazio: "Escolha o horário." (Horário).
     - Passado: "Escolha uma data e um horário no futuro.", em Data se o dia é antes de hoje e em Horário se é hoje com início menor ou igual a `now` (D-04).
     - Domingo ou feriado: textos da D-25 (Data).
     - Fora do horário da clínica: "Horário fora do atendimento da clínica." (Horário). Só acontece sem passar pela lista do modal (D-24, item 5).
     - Conflito com o mesmo profissional: o texto da D-26, item 3, com o nome do profissional escolhido (Horário). Conta como conflito o que a D-26 diz nos itens 1 e 2: canceladas e outros profissionais não contam, e intervalos que só encostam não conflitam.
  3. A regra "mesma data e mesmo horário de agora" da D-23 não existe aqui.
  4. **Quem confere o conflito:** a tela confere, antes de fechar o modal, com as consultas que já tem da semana da data escolhida (no cache). Se essa semana não está no cache, a tela não confere conflito. A API confere sempre, com todas as consultas (D-26, item 4); a recusa dela segue a D-46.
  5. **Reuso:** data, horário, passado, dia fechado, horário de atendimento e conflito usam a mesma regra do remarcar. A parte de "horário válido" de `validateReschedule` vira uma função comum, que recebe duração, profissional e consultas; o remarcar acrescenta a regra "mesma data", e a nova consulta acrescenta Paciente e Profissional. A issue #33 pede a validação como função pura em `lib/`, usada pelo modal e pela API fake; nomes a cargo do planejamento. As mensagens comuns ficam num lugar só; "Escolha a data." é nova (no remarcar o texto continua "Escolha a nova data.").
  6. A recusa da API (`ActionRefusedError`) passa a poder indicar também os campos Paciente e Profissional, além de Data e Horário.
- **Motivo:** mesmas mensagens e mesma forma do remarcar deixam a tela previsível e reaproveitam o que já está testado. Conferir o conflito também na tela é por causa da D-46: o modal fecha na hora e, sem essa conferência, o caso mais comum (marcar na semana aberta num horário ocupado) viraria criar, aparecer, sumir e pedir para revisar. Com a semana no cache, a tela tem os dados certos para esse caso, e a API continua sendo a autoridade. O remarcar não muda agora (continua só na API, D-23 e CA-131), para não mexer em critério já entregue.
- **Impacto no código:** função pura de validação em `lib/` (issue #33), chamada pelo modal com as consultas da semana em cache e pela API fake com todas.
- **Impacto nos testes:** CA-204 a CA-209, CA-222 e CA-223 (história 05).

## D-46. Nova consulta otimista: enquanto salva, falha e recusa

- **Data:** 2026-12-22
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Na hora:** depois que a validação da D-45 passa, o modal fecha e a consulta entra no cache da semana dela, se essa semana estiver no cache, com id provisório e status "Aguardando confirmação". A lista, a ordem (D-15), os filtros (D-19, item 1) e a contagem da faixa (D-13) já a consideram. A linha mostra "Salvando…" e o ⋯ dela tem `aria-disabled="true"`. Antes de gravar, a busca em andamento daquela semana é cancelada, como na D-27.
  2. **Sucesso:** a versão que a API devolveu (com o id definitivo) toma o lugar da provisória, na mesma posição e sem tirar o foco da linha; "Salvando…" some e aparece o aviso da D-47.
  3. **Falha simulada:** a consulta provisória sai do cache (a lista e a contagem voltam como estavam) e aparece, com `role="alert"`, "Não foi possível criar a consulta de {paciente}. Nada foi salvo.". Na mesma caixa, fora da região `role="alert"`, fica o botão "Revisar" (nome acessível "Revisar consulta de {paciente}"), como o "Desfazer" na D-35, item 7.
  4. **Recusa da API** (`ActionRefusedError`, por exemplo conflito numa semana que a tela não tinha em cache): o mesmo do item 3, com o texto "A consulta de {paciente} não foi criada. Revise os dados." e o mesmo botão.
  5. **"Revisar"** abre o modal "Nova consulta" com os valores enviados (o nome já normalizado). Depois de uma falha, sem erro e com o foco em "Criar consulta". Depois de uma recusa com campo, com o erro da API naquele campo (como na D-45, item 2) e o foco nele. Recusa sem campo: o texto no topo do modal, com `role="alert"`, e o foco em "Criar consulta" (como na D-23, item 5). Fechar sem criar devolve o foco ao "Revisar", e o alerta continua. Criar de novo segue o item 1 e tira o alerta na hora.
  6. O modal **nunca reabre sozinho**.
  7. **Foco na falha e na recusa:** não se move (D-27, item 7). Se o elemento com foco deixou de existir (o ⋯ da linha provisória), o foco vai para o botão "Revisar".
  8. **Quanto tempo o "Revisar" fica:** o mesmo do alerta (D-19, item 3). Some quando a recepção troca de dia, de semana, de profissional, de status ou digita na busca, e quando a próxima mensagem substitui o alerta. Os valores guardados somem junto.
  9. A falha sorteada de `?falhas=1` vale para a criação, que é uma alteração (D-29).
  10. **Várias criações ao mesmo tempo:** permitidas. O botão "Nova consulta" continua disponível enquanto outra criação salva, e cada uma volta atrás sozinha, sem mexer nas outras (D-27, item 5).
- **Motivo:** a issue #34 pede a atualização otimista da D-27. Reabrir o modal sozinho na falha tiraria o foco de onde a recepção está sem ela pedir (WCAG 3.2.2); o botão "Revisar" deixa a escolha com ela e guarda os dados para não redigitar. O texto da falha diz o nome do paciente porque a linha sumiu e não há outro jeito de saber qual consulta falhou (a D-28 deixa o nome de fora só para seguir o texto do enunciado, que não existe para a criação). Na recusa, o motivo fica no campo e não no alerta, porque o texto de conflito ("neste dia") só faz sentido ao lado da data escolhida.
- **Consequência que aceitamos:** se a recepção trocar de dia antes de usar o "Revisar", perde o que digitou.
- **Impacto no código:** a mutação de criação insere e remove pela id provisória no cache da semana de destino; o alerta de falha guarda os valores enviados e, na recusa, o campo e a mensagem. Textos novos em `lib/action-feedback.ts`.
- **Impacto nos testes:** CA-210, CA-215 a CA-219 e CA-223 (história 05).

## D-47. Depois de criar: filtros, tela, aviso e foco

- **Data:** 2026-12-22
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Filtros valem:** se a consulta nova não passa pelo profissional, pelo status ou pela busca atuais, ela não aparece na lista (D-19, item 1), e os filtros não mudam sozinhos. A contagem da faixa segue a D-13: sobe no dia dela quando o filtro de profissional deixa, mesmo que o filtro de status ou a busca a escondam da lista.
  2. **Tela:** não navega sozinha para o dia ou a semana da consulta nova, como no remarcar (D-23, item 5).
  3. **Foco ao fechar o modal com a criação:** vai para o ⋯ da linha nova, se ela aparece na lista; senão, para o botão "Nova consulta". Se o modal foi aberto pelo "Revisar" e a consulta não aparece na lista, também vai para "Nova consulta" (o "Revisar" some, D-46, item 5).
  4. **Aviso de sucesso**, na região `role="status"` da D-19 e só quando a API confirma: "Consulta de {paciente} criada para {dia da semana}, {dia} {mês}, {hora}." (formato da D-17, por exemplo "Consulta de Lia Exemplo criada para sex, 18 dez, 16:30."). O aviso não move o foco (D-32, item 1).
  5. **"Ver consulta":** se, quando o aviso aparece, a consulta não está na lista que está na tela (é de outro dia, de outra semana ou está escondida por filtro), o aviso ganha o botão "Ver consulta" (nome acessível "Ver consulta de {paciente}"), fora da região `role="status"` e na ordem do Tab da D-32, itens 2 a 4. Se a consulta está na lista, o aviso não tem botão.
  6. **O que "Ver consulta" faz:** leva à semana e ao dia da consulta e volta ao padrão só os filtros que a escondem (profissional, status, busca), mantendo os outros. É uma entrada no histórico (D-14, item 6). O aviso some, como em qualquer troca de dia (D-19, item 3), a região `aria-live` anuncia o dia como na D-40, item 2, e, quando a lista carrega, o foco vai para o ⋯ da consulta.
- **Motivo:** seguir a D-19 e a D-23 mantém uma regra só para "a consulta mudou de lugar": os filtros são escolha da recepção, e navegar sozinha a tiraria do dia que ela estava tratando. Como a consulta pode não aparecer, o aviso diz para quando ela foi marcada, e o "Ver consulta" é o mínimo para chegar nela com um clique, sem trocar filtro à mão. Mostrar o botão só quando ela está fora da tela evita um controle a mais no caso comum.
- **Impacto no código:** o aviso de sucesso passa a aceitar a ação `view` (ao lado de `reschedule` e `undo` em `NoticeShortcut`), com o id e o início da consulta. A troca de tela reaproveita `change` da URL (D-14).
- **Impacto nos testes:** CA-210 e CA-212 a CA-214 (história 05).

## D-48. Botão "Nova consulta" no cabeçalho

- **Data:** 2026-12-22
- **Situação:** Pendente de aval
- **Decisão:**
  1. **Ordem:** último item do cabeçalho, depois do botão "?" no DOM e na ordem do Tab: ‹, Hoje, ›, "?", "Nova consulta" e, depois, a faixa de dias.
  2. **Nome e papel:** texto visível e nome acessível "Nova consulta" (o mesmo texto, WCAG 2.5.3), sem ícone, com `aria-haspopup="dialog"`. Estilo de botão principal (`primaryButtonClass`); é o único botão principal da tela fora dos diálogos.
  3. **Desktop** (760 px ou mais): na mesma linha de ‹ Hoje ›, do intervalo de datas e do "?", à direita, com a mesma altura. Os controles ficam num bloco só: quando não cabem ao lado do título (de 760 a cerca de 1000 px), descem juntos para a linha de baixo, alinhados à direita, e nunca se separam.
  4. **Celular** (menos de 760 px, D-30): linha própria, largura toda e pelo menos 44 px de altura, logo abaixo da linha do intervalo de datas. Linhas, de cima para baixo: título; ‹ Hoje › e "?"; intervalo; "Nova consulta". O intervalo não recebe foco, então a ordem visual e a do Tab continuam iguais. A 320 px nada rola na horizontal.
  5. **Antes de os profissionais carregarem** (ou se a carga falhou), o botão fica com `aria-disabled="true"`, continua focável e não abre o modal.
  6. **Atalhos:** nenhum atalho novo. Com o modal aberto valem as regras gerais: nenhum atalho vale (D-38, item 3), e T, / e ? digitados em Paciente são texto (D-38, item 1). O painel de ajuda (D-41) não muda.
- **Motivo:** no fim do cabeçalho, o botão fica onde se procura a ação principal de uma tela e não se mete entre ‹ Hoje › e o "?", que andam juntos. A 320 px não cabem ‹ Hoje ›, "?" e um botão com texto na mesma linha, e um ícone sozinho ("+") pediria um nome que não aparece; uma linha própria resolve sem esconder o texto. Abrir sem a lista de profissionais daria um campo obrigatório sem opções. Um atalho novo pediria mais uma tecla na ajuda e mais um caso na WCAG 2.1.4, sem ganho claro: o botão fica a um Tab do "?".
- **Impacto no código:** um botão no cabeçalho de `AgendaScreen`, depois do "?". Os testes que contam Tabs desde o topo (`e2e/teclado.spec.ts`) precisam de um Tab a mais.
- **Impacto nos testes:** CA-199, CA-220, CA-221 e CA-224 (história 05).
