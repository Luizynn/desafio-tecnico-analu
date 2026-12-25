# Decisões de produto

Este arquivo guarda as decisões sobre o que o enunciado (`desafios/agenda-dragndrop.md`, "Agenda com drag n drop") não diz. Até 2026-12-22 o enunciado se chamava `desafios/agenda-dropdown.md`; a versão nova é igual, mais o entregável "drag n drop se possivel com um calendario" (D-61 a D-67).
Cada decisão tem data, o que foi decidido, o motivo e o que muda no código e nos testes.

Situação de cada decisão:

- **Aprovada**: revista e aprovada. As D-01 a D-03 e a D-12 já estavam no plano de entrega; as D-04 a D-60 foram aprovadas em 2026-12-22 as D-61 a D-67 (arrastar e soltar, história 06) em 2026-12-23 e as D-68 a D-90 (grade de horários e front ligado à API, histórias 07 e 08) em 2026-12-25.
- **Substituída**: deixou de valer porque uma decisão mais nova tomou o lugar dela (indicada na própria decisão). O texto fica para histórico.
- **Pendente de aval**: escrita, mas ainda sem a aprovação da dona do projeto. Nenhuma está assim hoje.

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
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** `isPast(appointment, now)` é verdadeiro quando `start <= now`. Quando `start === now`, a consulta já passou.
- **Motivo:**
  1. Começou é o mesmo que já passou: no minuto marcado o paciente já devia estar na clínica, então pedir confirmação não faz mais sentido.
  2. Não fica nenhum instante sem ação. Se a igualdade contasse como futuro, no instante exato do início o menu ainda mostraria "Confirmar" e esconderia "Realizada" e "Não compareceu", que é justamente o que a recepção precisa nessa hora.
  3. Uma regra só (`<=`) é fácil de testar e de explicar.
- **Impacto no código:** uma única função `isPast(appointment, now)` com `<=`. `getAvailableActions` e `applyAction` usam essa função, e nenhuma outra parte faz a própria comparação.
- **Impacto nos testes:** três casos de fronteira com `now` fixo: início 1 ms antes (passou), início igual (passou) e início 1 ms depois (não passou).

## D-05. A semana da clínica vai de segunda a domingo

- **Data:** 2026-12-18
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
- **Decisão:**
  1. Status resultante de cada ação: `confirm` vira `confirmed`. `cancel` vira `cancelled`. `mark_completed` vira `completed`. `mark_no_show` vira `no_show`. `reschedule` segue a D-02.
  2. O domínio confere a regra outra vez antes de aplicar a ação, usando o `now` do momento do clique. Se a ação não estiver habilitada (porque a tela ficou desatualizada ou o horário passou com o menu aberto), a consulta não muda e a função devolve um erro que a interface pode mostrar.
  3. A interface calcula `now` quando o menu abre, e não só quando a página carrega. Assim, uma tela que ficou aberta por horas mostra as ações certas.
- **Motivo:** o status de uma consulta pode mudar só porque o tempo passou (por exemplo, "Confirmar" deixa de valer no horário de início). Conferir de novo no domínio evita uma mudança que a regra proíbe, e deixa a regra isolada da interface, que é um dos pontos avaliados.
- **Impacto no código:** a função `applyAction(appointment, action, now, newStart?)` devolve `{ ok: true, appointment }` ou `{ ok: false, reason }`.
- **Impacto nos testes:** um teste para cada ação no caminho feliz, mais pelo menos um caso de rejeição (por exemplo, `confirm` com `now` igual ao início, que a D-04 trata como já passou).

## D-09. A nova data de uma remarcação precisa estar no futuro

- **Data:** 2026-12-18
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** `applyAction(appointment, "reschedule", now, newStart)` só aceita `newStart > now`. Se a nova data for no passado ou igual a `now`, ou se `newStart` não for informado, a função devolve `ok: false` e a consulta não muda. Enquanto o modal (bônus) não existir, escolher Remarcar aplica direto uma data sugerida: a mesma hora, 7 dias depois do início atual. Se essa data também já tiver passado, usa a mesma hora 7 dias depois de hoje (em São Paulo). Quando o modal existir, ele mostra essa sugestão como valor inicial e o usuário escolhe a data final.
- **Motivo:** remarcar para o passado criaria uma consulta "Aguardando confirmação" que já passou, o que não faz sentido. E o enunciado obriga Remarcar a mudar o status antes de o modal existir. Por isso precisamos de uma sugestão automática que não atrase a entrega do menu.
- **Impacto no código:** validação dentro de `applyAction`, no caminho de `reschedule`. A sugestão de data fica numa função pura separada, `suggestRescheduleDate(appointment, now)`, que devolve um `Date`.
- **Impacto nos testes:** remarcar para o passado e para `now` dá erro. Remarcar para o futuro dá certo. A sugestão é testada com consulta no futuro e com consulta já passada.

## D-10. O mock só gera consultas futuras Aguardando, Confirmadas ou Canceladas

- **Data:** 2026-12-18
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** os dados mockados só têm consultas no futuro com status `awaiting_confirmation`, `confirmed` ou `cancelled`. Não existem no mock consultas futuras `completed` (Realizada) ou `no_show` (Não compareceu). No passado, o mock pode ter qualquer um dos 5 status. Esta decisão substitui o critério da issue #4 que pedia "cada status em passado e futuro".
- **Motivo:** uma consulta que ainda não aconteceu não pode ter sido realizada nem ter tido falta. Mostrar isso na agenda confundiria quem avalia a tela e pareceria um erro do produto. As duas combinações continuam cobertas pela regra: os testes de unidade da tabela D-07 (linhas 3 e 5) conferem que, se elas chegarem de uma API, o menu se comporta certo.
- **Impacto no código:** o gerador do mock só sorteia esses 3 status para consultas com início depois do `now` usado na geração.
- **Impacto nos testes:** um teste do mock confere que nenhuma consulta futura tem status `completed` ou `no_show`, e que cada um dos 5 status aparece pelo menos uma vez no passado. As linhas 3 e 5 da D-07 seguem nos testes de unidade de `getAvailableActions`.

## D-11. Data inválida nunca derruba a tela

- **Data:** 2026-12-18
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22). Ampliada pela D-49 (parâmetro `visao`, 2026-12-22); nada do que está aqui muda.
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
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** a lista do dia é ordenada pelo horário de início. Em empate, pelo nome do paciente (ordem alfabética em português, sem diferenciar acento e maiúscula), e depois pelo id, para a ordem ser sempre a mesma. Consultas canceladas **aparecem** na lista, com hora e nome riscados e a pílula "Cancelada". Elas só somem quando o filtro de status as exclui (qualquer status diferente de "Todos" e de "Canceladas").
- **Motivo:** a recepção precisa saber que o horário foi cancelado (por exemplo, para encaixar outro paciente ou responder uma ligação). Esconder daria a impressão de horário livre sem explicação. O desempate deixa a tela e os testes previsíveis.
- **Impacto no código:** ordenação numa função pura (por exemplo `sortAppointments`), usando `Date.parse(start)` e `localeCompare(..., 'pt-BR', { sensitivity: 'base' })`. O estilo riscado segue `docs/design/agenda.md`.
- **Impacto nos testes:** CA-51 a CA-53 e CA-56 (história 02).

## D-16. Como a busca compara o nome do paciente

- **Data:** 2026-12-19
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22). Substitui a D-18.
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
- **Situação:** Aprovada (2026-12-22). Substitui a D-17. O item 5 foi substituído pela D-60 (remarcar otimista, 2026-12-22), e o item 4 ganhou a conferência do conflito na tela (D-60, item 1).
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22). Substitui os itens 1 e 2 da D-20; o item 3 dela continua aqui (item 6).
- **Decisão:**
  1. Vale para Confirmar, Cancelar (depois do "Cancelar consulta" da D-22), Realizada e Não compareceu. Remarcar também é otimista, com as regras da D-60.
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
- **Situação:** Aprovada (2026-12-22). Substitui o texto do item 2 da D-20.
- **Decisão:**
  1. Volta atrás (D-27): "Não foi possível {verbo}. A consulta voltou para {status anterior}.", seguindo ao pé da letra o modelo do enunciado.
     - {verbo}: confirmar, cancelar, marcar como realizada, marcar como não compareceu.
     - {status anterior}, em forma curta como no enunciado: Aguardando (`awaiting_confirmation`), Confirmada (`confirmed`), Não compareceu (`no_show`). Pela D-07, só esses três podem ser o status de origem dessas ações.
     - Exemplos: "Não foi possível confirmar. A consulta voltou para Aguardando." "Não foi possível cancelar. A consulta voltou para Não compareceu." "Não foi possível marcar como realizada. A consulta voltou para Confirmada."
  2. Falha ao remarcar: substituído pela D-60, item 4 ("Não foi possível remarcar. A consulta voltou para {dia da semana}, {dia} {mês}, {hora}.", no alerta da agenda).
  3. Recusa pela regra: o `reason` com ponto final (por exemplo "A consulta já começou."), como já era na D-20.
  4. Os textos não dizem o nome do paciente, para manter o texto do enunciado igual.
- **Motivo:** o enunciado dá o texto de confirmar; usar a mesma forma nas outras ações deixa tudo previsível. "Voltou para" com o status de antes diz o que a recepção está vendo na linha. No remarcar nada voltou (a consulta nunca saiu do lugar), então o texto diz onde ela continua.
- **Consequência que aceitamos:** com falhas quase juntas em duas linhas, o texto sozinho não diz qual consulta falhou. Se for preferível, troca para "A consulta de {paciente} voltou para {status}.".
- **Impacto no código:** um mapa de verbo por ação e um de status curto, ao lado de `ACTION_LABEL` e `STATUS_LABEL`.
- **Impacto nos testes:** CA-134, CA-137 a CA-139 e CA-141 (história 04). O CA-116 da história 03 passa a usar o texto do item 1.

## D-29. A simulação de falha liga com `?falhas=1`

- **Data:** 2026-12-19
- **Situação:** Aprovada (2026-12-22). Substitui o item 4 da D-20.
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22). O item 6 foi substituído pela D-34, item 7 (2026-12-21).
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
- **Decisão:** se a consulta sai da lista por causa do filtro ao virar "Não compareceu" (por exemplo, filtro "Confirmadas"), o aviso aparece com o botão do mesmo jeito, e o botão abre o modal dela normalmente. Os filtros não mudam, a tela não navega e, depois de salvar, o aviso de remarcada aparece e o foco vai para o título do card do dia (D-32, item 8). Se a consulta não existir mais no cache da semana (caso raro, por exemplo uma recarga da semana que a tirou), o botão fica com `aria-disabled="true"` e não abre nada.
- **Motivo:** é justamente quando a linha sumiu que o atalho mais ajuda: sem ele, a recepção teria de trocar o filtro para achar a consulta. Mudar o filtro sozinho iria contra a D-19 (os filtros são escolha da recepção).
- **Impacto no código:** o botão procura a consulta pelo id no cache da semana, não na lista filtrada.
- **Impacto nos testes:** CA-158 (história 05).

## D-34. "Desfazer" só depois de Cancelar, sem prazo próprio

- **Data:** 2026-12-21
- **Situação:** Aprovada (2026-12-22). Substitui o item 6 da D-31.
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
- **Situação:** Aprovada (2026-12-22). Abre uma exceção controlada à D-07.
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22). O item 5 vale também para a grade do mês (D-52, item 4, 2026-12-22).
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22). Na visão do mês, o destino do foco perdido é o título do card do mês, e o anúncio é o da D-56 (D-52, item 5, 2026-12-22).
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
- **Situação:** Aprovada (2026-12-22). Na visão do mês, os textos da lista do item 3 seguem a D-52, item 6 (2026-12-22).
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22)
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
- **Situação:** Aprovada (2026-12-22). Na visão do mês, o item 6 também tira `visao` da URL (D-49, item 7; D-51, item 4, 2026-12-22).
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
- **Situação:** Aprovada (2026-12-22). Os itens 1, 3 e 4 foram ampliados pela D-53 (controle "Semana | Mês" antes de ‹ Hoje ›, 2026-12-22); "Nova consulta" continua o último. O item 4 (celular) foi substituído pela D-58 (2026-12-22).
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

## D-49. Visão do mês na URL: `visao=mes`, o mês vem do `dia`

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22). Amplia a D-14 (parâmetro novo) sem mudar nada do que ela já diz.
- **Decisão:**
  1. **Parâmetro:** `visao`. Só o valor `mes` liga a visão do mês. Sem o parâmetro, a tela é a visão da semana (padrão, nunca gravado). Qualquer outro valor (`semana`, `abc`, vazio) vale como semana, e a URL é corrigida sem `visao`, substituindo a entrada atual (D-14, itens 2 e 6).
  2. **Qual mês:** não há parâmetro de mês. O mês mostrado é o mês do `dia` (dia de São Paulo, D-05). `semana` e `dia` continuam lidos, validados e gravados como na D-14 também na visão do mês. Ordem na URL: `semana`, `dia`, `visao`, `prof`, `status`, `q`, `falhas`. Exemplo: `semana=2026-12-14&dia=2026-12-18&visao=mes`.
  3. **Trocar de visão:** de Semana para Mês só acrescenta `visao=mes`; de Mês para Semana só tira. Semana, dia, profissional, status, busca e `falhas` não mudam, então ir e voltar leva exatamente à mesma semana e ao mesmo dia. Escolher a visão que já está na tela não faz nada (nenhuma entrada nova no histórico).
  4. **Trocar de mês** (‹ e ›, atalhos ← e →, PageUp e PageDown na grade): o `dia` passa a ser hoje, se hoje está no mês novo; senão, o dia 1 do mês novo. A `semana` passa a ser a desse dia (`startOfWeek`). Profissional, status e busca continuam. "Hoje" (botão e atalho T) vai para o mês atual com `dia` = hoje e continua na visão do mês. É a regra da D-14, item 3, trocando "segunda" por "dia 1". Exemplos com `agora` = sexta 18 dez 2026: › dá `semana=2026-12-28&dia=2027-01-01&visao=mes`; ‹ dá `semana=2026-10-26&dia=2026-11-01&visao=mes`.
  5. **Abrir um dia** (clique, Enter ou Espaço num dia da grade ou da lista do celular): sai da visão do mês. Tira `visao`, o `dia` passa a ser o escolhido e a `semana` a dele. Profissional, status e busca continuam. Vale também para os dias de outro mês que aparecem nas pontas da grade.
  6. **Histórico:** trocar de visão, trocar de mês, trocar de profissional e abrir um dia criam uma entrada nova (D-14, item 6). Voltar desfaz um passo, inclusive da semana aberta pela grade de volta ao mês.
  7. **"Ver consulta"** (D-47, item 6) sempre leva à visão da semana: tira `visao`.
- **Motivo:** tirar o mês do `dia` evita um parâmetro a mais, que teria de concordar com `semana` e `dia` e teria de ser validado contra eles. Também faz a ida e volta entre as visões nunca perder o lugar. Dia 1 ou hoje é a regra já testada da semana (segunda ou hoje), aplicada ao mês. Não gravar o padrão deixa iguais todas as URLs dos critérios já escritos (CA-39 a CA-44, CA-73 a CA-83, CA-178).
- **Impacto no código:** `AgendaParams` ganha a visão (por exemplo `view: 'week' | 'month'`). `parseAgendaParams` e `toAgendaSearch` leem e gravam `visao`. Uma função pura para trocar de mês ao lado de `changeWeek` (nome sugerido `changeMonth(params, step, now)`) e uma para as semanas da grade em `lib/week.ts` (nome sugerido `monthWeeks(day)`). `viewKeyOf` passa a incluir a visão, então trocar de visão tira o aviso (D-51, item 5). `showAppointmentParams` volta para a visão da semana.
- **Impacto nos testes:** CA-227, CA-228, CA-232, CA-233 e CA-247 (história 05).

## D-50. O que cada dia da grade do mês mostra

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:**
  1. **Grade:** de segunda a domingo (D-05), uma linha por semana que tem algum dia do mês: 4, 5 ou 6 linhas (fevereiro de 2027 tem 4, dezembro de 2026 tem 5, novembro de 2026 tem 6). Não há linhas a mais para completar 6. Os dias de outro mês que aparecem nas pontas ficam esmaecidos, mas mostram a contagem e podem ser abertos (D-49, item 5).
  2. **Contagem:** a mesma da faixa (D-13). Entram as consultas do dia em São Paulo que passam pelo filtro de profissional, sem as canceladas. O filtro de status e a busca não mudam o número. Consulta com `start` inválido não conta (D-11). A conta é a mesma da faixa, aplicada a cada semana da grade.
  3. **Texto visível da contagem:** "1 consulta", "4 consultas" (pode quebrar em duas linhas, nunca cortado nem passando da borda). Na célula estreita, em que "consultas" não cabe (de 760 a uns 880 px de janela), só o número aparece, e a palavra continua no nome acessível (2026-12-22, revisão de QA). Na mesma célula estreita o rótulo "HOJE" também some da vista, porque não cabe ao lado do número; hoje continua marcado pela borda escura e por `aria-current="date"`, e o leitor de tela continua ouvindo "hoje" (2026-12-22, falha do E2E no CI). Zero não mostra texto, e o leitor de tela ouve "nenhuma consulta". Carregando mostra "…" (ouve "carregando"). Sem dados mostra "—" (ouve "contagem indisponível"), como na faixa.
  4. **Marcações:** hoje tem o rótulo "HOJE" ao lado do número e `aria-current="date"`. Domingo e feriado aparecem como dia sem atendimento (D-12), com borda tracejada; o feriado mostra o nome (`holidayName`), cortado com reticências se não couber. O domingo é identificado pela coluna "Dom", e o feriado pelo nome escrito, então a marcação não depende só da cor.
  5. **Total do mês**, no cabeçalho do card: "5 consultas no mês" ou "1 consulta no mês", somando só os dias do mês (não os das pontas) com as regras do item 2. Aparece quando todas as semanas da grade chegaram. Com zero, o lugar do total mostra o vazio da D-56, item 3.
  6. **Sem detalhes de consulta:** as células não mostram nomes de pacientes, horários nem status. A visão é para ver quanto cada dia está cheio e abrir o dia; a lista do dia continua sendo o lugar das consultas.
  7. **Nome acessível de cada dia:** "{Dia da semana}, {dia} de {mês}, {contagem falada}[, hoje][, feriado: {nome}]". Exemplos: "Sexta, 18 de dezembro, 1 consulta, hoje"; "Sexta, 25 de dezembro, nenhuma consulta, feriado: Natal"; "Segunda, 30 de novembro, nenhuma consulta". O nome contém todo o texto visível da célula (WCAG 2.5.3). Dia de outro mês não ganha palavra a mais, porque o nome do mês já está no nome.
- **Motivo:** com a mesma contagem da faixa, o número que a recepção vê no mês é o mesmo que ela vai ver na faixa depois de abrir o dia. Duas regras diferentes para "quantas consultas tem o dia" seriam um erro óbvio. Linhas variáveis evitam buscar semanas inteiras de outro mês só para preencher a grade. Escrever "Nenhuma" em 25 dias deixaria o mês ilegível e esconderia os dias cheios, que é o que o quadro geral precisa mostrar. Nomes de pacientes não cabem numa célula a 760 px e repetiriam a lista do dia.
- **Consequência que aceitamos:** com um filtro de status escolhido, a contagem do mês não muda (a mesma consequência da D-13, item 5).
- **Impacto no código:** componente novo da grade. Os textos ficam em funções puras em `lib/agenda-view.ts` (nomes sugeridos: `formatMonthLabel`, "dezembro de 2026"; `formatMonthTotal`; nome falado da célula). A contagem reaproveita `countByDayForStrip`.
- **Impacto nos testes:** CA-229 a CA-231, CA-245 e CA-247 (história 05).

## D-51. O que fica e o que sai na visão do mês

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:**
  1. **Saem** a faixa de dias e o card da lista do dia (pílulas de resumo, linhas e menu ⋯). **Entra** no lugar deles o card do mês, com o título `h2` "Consultas · dezembro de 2026" (recebe foco por programa, como o título do card do dia), o total (D-50, item 5) e a grade.
  2. **Cabeçalho:** o `h1` passa a ser "Agenda do mês" (na semana continua "Agenda da semana"). O intervalo mostra o mês por extenso e o ano, em minúsculas: "dezembro de 2026". Os botões ‹ e › passam a se chamar "Mês anterior" e "Próximo mês" (D-52, item 6).
  3. **Filtros:** só "Profissional" aparece, e ele vale, porque muda a contagem (D-13). "Status", "Buscar paciente" e "Limpar filtros" não aparecem na visão do mês: status e busca não mudam a contagem (D-13; a busca é do dia selecionado, D-16), e um controle que não muda nada na tela parece quebrado. Os valores de status e busca ficam na URL como estavam e voltam a valer, visíveis, quando a recepção vai para a semana.
  4. **"Nova consulta"** continua no cabeçalho e faz o mesmo de sempre (D-42 a D-48), com estas leituras na visão do mês:
     - a data inicial parte do `dia` da URL (D-44, item 2);
     - a conferência de conflito na tela usa o cache da semana da data (D-45, item 4), que está carregado quando a data cai na grade;
     - a consulta criada entra na contagem da grade na hora, se a semana dela está na grade (D-46, item 1);
     - não há lista, então o foco depois de criar vai para "Nova consulta" (D-47, item 3) e o aviso de sucesso sempre tem "Ver consulta" (D-47, item 5), que leva à visão da semana (D-49, item 7);
     - falha, recusa e "Revisar" seguem a D-46 sem mudança.
  5. **Avisos (D-19):** trocar de visão, de mês ou de profissional tira o aviso, como trocar de semana. Na visão do mês só nascem os avisos da nova consulta, mas a resposta de uma ação pedida na semana pode chegar depois da troca e aparece na visão do mês (D-27, item 8). O lugar é o mesmo: entre os filtros e o card.
  6. **Abrir um dia** nunca abre "Nova consulta". Criar consulta pela grade está fora do escopo.
- **Motivo:** a visão do mês responde "como está o mês" e leva ao dia; as ações continuam na lista do dia, que já tem todas as regras testadas. Esconder status e busca é mais honesto do que mostrá-los sem efeito. Guardar os valores na URL evita perder a escolha da recepção ao ir e voltar.
- **Consequência que aceitamos:** quem volta para a semana encontra o status e a busca que tinha deixado, e a lista pode vir filtrada. Ali os filtros estão visíveis, e o vazio "Nenhuma consulta com esses filtros" explica a lista vazia.
- **Divergência da issue #50:** a issue fala em "filtros de profissional, status e busca valendo" na contagem do mês. Esta decisão mantém a D-13 (só o profissional muda a contagem), pela mesma razão da D-50. Precisa de aval explícito.
- **Impacto no código:** `Filters` passa a poder mostrar só o campo Profissional. `AgendaScreen` escolhe, pela visão, entre faixa e lista do dia ou card do mês. O cálculo do foco depois de criar (D-47, item 3) já cai em "Nova consulta" quando não há lista.
- **Impacto nos testes:** CA-239 a CA-242 (história 05).

## D-52. Teclado da grade do mês e convivência com os atalhos

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22). Amplia a D-38 (item 5), a D-40 (item 1) e a D-41 (item 3) para a visão do mês.
- **Decisão:**
  1. **Estrutura:** padrão de grade do WAI-ARIA (APG, "Grid" e "Date Picker Dialog"). `role="grid"` com o nome vindo do título do card ("Consultas · dezembro de 2026"). Uma linha de cabeçalho com "Seg" a "Dom" (`columnheader`, com o nome do dia por extenso para o leitor de tela). Cada dia é um `gridcell` com um botão dentro. A grade tem uma única parada de Tab (tabindex móvel): ao entrar, o foco vai para o dia do `dia` da URL; depois, para o último dia focado, enquanto o mês não muda. Tab de novo sai da grade.
  2. **Teclas com o foco na grade:**
     - → dia seguinte e ← dia anterior, na ordem das datas (de domingo, → vai para a segunda da linha de baixo).
     - ↓ e ↑: a mesma coluna na linha de baixo ou de cima (7 dias).
     - Home: segunda da linha. End: domingo da linha.
     - Se o destino fica fora da grade (antes do primeiro dia ou depois do último que aparecem), o foco não se move.
     - PageUp e PageDown: mês anterior e próximo, igual a ‹ e › (D-49, item 4, com entrada no histórico). O foco vai para o mesmo número de dia no mês novo, ou para o último dia do mês se esse número não existe (31 jan dá 28 fev).
     - Enter, Espaço e clique abrem o dia (D-49, item 5).
     - Setas, Home e End só movem o foco: a URL não muda e nada é anunciado pela região viva (o leitor lê o nome da célula).
     - A grade chama `preventDefault` nessas teclas, para a página não rolar. Com Ctrl, Alt ou Meta a grade não trata a tecla (Ctrl+PageDown troca de aba no navegador). Ctrl+Home e Ctrl+End ficam fora.
  3. **Atalhos na visão do mês** (D-37), fora da grade: ← e → trocam de mês, como ‹ e ›. T vai para o mês atual com hoje, como "Hoje". / não faz nada, porque não há campo de busca na tela, e não chama `preventDefault`. ? abre a ajuda.
  4. **Conflito:** com o foco na grade, ← e → são da grade e não trocam de mês (a mesma regra da faixa, D-38, item 5); T, / e ? continuam valendo. PageUp e PageDown só valem com o foco na grade; fora dela, a página rola como sempre. Desligar os atalhos (D-39) não desliga as teclas da grade, que só funcionam com o foco nela (a WCAG 2.1.4 não pede isso).
  5. **Foco ao trocar de mês:** pelos botões, ou pelos atalhos com o foco fora da grade, o foco não se move (D-40, item 1). Se o elemento com foco deixou de existir (um item da lista do celular), o foco vai para o título do card do mês. Com o foco na grade, PageUp e PageDown seguem o item 2, e T leva o foco para o dia de hoje na grade.
  6. **Nomes que mudam com a visão:** na visão do mês, ‹ e › se chamam "Mês anterior" e "Próximo mês". A ajuda (D-41) mostra os mesmos 5 itens, com os textos da visão do mês: ← "Mês anterior", → "Próximo mês", T "Ir para hoje", / "Buscar paciente, na visão da semana", ? "Abrir esta ajuda". Na visão da semana nada muda (CA-192, CA-194).
  7. **Abrir um dia:** o foco vai para o título do card do dia da semana aberta (por exemplo "Consultas · qua, 16 dez"), o mesmo destino da D-19 e da D-40 quando o foco se perde. A região viva anuncia o dia como hoje (D-40, item 2).
  8. **Trocar de visão:** o foco fica no botão "Semana" ou "Mês" que foi usado.
- **Motivo:** uma grade de datas é um componente composto conhecido. O padrão do APG é o que o leitor de tela anuncia como tabela navegável, e evita 35 paradas de Tab. Setas pela data e PageUp e PageDown são o padrão de calendário do próprio APG. Parar na borda, em vez de trocar de mês com a seta, deixa uma só maneira de trocar de mês por dentro da grade e garante que uma seta nunca cria entrada no histórico nem busca semanas. A regra de "as setas ficam com o componente" já existe na D-38.
- **Impacto no código:** o contexto dos atalhos ganha "foco na grade do mês", como `inDayStrip`. Os atalhos de semana anterior, próxima e hoje passam a seguir a visão da tela. A navegação da grade (próxima célula para cada tecla, borda, ajuste do último dia) é uma função pura em `lib/`, testada à parte do componente.
- **Impacto nos testes:** CA-232 e CA-235 a CA-238 (história 05).

## D-53. Controle "Semana | Mês" no cabeçalho

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22). Amplia a D-48, itens 1, 3 e 4 (o controle entra antes de ‹ Hoje ›). O item 5 (linhas do celular) foi ajustado pela D-58 (2026-12-22).
- **Decisão:**
  1. **Padrão:** um grupo (`role="group"`, nome "Visão da agenda") com dois botões, "Semana" e "Mês", com `aria-pressed` (`true` no da visão atual). O texto visível é o nome acessível. São duas paradas de Tab. Clique, Enter ou Espaço no outro botão trocam a visão (D-49, item 3); no botão já pressionado, nada acontece. O foco fica no botão usado.
  2. **Por que não `radiogroup` nem abas:** um rádio nativo é um `input`, e com o foco nele os atalhos deixam de valer (D-38, item 1). Num grupo de rádios, as setas trocam a escolha, então cada seta trocaria a visão (com busca e entrada no histórico) e disputaria ← e → com os atalhos. Abas pedem um painel de conteúdo e as mesmas setas. Botões com `aria-pressed` são o padrão que a faixa de dias já usa (`docs/design/agenda.md`) e não disputam nenhuma tecla.
  3. **Posição e ordem:** primeiro item do bloco de controles, antes de ‹ Hoje ›, no DOM, na ordem visual e no Tab: "Semana", "Mês", ‹, "Hoje", ›, "?", "Nova consulta". Vem primeiro porque decide o que ‹ Hoje › fazem.
  4. **Desktop** (760 px ou mais): o bloco de controles passa a ter duas partes, e nenhuma delas se quebra por dentro: o grupo "Semana | Mês" e a navegação (‹ Hoje ›, intervalo, "?", "Nova consulta", como na D-48, item 3). Quando cabem ao lado do título, ficam numa linha. Quando não cabem, descem juntas para a linha de baixo, como hoje. Se nem assim couberem (desktop estreito), o grupo fica numa linha acima da navegação, as duas alinhadas à direita. Mesma altura dos outros botões. O intervalo de datas reserva a largura do texto mais longo das duas visões, para os botões não pularem ao trocar de visão.
  5. **Celular** (menos de 760 px, D-30): linhas, de cima para baixo: título; "Semana | Mês" na largura toda, com metades iguais e 44 px de altura; ‹ Hoje › e "?"; intervalo; "Nova consulta". A ordem visual é a mesma do Tab. A 320 px nada rola na horizontal.
  6. **Sem atalho de teclado** para trocar de visão: o controle fica a dois Tabs do topo do cabeçalho, e uma tecla a mais pediria mais um item na ajuda e mais um caso na WCAG 2.1.4.
- **Motivo:** o controle muda o que a tela inteira mostra, então fica no cabeçalho, junto com a navegação que ele altera. Separar o grupo da navegação no desktop estreito mantém a garantia da D-48 (‹ Hoje ›, intervalo, "?" e "Nova consulta" nunca se separam) sem obrigar a linha a caber em 760 px.
- **Impacto no código:** um grupo novo no cabeçalho de `AgendaScreen`, antes de `WeekNav`. Os testes que contam Tabs desde o topo (`e2e/teclado.spec.ts`) precisam de dois Tabs a mais.
- **Impacto nos testes:** CA-226, CA-227 e CA-246 (história 05).

## D-54. A visão do mês busca as semanas, sem método novo na API

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:**
  1. A grade busca cada semana que mostra com `listAppointments(weekStart)`, usando a mesma chave de cache da visão da semana (`agendaQueryKeys.week`), em paralelo: de 4 a 6 chamadas. Uma semana que já está no cache segue as mesmas regras de reuso e de nova busca do TanStack Query da visão da semana.
  2. A `AgendaApi` e a API fake não mudam.
  3. A contagem e o total saem dessas semanas (D-50).
- **Motivo:**
  1. Com a mesma chave, toda mudança que já atualiza o cache da semana aparece na grade sem código novo: atualização otimista e volta atrás (D-27), remarcar (D-23), desfazer (D-35) e criar (D-46).
  2. Abrir um dia a partir do mês já encontra a semana no cache.
  3. Um método por intervalo guardaria as mesmas consultas num segundo cache, que cada mutação teria de atualizar junto; se alguma esquecesse, o mês mostraria um número diferente da faixa.
  4. Na API fake, 6 chamadas em paralelo custam a espera de uma.
  5. Para um servidor real, um método opcional por intervalo pode vir depois, gravando o resultado nas chaves das semanas, sem mudar a tela.
- **Consequência que aceitamos:** até 6 requisições ao abrir um mês, e uma delas pode falhar sozinha (D-56, item 2).
- **Impacto no código:** várias consultas em paralelo (por exemplo `useQueries`) com as semanas da grade. Nenhuma mudança em `lib/api.ts`.
- **Impacto nos testes:** CA-229, CA-242 e CA-244 (história 05).

## D-55. Celular abaixo de 760 px: lista dos dias com consultas

- **Data:** 2026-12-22
- **Situação:** Substituída pela D-57 (2026-12-22, issue #59). O texto abaixo fica só como histórico.
- **Decisão:**
  1. Abaixo de 760 px (D-30), no lugar da grade aparece uma lista (`ul`) só com os dias **do mês** (não os das pontas) que têm contagem maior que zero (D-50, item 2), em ordem de data.
  2. Cada item é um botão na largura toda, com pelo menos 44 px de altura: à esquerda o dia da semana por extenso e o número ("Quarta, 16"; o mês está no título do card), com "HOJE" quando for hoje e o nome do feriado abaixo, quando houver; à direita a contagem ("4 consultas"). O nome acessível é o da célula (D-50, item 7): começa pelo texto visível e um pedaço só para leitor de tela completa o mês ("Quarta, 16 de dezembro, 4 consultas", WCAG 2.5.3). O efeito é o mesmo (D-49, item 5). Antes o item mostrava "qua, 16 dez", que não estava no nome (revisão de QA, 2026-12-22).
  3. A lista não tem navegação por setas: Tab passa de um item para o outro, como na lista de consultas. ← e → valem como atalhos e trocam de mês. Se o item com foco sumir, o foco vai para o título do card (D-52, item 5).
  4. O título do card e o total são os mesmos da grade. Mês sem consultas, carregando e erro seguem a D-56.
  5. Em cada largura só uma das duas (grade ou lista) existe para o leitor de tela e para o Tab.
- **Motivo:** 7 colunas a 320 px dão uns 40 px por dia, abaixo do alvo de toque (D-30) e sem lugar para a contagem, e rolar na horizontal está proibido (D-30, WCAG 1.4.10). Numa tela pequena, a lista dos dias com consulta mostra o que importa; dias vazios e fechados só ocupariam espaço.
- **Consequência que aceitamos:** no celular, um dia sem consulta não pode ser aberto pela visão do mês. A recepção usa a visão da semana para chegar nele.
- **Impacto no código:** a escolha entre grade e lista pode ser feita só por CSS (`display: none`), o que tira a escondida da árvore de acessibilidade. Nesse caso, os critérios de celular rodam no navegador (Playwright).
- **Impacto nos testes:** CA-246 (história 05).

## D-56. Carregando, erro, mês sem consultas e anúncio

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22)
- **Decisão:**
  1. **Carregando:** cada dia de uma semana que ainda não chegou mostra "…" (D-50, item 3). A grade fica com `aria-busy="true"` até todas as semanas chegarem, e o total não aparece. As semanas que chegam primeiro já mostram as contagens. No celular, linhas-esqueleto no lugar da lista até todas chegarem.
  2. **Erro:** se alguma semana falhar, os dias dela mostram "—". Acima da grade, dentro do card, aparece um bloco com `role="alert"`, com o título "Não foi possível carregar todas as consultas do mês", o texto "Verifique a conexão e tente de novo." e o botão "Tentar de novo", que busca de novo só as semanas que falharam. As outras semanas continuam com as contagens, o total não aparece e os dias continuam podendo ser abertos. Se todas falharem, o bloco é o mesmo. No celular, o bloco fica no lugar da lista. Se "Tentar de novo" tinha o foco e a busca dá certo, o bloco some e o foco vai para o título do card (D-52, item 5); se falha de novo, o foco fica no botão. O "Tentar de novo" da lista do dia segue a mesma regra: o foco vai para o título do card do dia quando o bloco dá lugar às linhas-esqueleto.
  3. **Mês sem consultas** (com o filtro de profissional atual): a grade aparece sem nenhuma contagem visível, e no lugar do total aparece "Nenhuma consulta em janeiro de 2027." (sem filtro de profissional) ou "Nenhuma consulta de {profissional} em janeiro de 2027." (com filtro). Não há botão. No celular, o mesmo texto aparece no bloco de vazio da lista (o "○" de `docs/design/agenda.md`).
  4. **Anúncio:** a região `aria-live="polite"` que já existe (D-40, item 2) fala quando o mês fica pronto depois de trocar de visão, de mês ou de profissional: "5 consultas em dezembro de 2026", "1 consulta em dezembro de 2026", "Nenhuma consulta em janeiro de 2027", com o total do item 5 da D-50. Enquanto carrega: "Carregando consultas…", como hoje. Com erro, a região não fala o total (o alerta já é anunciado). Nenhuma região nova. Mover o foco dentro da grade não muda a região.
- **Motivo:** a grade é feita de semanas que chegam e falham sozinhas (D-54). Mostrar o que já chegou e marcar só o que faltou é o mesmo que a faixa faz com "…" e "—". Um total com uma semana faltando estaria errado, por isso ele só aparece completo. O anúncio repete a forma da frase da semana ("N consultas em ..."), que quem usa leitor de tela já conhece.
- **Impacto no código:** textos novos em `lib/agenda-view.ts`, ao lado de `listAnnouncement`. O "Tentar de novo" busca de novo só as consultas com erro.
- **Impacto nos testes:** CA-234 e CA-243 a CA-245 (história 05).

## D-57. Celular: calendário do mês em grade de 7 colunas

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22). Substitui a D-55 (issue #59). Nos itens 1 e 3 da D-56, "no celular" passa a valer o que está no item 6 daqui.
- **Decisão:**
  1. **Uma grade só:** abaixo de 760 px aparece a mesma grade do desktop (D-50, D-52), com `role="grid"`, linhas, `gridcell` com botão, tabindex móvel e as mesmas teclas. A lista dos dias com consultas deixa de existir.
     1a. **Integrado à tela (2026-12-22, pedido da usuária):** no celular o calendário não fica dentro de um card. Título, total, grade e legenda ficam direto no fundo da página, sem borda, sem fundo branco e sem linhas de tabela entre os dias. Os dias fechados ganham um fundo `line-2` suave e arredondado. No desktop continua o card.
  2. **Cabeçalho dos dias:** visível "S T Q Q S S D", de segunda a domingo (D-05), a mesma ordem do desktop. O pedido da issue escreveu as iniciais como "D S T Q Q S S"; começar no domingo mudaria a semana do projeto inteiro (D-05), as linhas da grade e Home e End, e não foi feito. As letras são `aria-hidden`; o nome do `columnheader` é o dia por extenso, em `sr-only` ("Segunda"), como hoje. Sem `abbr`. A WCAG 2.5.3 não se aplica ao cabeçalho, que não é um controle.
  3. **Célula:** número do dia e, embaixo, a contagem só em algarismo ("4"), num selo, para não se confundir com a data. Zero não mostra nada; "…" carregando; "—" sem dados. Hoje: número dentro de um círculo preenchido. Domingo e feriado: fundo `line-2`; o feriado do mês também tem o número com sublinhado tracejado (item 4). Outro mês: número e contagem em `muted`, sem negrito e sem selo. O nome acessível não muda (D-50, item 7) e contém o que se vê (WCAG 2.5.3).
  4. **Nome do feriado:** não cabe em 41 px. Fica fora da vista na célula (continua no nome) e aparece numa lista curta abaixo da grade, só no celular, com os feriados do mês: "25 · Natal". O sublinhado tracejado do item 3 fica só nos feriados do mês, os mesmos da legenda; o feriado de um dia de outro mês (1º de janeiro na grade de dezembro) tem o fundo de dia fechado, sem sublinhado, e o nome acessível continua dizendo "feriado: {nome}".
  5. **Alvo de toque:** linhas e colunas sem `gap` e sem margem interna da grade, células com pelo menos 52 px de altura. A 320 px cada coluna tem cerca de 41 px: passa na WCAG 2.5.8 (mínimo de 24×24) e fica abaixo dos 44 px de largura da D-30, item 3. É uma exceção à D-30, só para os dias do mês: 7 colunas de 44 px mais as margens da página pedem 338 px. A partir dessa largura (375 px, por exemplo) as células têm 44 px ou mais nos dois sentidos.
  6. **Carregando, vazio e erro:** iguais aos do desktop. "…" em cada dia, sem linhas-esqueleto; mês sem consultas com o texto no cabeçalho do card, sem o bloco com "○"; bloco de erro acima da grade.
  7. **Abrir um dia:** todos os dias abrem, com ou sem consulta, inclusive os de outro mês e os fechados. Vale a D-49, item 5: a visão da semana com o dia selecionado, a lista dele (ou o vazio) e o foco no título do card do dia (D-52, item 7), que rola para a vista.
- **Motivo:** a dona do projeto pediu a visão de um calendário. A grade mostra a forma do mês e deixa abrir um dia vazio, o que a lista da D-55 não fazia. Um algarismo diz quanto o dia está cheio; um ponto diria só se há consulta. Zerar o `gap` dá a cada coluna toda a largura disponível sem rolagem horizontal (D-30, WCAG 1.4.10).
- **Consequência que aceitamos:** a 320 px os dias têm uns 41 px de largura, e o nome do feriado não fica dentro da célula.
- **Impacto no código:** em `MonthView`, a grade deixa de ser `hidden desktop:flex`; saem `MonthListItem`, a lista, o esqueleto e o vazio do celular; `monthDaysWithAppointments` e a prop `listDays` ficam sem uso e saem. Classes do celular em `docs/design/visao-do-mes.md`. Nenhum token novo.
- **Impacto nos testes:** CA-250 a CA-253 (história 05). CA-246 é substituído.

## D-58. Cabeçalho compacto no celular

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22). Substitui o item 4 da D-48 e ajusta o item 5 da D-53 (issue #60).
- **Decisão:**
  1. Só abaixo de 760 px. O desktop não muda.
  2. **Sobretítulo** "Painel · Agenda" não aparece. O título continua em `text-title-mobile`.
  3. **Linhas, de cima para baixo:** título; "Semana | Mês" na largura toda; ‹ Hoje › alinhados à esquerda, com o "?" na borda direita; intervalo de datas à esquerda, com "Nova consulta" à direita na mesma linha.
  4. A ordem do DOM e do Tab não muda (D-48, item 1; D-53, item 3) e é a mesma da leitura na tela.
  5. Todos os botões com pelo menos 44×44 px, 8 px entre as linhas e nada rolando na horizontal a 320 px.
  6. **Altura** a 375 px: o `header` passa de cerca de 218 px para cerca de 184 px (28 do título, três linhas de 44 e três espaços de 8), no máximo 190 px.
- **Motivo:** o sobretítulo repete o título, e o intervalo não precisa de uma linha só para ele. "Semana | Mês" e ‹ Hoje › com "?" na mesma linha pedem cerca de 342 px, mais que os 292 px de conteúdo a 320 px. Um título menor pouparia menos de 8 px e perderia a hierarquia. O intervalo mais longo ("fevereiro de 2027") e "Nova consulta" cabem juntos a 320 px.
- **Impacto no código:** classes em `AgendaScreen` e `WeekNav`, descritas em `docs/design/visao-do-mes.md`.
- **Impacto nos testes:** CA-254 e CA-255; mudam as medidas de CA-224 em `e2e/nova-consulta.spec.ts`.

## D-59. Dados de exemplo sem consultas em dia fechado

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22) (issue #60).
- **Decisão:**
  1. `data/seed.ts` não gera consulta em domingo nem em feriado (`isClinicClosed`, D-12).
  2. Dias úteis abertos passam a ter de 3 a 4 consultas (antes, de 2 a 4). Sábado continua com 0 a 2.
  3. O seed continua determinístico para a mesma data de referência, com pelo menos 30 consultas e os status da D-10.
- **Motivo:** o Natal aparecia com consultas, o que contradiz a D-12. As três semanas têm 15 dias úteis, e no pior caso 3 deles são feriado: Sexta-feira Santa, Tiradentes e Dia do Trabalho, quando a Páscoa cai em meados de abril (as três semanas a partir de 14/04/2025, por exemplo). Os três feriados de novembro nunca caem todos em dia útil na mesma janela, e o Natal com o 1º de janeiro dá 2. Com 2 consultas no mínimo por dia útil, a garantia cairia para 24 (12 × 2), abaixo das 30; com 3, ficam 36 (12 × 3).
- **Impacto no código:** só `data/seed.ts`, incluindo os comentários. A API fake e a regra de criar consulta não mudam.
- **Impacto nos testes:** CA-256. Como a sequência do gerador muda, testes que dependem de um paciente, horário ou contagem do seed precisam trocar o valor esperado, sem afrouxar a asserção.

## D-60. Remarcar com atualização otimista

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-22). Substitui a D-23, item 5, e a D-28, item 2. Segue o modelo da nova consulta (D-46).
- **Decisão:**
  1. **Validação antes de fechar:** a do D-23, item 4, e também o conflito com o mesmo profissional (D-26), conferido na tela com as consultas que ela já tem da semana de destino, como na D-45, item 4. Se essa semana não está no cache, só a API confere.
  2. **Na hora:** passou na validação, o modal fecha, e a consulta já aparece na nova data e no novo horário, com "Aguardando confirmação" (D-02). Ela sai da semana de origem e entra na de destino, se essa estiver no cache; a lista, a ordem (D-15), os filtros e a contagem da faixa (D-13) mudam junto. Antes de gravar, as buscas em andamento das duas semanas são canceladas (D-27). O foco segue a D-19 na hora, com a lista já mudada, e a tela não navega sozinha para a nova data.
  3. **Enquanto salva:** se a consulta continua na lista (outro horário do mesmo dia), a linha mostra "Salvando…" e o ⋯ dela tem `aria-disabled="true"` (D-27, item 9).
  4. **Falha simulada:** só aquela consulta volta para a data, o horário e o status de antes (D-27, item 5), e aparece, com `role="alert"`, "Não foi possível remarcar. A consulta voltou para {dia da semana}, {dia} {mês}, {hora}." (a data de antes). Na mesma caixa, fora da região `role="alert"`, fica o botão "Revisar" (nome acessível "Revisar remarcação de {paciente}").
  5. **Recusa da API com campo** (conflito numa semana que a tela não tinha em cache, por exemplo): o mesmo do item 4, com o texto "A consulta de {paciente} não foi remarcada. Revise a data e o horário." e o mesmo botão. **Recusa sem campo** (o status mudou, D-08): a consulta volta, aparece só o motivo (D-28, item 3) e não há "Revisar", porque remarcar de novo daria a mesma recusa.
  6. **"Revisar"** abre o modal de remarcar com a data e o horário enviados. Depois de uma falha, sem erro e com o foco em "Salvar nova data". Depois de uma recusa com campo, com a mensagem da API no campo e o foco nele. Fechar sem salvar devolve o foco ao "Revisar", e o alerta continua. Salvar de novo segue o item 2 e tira o alerta na hora. O modal nunca reabre sozinho. O "Revisar" vive o mesmo tempo que o alerta (D-46, item 8).
  7. **Foco na volta atrás:** não se move (D-27, item 7). Se o elemento com foco deixou de existir, vai para o ⋯ da consulta que voltou ou, se ela não está na lista, para o "Revisar".
  8. O aviso de sucesso (texto da D-17) só aparece quando a API confirma.
- **Motivo:** pedido de produto: remarcar passa a responder na hora, como as outras ações e a nova consulta. Os dois riscos que a D-23 apontava ficam cobertos: o conflito mais comum (na semana que a recepção está vendo) é pego antes de fechar o modal, e o "Revisar" guarda a data escolhida para tentar de novo, sem redigitar.
- **Consequência que aceitamos:** com conflito numa semana que a tela nunca abriu, a consulta muda de lugar, volta e pede revisão. É raro, porque a sugestão é a semana seguinte e a recepção costuma conferir a agenda antes.
- **Impacto no código:** `useAppointmentAction` passa remarcar pelo mesmo caminho otimista das outras ações, mexendo no cache das duas semanas. `RescheduleDialog` deixa de esperar a API (sem "Salvando…" no modal), recebe as consultas em cache para o conflito e os valores e o erro do "Revisar". Textos novos em `lib/action-feedback.ts`.
- **Impacto nos testes:** CA-125, CA-131 e CA-134 (história 04) mudam para os CA-257 a CA-260 (história 05).

## D-61. Arrastar uma consulta é remarcar, pelo caminho da D-60

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-23). Os detalhes estão aqui e nas D-62 a D-67.
- **Decisão:**
  1. Soltar uma consulta num dia é a ação Remarcar (`reschedule`) para aquele dia, no horário da D-63. Não é uma ação nova: não entra em `ACTIONS`, em `getAvailableActions` nem na tabela da D-07.
  2. **O que arrasta:** só as linhas da lista do dia cuja ação Remarcar está habilitada por `getAvailableActions` com o `now` do começo do arraste (D-07): Aguardando confirmação, Confirmada e Não compareceu, no passado e no futuro (D-03, D-06). Canceladas, Realizadas e consultas com data inválida (D-11) não arrastam. Uma consulta com ação salvando (D-27, item 9), inclusive a linha provisória de uma criação (D-46), também não arrasta.
  3. **O mesmo caminho da D-60**, sem nenhuma variação:
     - validação com `validateReschedule` (D-23, item 4, e conflito com as consultas da semana em cache, D-60, item 1), feita com o `now` de quando a recepção solta (D-08);
     - se passa, a consulta muda de lugar na hora, com "Aguardando confirmação" (D-02); a lista, os filtros e a contagem da faixa mudam junto (D-13, D-15, D-19); as buscas em andamento das semanas são canceladas (D-27); a tela não navega;
     - "Salvando…" e o ⋯ com `aria-disabled="true"` na linha dela, onde ela aparecer (D-60, item 3). Como o destino é sempre outro dia, a linha sai da lista; ao abrir o dia de destino antes da resposta, ela aparece lá com "Salvando…";
     - aviso de sucesso só com a resposta, com o texto da D-17 ("Consulta de Paula Reis remarcada para sáb, 19 dez, 15:00.");
     - falha simulada e recusa da API: volta atrás, alerta e "Revisar" da D-60, itens 4 a 7, sem mudança. O "Revisar" abre o modal de remarcar com a data e o horário enviados.
  4. A recusa da validação antes de mudar a tela (passado, domingo, feriado, horário fora da lista, conflito) está na D-63, item 4.
  5. Várias consultas podem ser arrastadas uma depois da outra enquanto as anteriores salvam; cada uma volta atrás sozinha (D-27, item 5).
  6. Nenhum método novo na `AgendaApi`, e a API fake não muda.
- **Motivo:** o enunciado pede arrastar e soltar sem dizer o que acontece ao soltar. Numa agenda, mover uma consulta de dia é remarcar. Usar o mesmo caminho do menu garante uma regra só (D-07, D-08, D-23 a D-26), os mesmos textos e os mesmos testes, e nada que o arraste faça pode furar uma regra que o menu respeita. Deixar arrastar só quem o menu deixa remarcar mantém a tabela da D-07 como única fonte da verdade.
- **Impacto no código:** a tela chama, no soltar, a mesma função que salva o modal de remarcar (hoje `saveReschedule` em `AgendaScreen`), com o início calculado pela D-63. `useAppointmentAction` não muda.
- **Impacto nos testes:** CA-261, CA-262, CA-265, CA-272 e CA-273 (história 06).

## D-62. Onde se solta: os dias da faixa da semana

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-23).
- **Decisão:**
  1. **O "calendário" do enunciado é a faixa dos 7 dias da semana** (`DayStrip`). Os 7 botões de dia são os únicos alvos de soltar, inclusive domingo, feriado e dias que já passaram (que recusam, D-63).
  2. **Soltar no dia de origem** (o dia selecionado, que é o da lista) não faz nada: nenhuma validação, nenhuma chamada, nenhum aviso.
  3. **Outra semana fica fora.** ‹, "Hoje" e › não são alvos, e segurar o ponteiro sobre eles não troca de semana. Soltar sobre eles, sobre a lista, sobre o cabeçalho ou fora da janela cancela o arraste sem fazer nada (D-64, item 5). Para outra semana, a recepção usa "Remarcar" no menu ⋯.
  4. **Visão do mês:** não tem arraste. Lá não há lista de consultas para pegar (D-51, item 1), e a grade não recebe soltar. A D-51, item 6 (abrir um dia nunca cria consulta), continua valendo, e clicar num dia continua abrindo a semana dele.
- **Motivo:** a faixa já é um calendário da semana na tela da lista, ao alcance do mesmo gesto: a consulta sai da lista e cai num dia visível. Na visão do mês não existe o que arrastar; criar uma lista ao lado da grade só para isso seria uma tela nova. Trocar de semana segurando sobre ‹ › pede temporizador, busca da semana nova no meio do arraste, alvos que mudam debaixo do ponteiro e convivência com os atalhos (D-37); é o tipo de escopo que atrasa e arrisca o que já funciona, e o menu ⋯ já resolve o caso.
- **Consequência que aceitamos:** o caso de remarcação mais comum (mesma hora, semana seguinte, D-09) não sai pelo arraste; sai pelo menu, que já abre com essa sugestão.
- **Impacto no código:** os botões de `DayStrip` passam a ser alvos durante o arraste; `MonthView` não muda.
- **Impacto nos testes:** CA-263 (história 06).

## D-63. Horário ao soltar: o mesmo horário de parede, e recusa antes de mudar

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-23).
- **Decisão:**
  1. **Novo início:** o dia do alvo com o mesmo horário de parede de São Paulo do início atual (por exemplo, 15:00 de sexta vira 15:00 de sábado), calculado com `rescheduleStart` (D-01), seja qual for o fuso do navegador. A duração e o profissional não mudam (D-24, item 2).
  2. **Validação:** `validateReschedule` com esse dia e esse horário, o `now` do soltar e as consultas da semana em cache (é a mesma semana da faixa, então ela sempre está no cache). Valem todas as regras da D-23, item 4: passado (D-04, D-09), domingo e feriado (D-25), horário fora da lista da duração (D-24), conflito com o mesmo profissional (D-26). A regra "mesma data e mesmo horário" não chega a valer, porque soltar no mesmo dia não faz nada (D-62, item 2).
  3. **Antes de soltar,** a aparência de cada dia (D-65) usa a mesma validação com o `now` do começo do arraste. Se o resultado mudar até o soltar (o horário passou no meio do arraste), vale o do soltar.
  4. **Recusa antes de mudar a tela:** nada muda (a consulta não pisca), nenhuma chamada é feita e aparece, com `role="alert"`, na região de avisos da D-19, "A consulta de {paciente} não foi remarcada para {dia da semana}, {dia} {mês}, {hora}. {motivo}", com o motivo de `validateReschedule` (por exemplo "A consulta de Paula Reis não foi remarcada para dom, 20 dez, 15:00. A clínica não atende aos domingos. Escolha outro dia."). Na mesma caixa, fora da região `role="alert"`, fica o botão "Revisar" (nome acessível "Revisar remarcação de {paciente}"), o mesmo da D-60, item 4.
  5. **"Revisar" depois dessa recusa** abre o modal de remarcar com o dia do alvo em "Nova data" e o mesmo horário em "Horário" (sem escolha, se o horário não está na lista, D-24, item 4), com a mensagem da recusa no campo que a validação indicou, `aria-invalid="true"` e o foco nele (como na D-60, item 6, recusa com campo). Fechar sem salvar devolve o foco ao "Revisar" e o alerta continua. Salvar segue a D-60. O "Revisar" vive o mesmo tempo que o alerta (D-46, item 8).
  6. **Foco na recusa:** não se move (D-27, item 7).
- **Motivo:** manter o horário é o que a recepção espera ao mover um cartão de dia num calendário, e cabe no gesto sem perguntar nada. Perguntar o horário ao soltar seria abrir o modal, e aí o arraste não pouparia nenhum passo. A recusa diz o dia e o horário porque a recepção não vê um campo com o valor errado, e o motivo é o mesmo texto do modal, já testado. O "Revisar" já abre no dia que ela escolheu, para trocar só o horário.
- **Consequência que aceitamos:** o texto da recusa é longo (frase da recusa mais o motivo), porque o motivo do modal já termina com o que fazer ("Escolha outro dia.").
- **Impacto no código:** uma função pura em `lib/` que, para a consulta e um dia, devolve o início e o erro de `validateReschedule` (e, para os 7 dias, o estado da D-65). Texto novo da recusa em `lib/action-feedback.ts`. O alerta reaproveita o `rescheduleReview` da D-60, com os valores do alvo e o erro no campo.
- **Impacto nos testes:** CA-261 e CA-266 a CA-271, CA-277 (história 06).

## D-64. Como o arraste começa, segue e termina

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-23). Amplia a D-38: pelo item 6 daqui, os atalhos também não valem durante o arraste.
- **Decisão:**
  1. **Onde pegar:** a linha inteira da consulta, menos o botão ⋯. A linha não ganha alça, ícone nem controle novo, e o layout dela não muda em nenhuma largura.
  2. **Mouse e caneta:** só o botão principal. O arraste começa quando o ponteiro, com o botão apertado, se afasta 5 px ou mais do ponto inicial. Menos que isso é um clique comum e não faz nada (a linha não tem ação de clique). Apertar no ⋯ nunca começa arraste.
  3. **Toque:** tocar e segurar parado por 400 ms começa o arraste. Se o dedo se mexer 8 px ou mais antes disso, é rolagem: a página ou a faixa rolam como sempre e não há arraste. Com o arraste começado, a página não rola com o dedo (só pela rolagem automática do item 7). Linhas arrastáveis não selecionam texto nem abrem o menu de contexto do sistema com o toque segurado. Um segundo dedo cancela o arraste.
  4. **Soltar** (botão do mouse ou dedo levantado) sobre um dia da faixa segue a D-62 e a D-63.
  5. **Cancelar sem mudar nada:** Esc (com `preventDefault`), soltar fora dos dias da faixa (D-62, item 3), `pointercancel`, a janela perder o foco, a largura da janela mudar, ou a linha arrastada sumir da lista (por exemplo, uma busca da semana que a tirou). Nada é anunciado, e o foco fica onde estava.
  6. **Durante o arraste,** só Esc faz algo pelo teclado. Os atalhos da D-37 não valem (←, →, T, / e ? não fazem nada), para a lista e a faixa não mudarem debaixo do ponteiro. Começar a arrastar com um menu ⋯ aberto fecha o menu, como qualquer clique numa área que não recebe foco (D-21, item 5), e o arraste segue.
  7. **Rolagem automática:** com o ponteiro a até 48 px da borda de cima ou de baixo da janela, a página rola naquela direção; no celular, com o ponteiro sobre a faixa a até 48 px da borda esquerda ou direita dela, a faixa rola na horizontal. A rolagem para quando o ponteiro sai da borda, ao soltar e ao cancelar. Detalhes vindos da implementação:
     - passo fixo de 12 px por quadro (uns 720 px/s);
     - com o ponteiro sobre a faixa, a página só rola se a faixa estiver cortada por aquela borda; no celular a faixa fica colada no alto e o centro dos dias está a uns 40 px do topo, então a regra literal tiraria o alvo de baixo do dedo;
     - a borda onde o arraste começou só rola a página depois que o ponteiro sai dela uma vez, para a página não sair andando quando se segura uma linha perto da base da tela.
  8. Durante o arraste nenhum texto da página fica selecionado.
- **Motivo:** pegar pela linha inteira é o que "arrastar a consulta" quer dizer, e não muda o layout do celular, já medido nos critérios da D-30, da D-48 e da D-58. A distância mínima separa clique de arraste, e o ⋯ fica de fora para o menu (o centro do desafio) nunca disputar o gesto. No toque, segurar antes de arrastar é o jeito comum de não roubar a rolagem da lista; 400 ms é curto para não cansar e longo para não disparar numa rolagem. Esc é o cancelar que a issue pede e o que todo arraste de sistema faz. Os atalhos ficam parados porque mudar de semana no meio do arraste tiraria a linha e os alvos de baixo do ponteiro. A rolagem automática é o que deixa chegar à faixa quando a lista é longa ou quando a faixa rola na horizontal no celular.
- **Consequência que aceitamos:** no toque, quem não conhece o "segurar" não descobre o arraste; o caminho principal continua sendo o menu ⋯ (D-66). No toque, as linhas arrastáveis deixam de permitir selecionar o nome do paciente com o dedo.
- **Impacto no código:** a lógica do gesto (limiar, espera do toque, cancelamentos) fica num hook próprio, e o cálculo de qual dia está sob o ponteiro e da rolagem automática em funções puras testáveis (nomes a cargo do planejamento). O contexto dos atalhos (D-38) ganha "arrastando".
- **Impacto nos testes:** CA-263, CA-264, CA-275 e CA-278 a CA-280 (história 06).

## D-65. Aparência durante o arraste

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-23). A spec visual está em `docs/design/arrastar.md`, com os tokens que já existem.
- **Decisão:**
  1. **Fantasma:** um cartão pequeno com "{hora} · {paciente}" (por exemplo "15:00 · Paula Reis") segue o ponteiro, com posição fixa e preso dentro da janela (nunca alarga a página). No toque, ele fica um pouco acima do dedo, para o dedo não cobrir o texto. É `aria-hidden="true"`.
  2. **Linha de origem:** continua no lugar, com fundo cinza e contorno tracejado, até soltar ou cancelar. O texto não esmaece, para manter o contraste de 4,5:1 (o axe acusaria `color-contrast`).
  3. **Alvos, durante todo o arraste** (estado da D-63, item 3):
     - origem (o dia selecionado): sem mudança;
     - válido: borda de destaque discreta, sem texto;
     - inválido: esmaecido, com o texto "Indisponível".
  4. **Dia sob o ponteiro:** válido ganha borda de destaque forte e o texto "Soltar aqui"; inválido continua com "Indisponível". A diferença nunca depende só da cor (WCAG 1.4.1): há texto.
  5. **Cursor:** `grab` ao passar o mouse sobre uma linha arrastável, `grabbing` durante o arraste e `not-allowed` sobre um dia inválido. Linhas que não arrastam ficam com o cursor normal.
  6. Os textos "Indisponível" e "Soltar aqui" são `aria-hidden`, para o nome acessível dos dias (que vem do conteúdo, `DayStrip`) não mudar durante o arraste.
  7. Sem animação: o fantasma some na hora ao soltar ou cancelar, e a linha não "volta voando" para o lugar. Nada a reduzir com `prefers-reduced-motion`.
- **Motivo:** marcar os dias inválidos desde o começo do arraste mostra antes de soltar onde a consulta não pode ir, em vez de só recusar depois. O motivo completo vem no alerta da D-63, porque não cabe num dia da faixa a 320 px; "Indisponível" é curto e serve para todos os motivos. Sem animação é menos código e nada para desligar.
- **Impacto no código:** `DayStrip` recebe o estado de cada dia durante o arraste; `AppointmentRow` recebe se pode ser arrastada e se está sendo arrastada. O fantasma é um componente pequeno com posição fixa.
- **Impacto nos testes:** CA-274 e CA-277 (história 06).

## D-66. Acessibilidade do arraste

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-23).
- **Decisão:**
  1. **WCAG 2.5.7 (Dragging Movements):** atendida porque o "Remarcar" do menu ⋯ faz o mesmo sem arrastar (modal com data e horário, D-23 e D-60). O arraste é um atalho para mouse e toque.
  2. **Sem arraste pelo teclado** e nada novo no Tab: as linhas não ganham `tabindex`, papel, `aria-roledescription`, `aria-grabbed` (obsoleto) nem dica escondida. Quem usa teclado ou leitor de tela remarca pelo menu ⋯, que já é acessível.
  3. **Sem anúncio novo:** começar, passar sobre os dias e cancelar não falam nada. O resultado é anunciado pelo que já existe: o aviso de sucesso (`role="status"`, D-19), o alerta de recusa, falha ou volta atrás (`role="alert"`, D-27, D-60, D-63) e a região `aria-live` da lista, que já muda com a contagem (D-40, item 2). Nenhuma região nova.
  4. **Foco depois de soltar:** o da D-19 e da D-60, item 2, com a lista já mudada: o ⋯ da consulta que ficou no lugar, senão o da anterior, senão o título do card do dia. O foco vai sem rolar a página, para o toque não fazer a tela pular. Na recusa da D-63 e ao cancelar, o foco não se move.
  5. **Alvos de toque:** os dias da faixa já têm 44 px (D-30); a linha inteira é a área de pegar.
- **Motivo:** o arraste é um gesto de ponteiro; repetir para o teclado um caminho que o menu já faz criaria um segundo padrão para testar, sem ganho. Anunciar cada passo do arraste competiria com o leitor lendo o que está sob o dedo (VoiceOver e TalkBack) e falaria de algo que pode ser cancelado; o resultado é o que importa, e ele já é anunciado. Seguir a D-19 no foco mantém uma regra só para "a consulta saiu da lista".
- **Impacto no código:** nenhum atributo novo de acessibilidade nas linhas. O foco depois de soltar reaproveita `moveFocusAfterAction`, com a opção de não rolar.
- **Impacto nos testes:** CA-261, CA-276 e CA-279 (história 06).

## D-67. Pointer Events, sem biblioteca e sem a API HTML5 de drag and drop

- **Data:** 2026-12-22
- **Situação:** Aprovada (2026-12-23).
- **Decisão:**
  1. O arraste é feito com Pointer Events (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`) e captura do ponteiro (`setPointerCapture`), que funcionam igual para mouse, caneta e toque. Para o toque, um ouvinte de `touchmove` não passivo impede a rolagem só enquanto o arraste está ativo (D-64, item 3). O ouvinte é registrado no `document` desde a montagem, porque o navegador decide no `touchstart` se os `touchmove` daquele toque podem ser cancelados; fora do arraste ele não faz nada.
  2. **Sem a API HTML5 de drag and drop** (`draggable`, `dragstart`, `drop`): ela não funciona com toque nos navegadores móveis que importam aqui e não deixa controlar a imagem do arraste nem o cancelar com Esc de forma igual entre navegadores.
  3. **Sem biblioteca** (dnd-kit, react-dnd e outras). Um alvo só (os 7 dias), sem reordenar listas e sem soltar entre listas: o código próprio é curto. É a mesma linha do menu feito do zero.
  4. Qual dia está sob o ponteiro e a rolagem automática são funções puras (posição do ponteiro e retângulos dos dias), testadas sem navegador.
- **Motivo:** o enunciado pede arrastar "se possível" e o projeto já mostra que sabe fazer interação do zero com acessibilidade (o menu). Pointer Events cobrem mouse e toque com um só código. Uma biblioteca traria peso, uma API a aprender e a manter, e opções de teclado e anúncio que contradizem a D-66.
- **Consequência que aceitamos:** detalhes de toque que uma biblioteca já resolve (bloquear a rolagem, menu de contexto, segundo dedo) ficam por nossa conta e precisam do E2E com toque (CA-279, CA-280).
- **Impacto no código:** nenhuma dependência nova em `package.json`. Um hook de arraste em `apps/web/hooks/` ou em `components/agenda/` (a cargo do planejamento).
- **Impacto nos testes:** CA-278 e CA-279 (história 06). O E2E de toque usa um contexto com `hasTouch` e eventos de toque do Chromium.

## D-68. Visão "Horários": `visao=horarios` e o controle "Semana | Horários | Mês"

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25. Amplia a D-14, a D-49 e a D-53 sem mudar o que elas dizem para as visões da semana e do mês.
- **Decisão:**
  1. **Parâmetro:** `visao=horarios` liga a grade de horários. `visao=mes` continua sendo o mês, e sem o parâmetro a tela continua na visão da semana (padrão, nunca gravado). Qualquer outro valor (`Horarios`, `horários`, `abc`, vazio) vale como semana e a URL é corrigida sem `visao`, substituindo a entrada atual (D-49, item 1). `semana` e `dia` são lidos, validados e gravados como na D-14. Exemplo: `semana=2026-12-14&dia=2026-12-18&visao=horarios`. A ordem dos parâmetros é a da D-49, item 2.
  2. **Controle:** o grupo "Visão da agenda" da D-53 passa a ter três botões, nesta ordem: "Semana", "Horários", "Mês" (a ordem da issue #118). O padrão é o mesmo: botões com `aria-pressed`, sem rádio, sem abas e sem atalho de teclado. No celular, os três dividem a largura toda em partes iguais, com 44 px de altura (D-30). A ordem do Tab ganha uma parada entre "Semana" e "Mês".
  3. **Trocar de visão** só põe, troca ou tira `visao`. Semana, dia, profissional, status, busca e `falhas` não mudam, então ir e voltar entre as três visões leva sempre ao mesmo lugar. Escolher a visão que já está na tela não faz nada. Cada troca cria uma entrada no histórico (D-14, item 6) e tira o aviso (D-51, item 5).
  4. **Navegação na visão Horários:** é a da visão da semana. ‹, "Hoje" e › (nomes "Semana anterior", "Hoje" e "Próxima semana") e os atalhos ←, → e T trocam de semana com `changeWeek` (D-14, item 3; D-37). / leva à busca. A ajuda (D-41) mostra os textos da visão da semana. O `h1` continua "Agenda da semana" e o intervalo continua "14 dez – 20 dez".
  5. **Abrir um dia na visão do mês** continua levando à visão da semana (D-49, item 5). **"Ver consulta"** (D-47, item 6) mantém `visao=horarios` quando a recepção está na grade; vindo da semana ou do mês, continua como hoje.
  6. A visão padrão continua sendo a da semana. Todas as URLs já escritas nos critérios continuam iguais.
- **Motivo:** a issue pede uma terceira visão no mesmo cabeçalho. Usar o parâmetro que já existe evita um segundo jeito de guardar a visão e mantém a ida e volta sem perder o lugar, que é o que a D-49 já garante entre semana e mês. A grade mostra uma semana, então ela navega por semana; ter outra regra de navegação para a mesma semana seria mais um comportamento para testar.
- **Impacto no código:** `AgendaParams.view` passa a aceitar `'slots'` (nome a cargo do planejamento) além de `'month'`; `parseAgendaParams`, `toAgendaSearch`, `viewOf` e `changeView` ganham o valor novo; `AgendaView` ganha a terceira visão; `ViewSwitch` ganha a terceira opção. `showAppointmentParams` passa a manter a visão quando ela é a grade. Os atalhos de semana valem na grade como na semana.
- **Impacto nos testes:** CA-300 a CA-304 (história 07). O CA-226 e os testes que contam Tabs desde o topo (`e2e/teclado.spec.ts`) precisam de um Tab a mais. O CA-247 ganha `visao=horarios` na lista de valores válidos.

## D-69. O que a grade de horários mostra no desktop

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. **O que sai e o que entra:** a 760 px ou mais, saem a faixa de dias e o card da lista do dia (com as pílulas de resumo). Entra um card com o título `h2` "Horários · 14 dez – 20 dez" (recebe foco por programa, como o título do card do dia) e a grade. O cabeçalho da tela, os filtros e a região de avisos ficam onde estão.
  2. **Colunas:** 7, de segunda a domingo (D-05), com a mesma largura, à direita de uma coluna estreita de horas. O topo de cada coluna mostra o dia da semana curto e o número ("Seg 14"), a contagem do dia pela regra da D-13 (o mesmo texto da faixa; se a palavra não couber, só o número, com a palavra no nome acessível, como na D-50, item 3), "HOJE" no dia de hoje e o nome do feriado, quando houver. O topo das colunas não é botão.
  3. **Linhas:** de 30 em 30 minutos, das 08:00 às 18:00 (D-24), ou seja, 20 faixas, com o rótulo do início de cada faixa na coluna de horas ("08:00", "08:30", até "17:30"). Todas as faixas têm a mesma altura. A faixa pode esticar pela D-72.
  4. **Dias fechados:** domingo e feriado (`isClinicClosed`, D-12) têm a coluna inteira em cinza (`line-2`) e, no topo, o texto "Sem atendimento" ou o nome do feriado. O motivo está escrito, então não depende só da cor (WCAG 1.4.1). Consultas já marcadas nesses dias aparecem normalmente (D-12, item 4).
  5. **Linha de "agora":** uma linha horizontal só na coluna de hoje (em São Paulo), na altura do minuto atual, e só quando agora está dentro da faixa de horas mostrada. Ela anda a cada minuto, pelo relógio da tela. É `aria-hidden`: hoje já é dito no topo da coluna. Fora do arraste, os horários que já passaram não ganham marcação.
  6. **Filtros:** "Profissional", "Status", "Buscar paciente" e "Limpar filtros" aparecem e valem. Na grade só aparecem as consultas que passam pelos três, com a mesma regra da lista (D-15, D-16, D-19). Diferença em relação à D-16: no desktop a busca vale para os 7 dias da grade, porque a tela mostra a semana inteira e não um dia. Canceladas aparecem riscadas, como na lista (D-15). A contagem do topo das colunas continua a da D-13 (só o profissional muda o número).
  7. **Semana sem blocos:** a grade continua desenhada. Acima dela, dentro do card, aparece "Nenhuma consulta com esses filtros nesta semana." com o botão "Limpar filtros"; com busca, "Nenhuma consulta para “{termo}” nesta semana." com o mesmo botão; sem nenhum filtro, "Nenhuma consulta nesta semana.", sem botão.
  8. **Carregando e erro:** carregando, a grade aparece sem blocos, com `aria-busy="true"` e "…" na contagem de cada coluna. Erro: o bloco de erro da lista do dia ("Não foi possível carregar a agenda", com "Tentar de novo") aparece acima da grade, e as contagens mostram "—". O foco depois do "Tentar de novo" segue a D-56, item 2, com o título "Horários · …".
  9. **O `dia` da URL** não aparece marcado na grade do desktop. Ele continua na URL para a ida e volta entre as visões (D-49, item 3) e é o dia mostrado no celular (D-76).
- **Motivo:** a grade responde "o que acontece em cada horário da semana" e substitui a lista e a faixa, que dizem a mesma coisa de outro jeito. Manter a contagem da D-13 deixa o número de cada dia igual ao da faixa e do mês. Aplicar a busca à semana inteira é o que a recepção espera quando vê sete dias na tela; restringir a um dia invisível pareceria um erro.
- **Consequência que aceitamos:** com um filtro de status ou uma busca, o número do topo da coluna pode ser diferente da quantidade de blocos (a mesma consequência da D-13, item 5).
- **Impacto no código:** um componente novo da grade, escolhido por `AgendaScreen` pela visão. Filtrar a semana inteira pede uma variante de `filterAppointments` sem o dia (ou com os 7 dias). Os textos novos ficam em `lib/agenda-view.ts`. A contagem reaproveita `countByDayForStrip`.
- **Impacto nos testes:** CA-305 a CA-307 e CA-314 a CA-316 (história 07).

## D-70. O bloco de cada consulta na grade

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. **Posição e altura:** o topo do bloco fica no minuto exato do início (horário de parede de São Paulo, D-01) e a altura é a duração exata, na escala de uma faixa para 30 minutos. Uma consulta de 45 minutos ocupa uma faixa e meia; uma que começa às 08:15 começa no meio da faixa de 08:00. A exibição não arredonda nada; o encaixe de 30 em 30 minutos vale só ao soltar (D-74).
  2. **Texto:** linha 1 com "{hora de início} · {paciente}" ("15:00 · Paula Reis"). Linha 2, só em blocos de 30 minutos ou mais: "{status curto} · {profissional}" ("Aguardando · Dra. Ana Exemplo"). Os status curtos são os da D-28 (Aguardando, Confirmada, Não compareceu), mais Realizada e Cancelada. O texto que não cabe é cortado com reticências e nunca passa da borda do bloco.
  3. **Salvando:** a linha 2 vira "Salvando…". Num bloco de menos de 30 minutos, que só tem a linha 1, "· Salvando…" entra no fim dela.
  4. **Cor:** fundo suave e borda esquerda forte com a cor do status (os tokens das pílulas, `docs/design/identidade.md`). Cancelada: texto riscado e em `muted`, como na lista. O status está escrito na linha 2 e no nome acessível, então a cor não é o único sinal (WCAG 1.4.1).
  5. **O ⋯** aparece no canto de cima, à direita, como sinal visual (`aria-hidden`); o bloco inteiro é o botão do menu (D-73).
  6. **Nome acessível:** "{hora} · {paciente}, {status}, {profissional}, {dia da semana}, {dia} de {mês}, das {início} às {fim}". Exemplo: "15:00 · Paula Reis, Aguardando confirmação, Dra. Ana Exemplo, sexta, 18 de dezembro, das 15:00 às 15:30". Ele começa pelo texto visível da linha 1 e contém o da linha 2 (WCAG 2.5.3). Salvando, acrescenta ", salvando".
  7. **Data inválida** (D-11): a consulta não aparece na grade, como já não aparece na lista.
- **Motivo:** a altura pela duração é o que faz a grade mostrar os horários ocupados, e é o pedido da issue. Mostrar o horário exato, sem arredondar, evita que uma consulta vinda da API às 08:15 pareça estar às 08:00. A linha do status e do profissional é o mínimo para a recepção ler a grade sem abrir cada menu, já que a coluna mistura profissionais.
- **Consequência que aceitamos:** num bloco de menos de 30 minutos (por exemplo, um retorno de 15 minutos vindo da API), o status visível é só a cor. Ele continua no nome acessível e no menu.
- **Impacto no código:** uma função pura em `lib/` que, para as consultas de um dia e a faixa de horas, devolve topo, altura, trilha e número de trilhas de cada bloco (com a D-71), testada sem navegador. Os textos ficam em `lib/agenda-view.ts`.
- **Impacto nos testes:** CA-308 a CA-310 (história 07).

## D-71. Consultas sobrepostas na mesma coluna

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. **Grupo:** dois blocos do mesmo dia se sobrepõem quando os intervalos `[início, fim)` se cruzam. Intervalos que só encostam (um termina 09:00, o outro começa 09:00) não se sobrepõem (a mesma regra da D-26). Um grupo junta todos os blocos ligados por sobreposição, mesmo em cadeia (A cruza B e B cruza C formam um grupo só).
  2. **Trilhas:** dentro do grupo, os blocos ficam lado a lado, em trilhas verticais. Na ordem da D-15 (início, nome do paciente, id), cada bloco vai para a primeira trilha da esquerda que está livre no horário dele. Todos os blocos do grupo têm a mesma largura: a da coluna dividida pelo número de trilhas do grupo. Um bloco sem sobreposição ocupa a coluna inteira.
  3. **Quem entra:** só os blocos visíveis depois dos filtros. Uma consulta escondida pelo filtro não ocupa trilha. Uma Cancelada visível ocupa trilha como qualquer outra.
  4. **Mesmo profissional sobreposto** (dado vindo da API; a tela não deixa criar, D-26): segue a mesma regra, sem alerta nem marcação a mais.
  5. Não há limite de trilhas. Com muitas trilhas, o texto é cortado (D-70, item 2) e o nome acessível continua inteiro.
- **Motivo:** dois profissionais no mesmo horário é o caso comum da clínica, e os dois blocos precisam aparecer inteiros, sem um esconder o outro. Trilhas lado a lado são o padrão dos calendários conhecidos e têm uma regra simples de testar. A ordem da D-15 deixa o resultado sempre igual para os mesmos dados.
- **Consequência que aceitamos:** a 760 px, com três trilhas, cada bloco tem uns 30 px de largura e mostra pouco texto.
- **Impacto no código:** parte da função pura da D-70.
- **Impacto nos testes:** CA-311 e CA-312 (história 07).

## D-72. Consulta fora da faixa das 08:00 às 18:00

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. **A faixa estica:** se alguma consulta da semana mostrada começa antes das 08:00 ou termina depois das 18:00, a grade daquela semana começa na meia hora cheia anterior ao início mais cedo e termina na meia hora cheia seguinte ao fim mais tarde. Exemplos: uma consulta às 07:15 faz a grade começar às 07:00; uma que termina às 18:15 faz a grade ir até 18:30. A conta usa todas as consultas da semana com data válida, com ou sem filtro, para a grade não mudar de altura quando a recepção filtra. No celular vale a mesma faixa da semana (D-76).
  2. **Faixas fora do atendimento** (antes das 08:00 e a partir das 18:00) aparecem listradas em cinza, com o rótulo de hora, e nunca aceitam soltar (D-74; o motivo é "Horário fora do atendimento da clínica.", D-24, item 5).
  3. **O bloco** aparece inteiro e se comporta como qualquer outro: abre o menu e, se Remarcar estiver habilitado (D-61, item 2), pode ser arrastado para uma faixa válida.
  4. Na semana sem consultas fora do horário, a grade volta a ser das 08:00 às 18:00.
  5. A grade nunca passa da meia-noite: uma consulta que atravessa a meia-noite é cortada no fim do dia dela.
- **Motivo:** esconder uma consulta que existe é o pior erro de uma agenda. Esticar a grade mostra a consulta no lugar certo sem criar uma área especial ("antes das 08:00") com regras próprias. Esticar só a semana que precisa mantém a grade normal compacta.
- **Impacto no código:** a faixa de horas da semana sai de uma função pura em `lib/`, ao lado de `CLINIC_OPEN_HOUR` e `CLINIC_CLOSE_HOUR`.
- **Impacto nos testes:** CA-313 (história 07).

## D-73. O bloco é o botão do menu ⋯

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25. Muda a D-64, item 1, só na grade: lá o bloco inteiro abre o menu e também arrasta.
- **Decisão:**
  1. **Botão:** cada bloco é o botão do menu ⋯ da consulta, com o mesmo menu, as mesmas ações e as mesmas regras da lista (`aria-haspopup="menu"`, `aria-expanded`, D-07, D-08, D-21). Clique, Enter, Espaço ou seta para baixo abrem o menu; seta para cima abre no último item habilitado (D-21, item 3). Esc fecha e devolve o foco ao bloco.
  2. **Arraste e clique no mesmo bloco:** com mouse ou caneta, mover 5 px ou mais com o botão apertado começa o arraste (D-64, item 2); soltar sem chegar a isso é um clique e abre o menu. No toque, tocar abre o menu e segurar parado por 400 ms começa o arraste (D-64, item 3). Um arraste nunca abre o menu ao soltar. Bloco de consulta que não arrasta (Cancelada, Realizada) só abre o menu.
  3. **Tab:** cada bloco é uma parada, na ordem das colunas (segunda a domingo) e, dentro de cada coluna, na ordem da D-15. Não há navegação por setas entre blocos: ← e → continuam sendo os atalhos de semana (D-37), e com o foco num bloco valem como valem com o foco num ⋯ fechado (D-38, consequência).
  4. **Salvando:** o bloco tem `aria-disabled="true"`, continua focável, não abre o menu e não arrasta (D-27, item 9; D-61, item 2).
  5. **Foco depois de uma ação** (a D-19 lida na grade): se o bloco continua na grade, mesmo em outro lugar, o foco vai para ele. Se ele saiu (pelo filtro, ou remarcado para outra semana), vai para o bloco seguinte na ordem do Tab, senão para o anterior, senão para o título "Horários · …". Depois de soltar, o foco vai sem rolar a página (D-66, item 4). Na recusa da D-63 e ao cancelar o arraste, o foco não se move.
  6. **Nova consulta na grade:** a "lista" da D-47 são os blocos visíveis. O foco vai para o bloco novo, se ele aparece; senão, para "Nova consulta". O "Ver consulta" aparece quando o bloco não está visível (D-47, item 5).
- **Motivo:** um ⋯ separado dentro de um bloco de 30 px de largura (D-71) não teria área nenhuma para clicar e deixaria o resto do bloco sem função. Fazer o bloco inteiro abrir o menu dá o maior alvo possível, inclusive no toque, e é como os calendários conhecidos funcionam. O limiar de 5 px e o segurar de 400 ms já separam clique e arraste na história 06. Uma parada de Tab por bloco é o mesmo modelo da lista (uma por ⋯) e não traz um padrão de teclado novo.
- **Consequência que aceitamos:** numa semana cheia, a grade tem mais paradas de Tab do que a lista de um dia (umas 25 contra umas 4).
- **Impacto no código:** `ActionMenu` passa a poder usar o bloco como botão. `useAppointmentDrag` hoje ignora o `pointerdown` em botões (`INTERACTIVE_SELECTOR`); na grade, o bloco é botão e alvo do gesto ao mesmo tempo, e o clique que vem depois de um arraste precisa ser descartado. O cálculo do foco reaproveita `focusTargetAfterAction` com a ordem dos blocos.
- **Impacto nos testes:** CA-317 a CA-321 (história 07).

## D-74. Arrastar na grade: alvo, encaixe e novo início

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25. Amplia a D-62 e a D-63 para a grade; nada muda na visão da semana.
- **Decisão:**
  1. **O que arrasta:** o mesmo da D-61, item 2 (Remarcar habilitado e nenhuma ação salvando).
  2. **Alvos:** qualquer faixa de 30 minutos de qualquer coluna da semana mostrada (no celular, do dia mostrado, D-76). O topo das colunas, a coluna de horas, os filtros, o cabeçalho e o que fica fora do card não são alvo: soltar ali cancela sem fazer nada (D-62, item 3). Não há soltar em outra semana.
  3. **Encaixe:** o bloco guarda o ponto onde foi pego. O novo horário é a altura do topo do bloco (a posição do ponteiro menos a distância entre o ponto pego e o topo), arredondada para a meia hora mais próxima; no meio exato, arredonda para a meia hora seguinte. Se o topo ficaria acima da primeira faixa, vale a primeira; abaixo da última, a última. O dia é o da coluna sob o ponteiro.
  4. **Novo início:** o dia e o horário de parede do encaixe, em São Paulo (`rescheduleStart`, D-01), em qualquer fuso do navegador. A duração e o profissional não mudam. Uma consulta que começava fora do passo (08:15) passa a começar no horário do encaixe.
  5. **Origem:** se o novo início é igual ao atual, soltar não faz nada: nenhuma validação, nenhuma chamada e nenhum aviso (como a D-62, item 2).
  6. **Validação e caminho:** os da D-63, itens 2 a 6, com o dia e o horário do encaixe: `validateReschedule` com o `now` do soltar e as consultas da semana em cache (passado, domingo, feriado, horário fora da lista da duração e conflito com o mesmo profissional). A recusa usa o mesmo texto ("A consulta de {paciente} não foi remarcada para {dia}, {hora}. {motivo}") e o mesmo "Revisar". Se passa, segue a D-61, item 3: a consulta muda na hora, com "Aguardando confirmação" (D-02), "Salvando…", aviso só com a resposta, volta atrás com alerta e "Revisar" na falha ou na recusa da API (D-60, itens 4 a 7). Nenhum método novo na `AgendaApi`.
  7. **Mesmo dia, outro horário:** o bloco muda de lugar na mesma coluna na hora e mostra "Salvando…" até a resposta.
  8. **Gesto:** valem a D-64, itens 2, 3 e 5 a 8 (limiar, segurar no toque, cancelamentos, Esc, atalhos parados, rolagem automática da página na vertical, nenhum texto selecionado), e a D-67 (Pointer Events, sem biblioteca).
- **Motivo:** a issue pede soltar em qualquer dia e horário, com encaixe de 30 minutos. Guardar o ponto pego faz o bloco não pular quando a recepção o pega pela metade de baixo, e a prévia da D-75 mostra antes de soltar onde ele vai cair. Usar a mesma validação e o mesmo caminho do modal é a garantia de que o arraste nunca fura uma regra do menu, que é o que a D-61 já exige.
- **Consequência que aceitamos:** uma consulta que estava fora do passo (08:15) não pode ser arrastada para outro horário fora do passo; para isso não há caminho, nem no modal (D-24).
- **Impacto no código:** funções puras em `lib/` para a faixa sob o ponteiro (com o encaixe e o ponto pego) e para o estado de cada faixa durante o arraste, ao lado de `dropTarget` e `dragDayStates` de `lib/drag-target.ts`, chamando `validateReschedule` com o horário da faixa em vez do horário atual. No soltar, a tela chama o mesmo `saveReschedule` da D-61.
- **Impacto nos testes:** CA-322 a CA-332 e CA-335 (história 07).

## D-75. Aparência durante o arraste na grade

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25. Segue a D-65; o que muda é que o alvo é uma faixa da grade, e não um dia da faixa de dias.
- **Decisão:**
  1. **Bloco de origem:** continua no lugar, com fundo cinza e contorno tracejado, sem esmaecer o texto (D-65, item 2).
  2. **Prévia no lugar do encaixe:** com o ponteiro sobre uma coluna, aparece um bloco de prévia na coluna e no horário do encaixe (D-74, item 3), com a altura da duração. Alvo válido: borda de destaque forte e o texto "{novo horário} · {paciente}" ("10:00 · Paula Reis"). Alvo inválido: listrado, com o texto "Indisponível", e o cursor `not-allowed`. Na origem e fora das colunas não há prévia. A grade não usa o fantasma que segue o ponteiro (D-65, item 1): a prévia já mostra onde a consulta vai cair.
  3. **Indisponíveis em toda a grade:** desde o começo do arraste, cada faixa em que a consulta não pode começar (passado, domingo, feriado, horário fora da lista da duração, conflito com o mesmo profissional) fica listrada. As faixas válidas ficam sem marca. O padrão listrado não é só cor (WCAG 1.4.1). O estado é calculado com o `now` do começo do arraste; ao soltar vale o `now` do soltar (D-63, item 3).
  4. "Indisponível" e o texto da prévia são `aria-hidden`; nenhum nome acessível muda durante o arraste (D-65, item 6).
  5. **Cursor:** `grab` sobre um bloco que arrasta, `grabbing` durante o arraste, `not-allowed` sobre alvo inválido (D-65, item 5).
  6. Sem animação (D-65, item 7).
- **Motivo:** a issue pede que horários passados, conflitos, domingo e feriado apareçam como indisponíveis durante o arraste. Marcar a grade inteira desde o começo mostra para onde a consulta pode ir antes de a recepção escolher. Uma prévia encaixada diz o horário exato do soltar, coisa que um fantasma solto não diz.
- **Impacto no código:** a grade recebe o estado de cada faixa e a faixa sob o ponteiro; o bloco recebe se arrasta e se está sendo arrastado. A spec visual fica em `docs/design/` (arquivo a cargo do designer), só com tokens que já existem.
- **Impacto nos testes:** CA-333 e CA-334 (história 07).

## D-76. Grade de horários no celular, abaixo de 760 px

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25.
- **Decisão:**
  1. **Um dia por vez:** a faixa de dias da visão da semana continua no alto (com a contagem da D-13 e as mesmas regras de toque e rolagem), e escolher um dia muda o `dia` da URL (D-14). Abaixo dela, a grade mostra só esse dia: a coluna de horas e uma coluna. O título do card é "Horários · sex, 18 dez".
  2. **Busca e vazio:** a busca vale para o dia mostrado, como na lista (D-16 ao pé da letra). Quando nenhum bloco do dia passa pelos filtros, o texto e o botão acima da grade são os do vazio da lista do dia (`emptyStateFor`), e não os da semana (D-69, item 7).
  3. **Arrastar muda só o horário:** o dia é sempre o mostrado. Mover o dedo na horizontal não muda o dia, e a faixa de dias não é alvo (soltar sobre ela cancela sem fazer nada). Para outro dia, a recepção usa "Remarcar" no menu, ou a visão da semana, em que se solta na faixa (D-62).
  4. **Rolagem automática:** só a da página, na vertical (D-64, item 7). A faixa de dias não rola durante o arraste.
  5. **Tamanhos:** cada faixa de 30 minutos tem pelo menos 48 px de altura, então um bloco de 30 minutos tem pelo menos 44 px (D-30). Um bloco de menos de 30 minutos, ou estreito por causa de trilhas (D-71), fica abaixo de 44 px: é uma exceção como a da D-57, item 5, e passa na WCAG 2.5.8 (mínimo de 24 px).
  6. A 320 px nada rola na horizontal.
  7. **Trocar de dia** pela faixa cria uma entrada no histórico (D-14, item 6) e a região viva anuncia o dia como na lista (D-40, item 2).
- **Motivo:** sete colunas a 320 px dariam uns 38 px por dia, sem lugar para nome nem horário. Um dia por vez com a faixa que a recepção já conhece é o que a issue pede. Prender o arraste ao dia evita um gesto que cruza a tela inteira com o dedo, e a semana já tem o arraste para a faixa.
- **Impacto no código:** a grade recebe os dias que mostra (7 ou 1) pela largura. Se a escolha for por CSS, os critérios de celular rodam no navegador (Playwright).
- **Impacto nos testes:** CA-336 a CA-338 (história 07).

## D-77. Almoço e expediente por profissional ficam fora desta história

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25. A história 08 respondeu ao item 3 (D-84).
- **Decisão:**
  1. A grade usa só o horário da clínica: das 08:00 às 18:00, de segunda a sábado (D-24), sem domingos e feriados (D-12). Ela não desenha almoço nem expediente por profissional, e não marca indisponível por causa deles durante o arraste.
  2. Se a API recusar um horário por um motivo que a tela não conhece (almoço, fora do expediente do profissional), vale a recusa da API da D-60, item 5: a consulta volta, aparece o alerta e o "Revisar".
  3. Quando a tela receber a disponibilidade por profissional, a marcação de indisponível da D-75 pode passar a usá-la. Isso é decisão da história de integração, não desta.
- **Motivo:** o front não tem esses dados hoje. O expediente com almoço existe só no backend (API-D-19: a Dra. Ana tem almoço das 12:00 às 14:00 e o Dr. Bruno atende das 09:00 às 15:00, sem almoço). Como cada coluna mistura profissionais, uma faixa de almoço da clínica seria uma regra inventada e estaria errada para o Dr. Bruno.
- **Consequência que aceitamos:** com a tela ligada ao backend, soltar a consulta da Dra. Ana às 12:30 parece válido, muda de lugar e volta com o alerta.
- **Impacto no código:** nenhum nesta história.
- **Impacto nos testes:** CA-342 (história 07).

## D-78. Estrutura acessível e anúncios da grade

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25. Segue a D-66 para o arraste.
- **Decisão:**
  1. **Estrutura:** a grade não é `role="grid"`, porque não tem navegação por setas (D-73, item 3). Cada coluna é uma `section` com um título `h3` (visível, completado por texto só para leitor de tela) cujo nome é "{Dia da semana}, {dia} de {mês}, {contagem falada}[, hoje][, feriado: {nome}][, sem atendimento]". Exemplos: "Sexta, 18 de dezembro, 1 consulta, hoje"; "Domingo, 20 de dezembro, nenhuma consulta, sem atendimento". Dentro da seção, os blocos visíveis ficam numa lista (`ul`), na ordem da D-15; sem blocos, não há lista. Rótulos de hora, linhas, linha de "agora", faixas fora do atendimento e marcas de arraste são `aria-hidden`.
  2. **Anúncio:** a região `aria-live="polite"` que já existe (D-40, item 2) fala, depois de trocar de visão, de semana ou de filtro: "{N} consultas na semana de 14 a 20 de dezembro", "1 consulta na semana de …", "Nenhuma consulta na semana de …" e, com busca, "Nenhuma consulta para “{termo}” na semana de …". N é o número de blocos visíveis. Semana que cruza meses: "na semana de 28 de dezembro a 3 de janeiro". No celular, trocar de dia fala a frase da lista ("1 consulta em sexta, 18 de dezembro").
  3. **Arraste:** nada novo (D-66, itens 1 a 3). O "Remarcar" do menu continua sendo o caminho sem arraste (WCAG 2.5.7), e só o resultado é anunciado.
  4. Nenhuma região viva nova.
- **Motivo:** sem setas, uma grade ARIA prometeria uma navegação que não existe. Títulos por dia e listas de blocos são lidos como a lista do dia, que o leitor de tela já percorre bem. O anúncio repete a forma da frase da semana e do mês ("N consultas em …").
- **Impacto no código:** textos novos em `lib/agenda-view.ts`, ao lado de `listAnnouncement`.
- **Impacto nos testes:** CA-339 a CA-341 (história 07).

## D-80. Como a página escolhe entre a API fake e a API real

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08).
- **Decisão:**
  1. A página lê `NEXT_PUBLIC_API_URL` num lugar só. Ausente, vazia ou só com espaços: usa a API fake, exatamente como hoje (`createDefaultApi`).
  2. Um endereço válido com `http://` ou `https://`: usa o adaptador HTTP. A barra final é ignorada, para nunca sair barra dupla nos pedidos.
  3. Qualquer outro valor (sem protocolo, outro protocolo, texto que não é URL): usa a API fake e mostra o aviso de endereço inválido (D-81, item 2). Nunca cai na fake em silêncio.
  4. `NEXT_PUBLIC_CLINIC_ID` é opcional. Sem ela, vale o id da clínica do seed (`11111111-1111-4111-8111-111111111111`). A tela não confere o formato: um id errado dá 404 na API e vira erro de carga.
  5. As duas variáveis entram no código na hora do `next dev` ou do `next build`. Trocar o valor pede reiniciar o `dev` ou fazer outro build.
  6. A interface `AgendaApi`, a API fake e o `AgendaScreen` não mudam. Só a escolha da API em `app/agenda-route.tsx` muda. O adaptador HTTP implementa todos os métodos, inclusive os opcionais `undoCancellation` e `createAppointment`.
- **Motivo:** é o menor caminho para uma integração de verdade. A fake como padrão mantém todos os testes e a versão da Vercel como estão. A `AgendaApi` já foi pensada como o único ponto de troca (comentário do topo de `lib/api.ts`). Um endereço errado que caísse na fake sem aviso faria quem avalia achar que está vendo a API.
- **Impacto no código:** uma função que lê a configuração e devolve a API da página, no lugar de `createDefaultApi` em `AgendaRoute`. Um `apps/web/.env.example` com as duas variáveis comentadas.
- **Impacto nos testes:** CA-401 a CA-404 (história 08).

## D-81. Aviso de que a agenda está usando a API

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08).
- **Decisão:**
  1. No modo API, aparece no topo da agenda, no mesmo lugar e com o mesmo estilo do aviso da simulação de falhas (D-29, item 3), o texto "Dados da API em {endereço}. As mudanças ficam salvas no banco.", com o endereço sem a barra final.
  2. Com endereço inválido (D-80, item 3): "Endereço da API inválido ({valor}). A agenda usa os dados de exemplo.".
  3. Com a clínica fora do fuso de São Paulo (D-82, item 7), o aviso do item 1 ganha "A clínica da API está no fuso {fuso}. A agenda só funciona no fuso de São Paulo.".
  4. Com o relógio da API diferente do navegador, o aviso ganha a frase da D-83, item 4.
  5. O aviso não é região viva, não tem link nem botão e não entra na ordem do Tab. Com a simulação de falhas ligada, os dois aparecem, primeiro o de modo.
  6. No modo fake não aparece nada novo.
- **Motivo:** quem avalia precisa saber qual API está vendo, e a frase "ficam salvas no banco" explica por que recarregar não desfaz nada. Sem link e sem região viva, o aviso não muda a ordem do Tab nem os anúncios que as histórias anteriores testam.
- **Impacto no código:** textos novos e um bloco no topo do `AgendaScreen` ou da rota, a cargo do planejamento.
- **Impacto nos testes:** CA-402, CA-403, CA-408 e CA-419 (história 08).

## D-82. Do formato da API para o modelo do front

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08). Depende da API-D-24 e da API-D-29.
- **Decisão:**
  1. **Status:** `scheduled` vira `awaiting_confirmation`. `confirmed`, `completed`, `cancelled` e `no_show` ficam iguais. O caminho inverso vale ao enviar.
  2. **Início:** o `start` da API, com offset, vira o instante em ISO UTC (`toISOString()`), como pede o tipo `IsoUtcDateTime` (D-01). Ao enviar, o adaptador manda ISO UTC com `Z`, que a API aceita (API-D-14, item 2).
  3. **Telefone:** `patientPhone` é sempre `""`. A API não guarda telefone (LGPD), e a tela não mostra telefone (D-42, item 5).
  4. **Id, profissional e duração:** como vêm. Os ids são UUID.
  5. **Campos a mais** (`end`, `serviceId`, `cancelledAt`, `cancellationReason`, `override`) não entram no `Appointment`. O tipo não muda.
  6. **Profissionais:** os de `GET /clinics/:id`, na ordem da API, com `id`, `name` e `specialty`.
  7. **Fuso:** se `timeZone` da clínica não é `America/Sao_Paulo`, `listProfessionals` e `listAppointments` rejeitam com erro de carga, nenhuma consulta é pedida, e o aviso diz o motivo (D-81, item 3).
  8. **Consulta que o front não entende** (status fora dos cinco, `start` que não é data) fica de fora da lista, como a fake já faz com `start` inválido (D-11).
  9. Um link antigo com `prof=prof-1` no modo API é corrigido pela regra de sempre (D-14), porque `prof-1` não está entre os profissionais da API.
- **Motivo:** o adaptador é o único lugar que conhece o formato da API. A tela, as regras e os testes continuam falando só o modelo do front. A agenda inteira assume o fuso de São Paulo (D-01), então uma clínica em outro fuso mostraria horários errados sem nenhum aviso. Recusar é mais honesto.
- **Impacto no código:** funções puras de conversão no adaptador, testadas sem rede.
- **Impacto nos testes:** CA-405 a CA-409, CA-410 e CA-413 (história 08).

## D-83. O "agora" no modo API

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08).
- **Decisão:**
  1. A tela continua com o relógio de `lib/clock.ts`, e as regras dela (menu, validação dos modais, arraste) usam esse relógio.
  2. O `now` que a tela passa ao adaptador não vai para a API. A API decide com o relógio dela (API-D-25).
  3. No modo integrado, a API roda sem `API_NOW`. O README diz isso.
  4. Se o `now` da clínica (API-D-29) difere do relógio do navegador em mais de 5 minutos na carga, o aviso de modo ganha "O relógio da API está em {dia da semana}, {dia} {mês}, {hora}, diferente do seu. Algumas ações podem ser recusadas.". A tela nunca troca o próprio relógio pelo da API.
- **Motivo:** a semana que a tela abre depende do relógio antes de qualquer resposta da API (D-14). Trocar o relógio da tela pelo da API pediria esperar a API para desenhar a agenda. O relógio fixo do `API_NOW` também não anda, enquanto o da tela anda. O relógio real nos dois lados é o caso normal, e o aviso cobre quem esquecer o `API_NOW` ligado. 5 minutos absorvem a diferença comum entre duas máquinas.
- **Consequência que aceitamos:** perto do início de uma consulta, a tela pode oferecer uma ação que a API recusa. A API decide, e a tela faz a volta atrás com o motivo (D-27, item 6).
- **Impacto no código:** nenhum no relógio. Só a comparação para o aviso.
- **Impacto nos testes:** CA-410 e CA-419 (história 08).

## D-84. Recusas, falhas e as regras que só a API conhece

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08). Responde ao item 3 da D-77.
- **Decisão:**
  1. As regras da tela continuam como conferência antes de mudar (D-07, D-23 a D-26, D-45, D-60, D-63). A API é quem decide.
  2. **O que só a API sabe:** o expediente de cada profissional (almoço da Dra. Ana, dias e horas do Dr. Bruno), a antecedência de 120 minutos, o horizonte de 90 dias e os bloqueios. Escolher um desses horários muda a tela, a API recusa, e vale a volta atrás com "Revisar" da D-46 e da D-60, com a mensagem da API no campo. É o mesmo caminho que a D-77 prevê para a grade.
  3. **O que só a tela sabe:** os feriados nacionais (D-12) e a lista de horários da D-24. A tela recusa antes, sem chamar a API, como hoje.
  4. **Campo de cada recusa:** `IN_THE_PAST` vai para Data se o dia é antes de hoje e para Horário se é hoje. `TOO_SOON`, `OUTSIDE_WORKING_HOURS`, `SAME_START` e `SLOT_TAKEN` vão para Horário. `BEYOND_HORIZON`, `CLINIC_BLOCKED` e `PROFESSIONAL_BLOCKED` vão para Data. `VALIDATION_ERROR` em `patientName` vai para Paciente, e `PROFESSIONAL_NOT_FOUND` para Profissional. `TRANSITION_NOT_ALLOWED`, `UNDO_NOT_ALLOWED` e qualquer outro 409 ou 422 são recusa sem campo.
  5. **Texto:** a mensagem da API, sem mudança. A tela já põe o ponto final quando falta (D-28, item 3). Quando quem recusa o conflito é a API, o texto é "Horário já ocupado." e não o da D-26.
  6. **Falha, não recusa:** `fetch` rejeitado, resposta 5xx, corpo que não é JSON, corpo fora do formato esperado, resposta que não chega em 10 segundos e qualquer outro 400. As alterações rejeitam com o texto de `SAVE_ERROR_MESSAGE`, e as leituras com o de `LOAD_ERROR_MESSAGE`. 404 `APPOINTMENT_NOT_FOUND` numa alteração rejeita com `NOT_FOUND_MESSAGE`, e no desfazer vira a recusa `UNDO_REFUSED_MESSAGE`, como a fake.
  7. **Fora:** usar `GET /professionals/:id/availability` nos modais para oferecer só horários livres.
- **Motivo:** a volta atrás com "Revisar" já existe e já está testada. Ela é o jeito certo de tratar uma regra que a tela não conhece, sem copiar para o front o expediente de cada profissional. O campo de cada código segue o que a D-23, a D-25 e a D-45 já dizem para os erros parecidos. Um 400 que não é do nome é erro do adaptador, não da recepção, por isso conta como falha.
- **Consequência que aceitamos:** no modo API, um horário de almoço da Dra. Ana muda de lugar e volta com "Revisar". Quem resolve isso de vez é a disponibilidade nos modais, numa história própria.
- **Complemento (revisão da história 08, 2026-12-25):** os itens 8 a 12 valem junto com os de cima.
  - **8. Releitura depois de falha no modo API.** Uma falha do item 6 (rede, 5xx, 10 segundos sem resposta) não é recusa: o servidor pode ter gravado antes de a resposta se perder. Depois da volta atrás de sempre (D-27, D-46, D-60), com os mesmos textos ("Nada foi salvo"...), a tela invalida e relê as semanas envolvidas: a de origem e a de destino na remarcação, a da criação, e a da consulta ao confirmar, marcar como realizada ou falta, cancelar e desfazer. Vale também para uma semana já vista que está fora da tela: ela é relida quando voltar a aparecer, mesmo dentro dos 60 segundos de `staleTime`. Se a releitura também falhar, a agenda continua com os dados de antes, sem bloco de erro. Na API fake a falha nunca grava, então nada é relido, e ela não muda.
  - **9. A releitura espera as alterações pendentes.** Enquanto outra consulta ainda salva, a releitura fica adiada até não haver nenhuma pendente: a semana relida traria por cima a versão de antes da consulta que ainda salva e apagaria o otimista dela (D-27). Uma releitura cancelada por uma alteração nova volta para a fila.
  - **10. `SLOT_TAKEN` relê a semana de destino.** Em remarcar, criar e desfazer, a recusa `SLOT_TAKEN` diz que outra consulta ocupou o horário: a tela relê a semana de destino (a do horário pedido; no desfazer, a da consulta), para a consulta que ocupou aparecer. As outras recusas não releem nada. Para isso, `ActionRefusedError` ganha um `code` opcional com o código da API (terceiro argumento do construtor, `{ code }`). A fake e as regras da tela não mandam código, e quem já usa a classe não muda.
  - **11. O `start` precisa dizer o fuso.** Uma consulta só é aceita com `start` em ISO 8601 com data, hora e `Z` ou `±HH:MM` (D-82, item 2). Sem isso, a hora dependeria do fuso de quem abre a página, e ela fica de fora como no D-82, item 8. Vale para a semana e para a resposta das alterações; uma alteração com resposta assim conta como falha.
  - **12. Aviso de modo depois de "Tentar de novo".** O "Tentar de novo" de carga também relê os profissionais e a clínica quando elas falharam, e o aviso de modo ganha as frases de fuso e de relógio (D-81, itens 3 e 4) assim que a clínica chega, inclusive quando a clínica está em outro fuso e a agenda continua em erro. O relógio da API é comparado com o relógio da tela no instante em que a clínica chegou, e não com o da abertura.
- **Impacto no código:** a tradução de erros fica no adaptador. Os textos de `lib/api.ts` são reaproveitados. A regra de quais semanas reler fica em `lib/reread-after-error.ts`, pura; o hook das ações (`useAppointmentAction`) só a aplica, com a opção `failureMayHaveSaved` que a rota liga no modo API.
- **Impacto nos testes:** CA-416 a CA-418 (história 08). O complemento é conferido em `agenda-api-mode-recovery.test.tsx`, `agenda-api-mode-clinic.test.tsx` e `http-api-read.test.ts`.

## D-85. Nova consulta no modo API

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08). Mantém a D-42 no modo API.
- **Decisão:**
  1. O adaptador manda o `serviceId` do serviço da clínica com 30 minutos (`DEFAULT_APPOINTMENT_MINUTES`). Se houver mais de um, vale o primeiro na ordem da API. Assim a consulta tem 30 minutos com qualquer profissional, inclusive o Dr. Bruno, que tem 45 de padrão.
  2. Sem serviço de 30 minutos, o adaptador recusa sem pedido, com "A clínica não tem um serviço de 30 minutos." e sem campo.
  3. Antes de enviar, o adaptador confere a forma com a mesma função pura da D-45, sem as outras consultas: o conflito é da API.
  4. Vai o nome normalizado (D-43) e o início em ISO UTC. O encaixe (`override`) não é enviado.
  5. O id é o UUID que a API devolve. Os ids `nova-001` (D-42, item 4) valem só na fake.
- **Motivo:** a D-42 promete 30 minutos e a descrição do modal diz isso. Sem o serviço, o Dr. Bruno criaria consultas de 45 minutos que a tela anunciou como de 30.
- **Impacto no código:** o adaptador guarda os serviços lidos em `GET /clinics/:id`.
- **Impacto nos testes:** CA-414 e CA-415 (história 08).

## D-86. Motivo do cancelamento no modo API

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08), com o motivo fixo.
- **Decisão:**
  1. Todo cancelamento pelo adaptador manda o motivo fixo "Cancelada pela recepção na agenda.".
  2. O diálogo da D-22 não muda. A API fake não muda.
- **Motivo:** o backend exige motivo (API-D-17, item 6), e o diálogo de cancelar não tem campo. Um campo novo mudaria a D-22, os CA-117 a CA-121, o foco do diálogo e a API fake, e atrasaria a integração.
- **Consequência que aceitamos:** o banco registra que a recepção cancelou pela agenda, não o motivo real.
- **Alternativa:** um campo "Motivo" opcional ou obrigatório no diálogo da D-22, numa história própria.
- **Impacto no código:** uma constante no adaptador.
- **Impacto nos testes:** CA-411 (história 08).

## D-87. Desfazer no modo API

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08). Depende da API-D-26 e da API-D-28.
- **Decisão:**
  1. `undoCancellation` chama `POST /appointments/:id/undo-cancellation`. Quem guarda o status anterior continua sendo a API (D-35, item 2), agora no banco.
  2. Recusas, sem botão (D-35, item 8): "Este cancelamento não pode mais ser desfeito." (`UNDO_NOT_ALLOWED`) e "Horário já ocupado." (`SLOT_TAKEN`).
  3. A consequência aceita na D-35 (o desfazer não confere conflito) não vale no modo API: o banco confere.
  4. O resto da D-34 e da D-35 não muda: o botão vive o tempo do aviso.
- **Motivo:** é a D-35 com a anotação no banco em vez da memória. A constraint fecha o buraco que a fake deixava.
- **Impacto no código:** um método no adaptador.
- **Impacto nos testes:** CA-412 (história 08).

## D-88. Simulação de falhas e latência no modo API

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08). Estende a D-29.
- **Decisão:**
  1. `?falhas=1` também vale no modo API. Um invólucro em volta do adaptador sorteia na hora da chamada e, se cair na falha, rejeita com `SAVE_ERROR_MESSAGE` **sem enviar o pedido**. Vale só para as alterações (D-29, item 2).
  2. O modo API não tem espera artificial. A fake continua com os 400 ms de hoje.
- **Motivo:** falhar antes de enviar é o único jeito honesto: nada foi salvo, então a volta atrás mostra a verdade. Falhar depois de enviar mostraria "a consulta voltou" para algo que o banco gravou.
- **Impacto no código:** o invólucro recebe a taxa e o sorteio injetável, como a fake.
- **Impacto nos testes:** CA-420 (história 08).

## D-89. Deploy e como rodar os dois juntos

- **Data:** 2026-12-25
- **Situação:** Aprovada (2026-12-25): o backend não é publicado, a Vercel continua com a API fake.
- **Decisão:**
  1. O projeto da Vercel continua sem `NEXT_PUBLIC_API_URL`, e a versão publicada continua com a fake. Nada muda na Vercel.
  2. O backend e o banco não são publicados nesta história.
  3. Rodar junto, na máquina: Postgres, migração e seed de demonstração (API-D-31), `npm run dev:api` num terminal e `NEXT_PUBLIC_API_URL=http://localhost:3001 npm run dev` no outro. Sem dependência nova para subir os dois num comando só.
  4. O CORS padrão do backend aceita `http://localhost:3000` (API-D-30). Abrir o front por outro endereço pede `CORS_ORIGINS`, e o README diz isso.
- **Motivo:** publicar a API pede hospedagem para ela e para o Postgres, segredos e manutenção. Sem login, a agenda publicada ficaria aberta para qualquer um gravar e apagar dados. A fake na Vercel mantém a demonstração estável para quem avalia.
- **Impacto no código:** nenhum no build. README e `.env.example`.
- **Impacto nos testes:** CA-422 e CA-423 (história 08).

## D-90. Como a integração é testada

- **Data:** 2026-12-25
- **Situação:** Aprovada em 2026-12-25 (história 08).
- **Decisão:**
  1. Todos os testes que já existem continuam com a API fake, sem mudar nenhum valor esperado.
  2. O adaptador é testado com um `fetch` injetado: pedidos (método, URL, cabeçalhos, corpo), conversão do modelo, recusas, falhas e tempo esgotado, também com `TZ=UTC` e `TZ=Asia/Tokyo`. Sem rede e sem servidor.
  3. Um teste no navegador, de ponta a ponta, roda só com `E2E_API_URL` definida, e é pulado com aviso sem ela. Um job de CI com Postgres, API e front pode rodá-lo. É a última tarefa da história e pode sair se atrasar.
  4. O backend testa as rotas novas com `bun test`, como na história 01.
- **Motivo:** os testes de hoje são o que garante as histórias 01 a 06 e não podem depender de banco. O `fetch` injetado prova o contrato dos dois lados sem subir nada. O teste de ponta a ponta prova que o CORS, a persistência e a recarga funcionam de verdade.
- **Impacto no código:** o adaptador recebe o `fetch` por parâmetro. Uma variável nova no Playwright.
- **Impacto nos testes:** CA-421 e CA-425 (história 08).
