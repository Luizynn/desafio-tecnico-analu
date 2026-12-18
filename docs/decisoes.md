# Decisões de produto

Este arquivo guarda as decisões sobre o que o enunciado (`desafios/agenda-dropdown.md`) não diz.
Cada decisão tem data, o que foi decidido, o motivo e o que muda no código e nos testes.

Situação de cada decisão:

- **Aprovada**: já estava no plano de entrega.
- **Pendente de aval da Camila**: decidida pela PM nesta fase. Vale como padrão até a Camila aprovar ou mudar.

Termos usados aqui:

- **Status**: Aguardando confirmação, Confirmada, Realizada, Cancelada, Não compareceu.
- **Já passou**: a consulta está no passado em relação a `agora` (definição na D-01 e na D-04).
- **Fuso da clínica**: `America/Sao_Paulo`.

---

## D-01. "Já passou" usa o início da consulta, comparado como instante absoluto

- **Data:** 2026-12-18
- **Situação:** Aprovada (plano de entrega)
- **Decisão:** uma consulta "já passou" quando o **início** dela é anterior ou igual a `agora` (o caso de igualdade está na D-04). A comparação é feita entre instantes absolutos (milissegundos desde a época, sem fuso). O fim e a duração da consulta não entram na conta. As datas que aparecem na tela e o cálculo da semana usam sempre o fuso `America/Sao_Paulo`, não o fuso do navegador.
- **Motivo:** comparar instantes absolutos dá o mesmo resultado em qualquer fuso do navegador, então o fuso não pode causar erro nessa regra. Usar o início, e não o fim, é o que faz sentido para a clínica: depois que o horário marcado chega, não adianta mais pedir confirmação ao paciente, e a recepção já precisa poder marcar "Realizada" ou "Não compareceu".
- **Impacto no código:** a regra recebe `agora` como parâmetro (`Date` ou número) e nunca chama `new Date()` por conta própria. As consultas guardam o início com fuso explícito (ISO 8601 com offset, por exemplo `2026-12-18T14:00:00-03:00`, ou em UTC). Para formatar e agrupar por dia, use `Intl.DateTimeFormat` com `timeZone: "America/Sao_Paulo"`.
- **Impacto nos testes:** todo teste da regra passa um `agora` fixo. Pelo menos um teste roda com o processo em outro fuso (por exemplo `TZ=UTC` ou `TZ=Asia/Tokyo`) e precisa dar o mesmo resultado.

## D-02. Remarcar volta o status para "Aguardando confirmação"

- **Data:** 2026-12-18
- **Situação:** Aprovada (plano de entrega)
- **Decisão:** remarcar troca o início da consulta para a nova data e hora e coloca o status em "Aguardando confirmação", seja qual for o status anterior (Aguardando, Confirmada ou Não compareceu).
- **Motivo:** o paciente ainda não confirmou a nova data. Se a consulta continuasse "Confirmada", a clínica acharia que o paciente vem num horário que ele nunca aceitou.
- **Impacto no código:** a função de domínio `applyAction(appointment, "reschedule", now, newStart)` devolve uma nova consulta com `start = newStart` e `status = "awaiting_confirmation"`. Ela não altera o objeto recebido.
- **Impacto nos testes:** um caso para cada status de origem permitido (Aguardando, Confirmada, Não compareceu), sempre esperando "Aguardando confirmação" e o novo início.

## D-03. "Não compareceu" ainda pode ser remarcada ou cancelada

- **Data:** 2026-12-18
- **Situação:** Aprovada (plano de entrega)
- **Decisão:** a regra do enunciado vale ao pé da letra. Remarcar e Cancelar só ficam bloqueadas para "Cancelada" e "Realizada", então continuam habilitadas para "Não compareceu", no passado e no futuro.
- **Motivo:** o enunciado não abre exceção. E isso tem uso real: o paciente faltou e a clínica quer remarcar (caso mais comum) ou encerrar o atendimento cancelando.
- **Consequência que aceitamos:** cancelar uma consulta "Não compareceu" troca o status para "Cancelada", e a falta deixa de aparecer na tela. Como não existe histórico de status no escopo, aceitamos essa perda.
- **Impacto no código:** nenhuma exceção na regra. `podeRemarcar` e `podeCancelar` olham só se o status é Cancelada ou Realizada.
- **Impacto nos testes:** linhas 5 e 10 da tabela de ações (D-07).

## D-04. Consulta que começa exatamente agora conta como "já passou"

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** `jaPassou = inicio <= agora`. Quando `inicio === agora`, a consulta já passou.
- **Motivo:**
  1. Começou é o mesmo que já passou: no minuto marcado o paciente já devia estar na clínica, então pedir confirmação não faz mais sentido.
  2. Não fica nenhum instante sem ação. Se a igualdade contasse como futuro, no instante exato do início o menu ainda mostraria "Confirmar" e esconderia "Realizada" e "Não compareceu", que é justamente o que a recepção precisa nessa hora.
  3. Uma regra só (`<=`) é fácil de testar e de explicar.
- **Impacto no código:** uma única função `jaPassou(consulta, agora)` com `<=`. Todas as regras do menu usam essa função, e nenhuma faz a própria comparação.
- **Impacto nos testes:** três casos de fronteira com `agora` fixo: início 1 ms antes (passou), início igual (passou) e início 1 ms depois (não passou).

## D-05. A semana da clínica vai de segunda a domingo

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** a semana começa na **segunda-feira** e termina no **domingo**, com os dias contados no fuso `America/Sao_Paulo`. O botão "Hoje" leva para a semana que contém a data de hoje em São Paulo e seleciona esse dia. Uma consulta entra no dia (e na semana) da data do seu início em São Paulo, mesmo que no navegador ou em UTC seja outro dia.
- **Motivo:** a clínica funciona principalmente de segunda a sexta (às vezes sábado). Começar na segunda deixa os dias úteis juntos e o fim de semana no final da faixa. Também é o padrão ISO 8601. Começar no domingo poria um dia quase sempre vazio no começo da faixa.
- **Impacto no código:** uma função `semanaDe(data, fuso)` devolve as 7 datas (segunda a domingo) no formato `AAAA-MM-DD`, já no fuso da clínica. Navegar para a semana anterior ou a próxima soma ou subtrai 7 dias de calendário, sem somar milissegundos (assim não quebra em mudança de horário de verão, caso ela volte). Agrupar por dia usa a data local de São Paulo.
- **Impacto nos testes:** testes da semana com virada de ano, com consultas perto da meia-noite em São Paulo e com o processo rodando em outro fuso (critérios na história 01).

## D-06. Remarcar uma consulta "Confirmada" que já passou

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** vale a regra do enunciado. Remarcar fica habilitado e faz o mesmo que em qualquer outro caso (D-02): troca o início para a nova data e volta o status para "Aguardando confirmação". Não tem tratamento especial.
- **Motivo:** o enunciado permite, e existem casos reais: o profissional se atrasou, o paciente chegou atrasado e não foi atendido, ou a consulta não aconteceu e a recepção ainda não marcou nada. Nesses casos, remarcar é uma alternativa a "Realizada" ou "Não compareceu", e quem escolhe é a recepção. Bloquear seria criar uma regra que o enunciado não tem.
- **Impacto no código:** nenhum além da D-02 e da D-08.
- **Impacto nos testes:** linha 7 da tabela (D-07) e um teste de transição: Confirmada no passado, depois remarcar para o futuro, resulta em Aguardando confirmação com o novo início.

## D-07. Tabela de ações por status e passado/futuro (oráculo dos testes)

- **Data:** 2026-12-18
- **Situação:** derivada direto da regra do enunciado, junto com a D-01 e a D-04. Muda só se essas decisões mudarem.
- **Decisão:** a tabela abaixo é a fonte da verdade dos testes das regras do menu. "Passou" significa `inicio <= agora`.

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
  - As linhas 3 e 5 (Realizada ou Não compareceu no futuro) não aparecem usando o menu, porque essas ações exigem que a consulta já tenha passado. Mesmo assim elas podem existir nos dados mockados ou chegar de uma API. A tabela cobre esses casos para que a regra seja total, sem nenhuma combinação indefinida.
  - Nas linhas 3, 4, 8 e 9 todas as ações ficam desabilitadas. O menu continua abrindo e mostra as 5 ações desabilitadas, como pede o enunciado ("uma ação desabilitada aparece no menu, mas não pode ser escolhida").
- **Impacto no código:** a regra é uma função pura, `getAvailableActions(appointment, now)`, que devolve as 5 ações na ordem do menu, cada uma com `enabled` e, quando desabilitada, um `reason` em português para a interface mostrar. A interface só lê esse resultado.
- **Impacto nos testes:** um teste parametrizado (`it.each`) com as 10 linhas, conferindo as 5 ações de cada uma (50 verificações).

## D-08. Ação escolhida, status resultante e revalidação

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:**
  1. Status resultante de cada ação: Confirmar vira "Confirmada". Cancelar vira "Cancelada". Realizada vira "Realizada". Não compareceu vira "Não compareceu". Remarcar segue a D-02.
  2. O domínio confere a regra outra vez antes de aplicar a ação, usando o `agora` do momento do clique. Se a ação não estiver habilitada (porque a tela ficou desatualizada ou o horário passou com o menu aberto), a consulta não muda e a função devolve um erro que a interface pode mostrar.
  3. A interface calcula `agora` quando o menu abre, e não só quando a página carrega. Assim, uma tela que ficou aberta por horas mostra as ações certas.
- **Motivo:** o status de uma consulta pode mudar só porque o tempo passou (por exemplo, "Confirmar" deixa de valer no horário de início). Conferir de novo no domínio evita uma mudança que a regra proíbe, e deixa a regra isolada da interface, que é um dos pontos avaliados.
- **Impacto no código:** a função `applyAction(appointment, action, now, newStart?)` devolve `{ ok: true, appointment }` ou `{ ok: false, reason }`.
- **Impacto nos testes:** um teste para cada ação no caminho feliz, mais pelo menos um caso de rejeição (por exemplo, Confirmar com `agora` igual ao início, que a D-04 trata como já passou).

## D-09. A nova data de uma remarcação precisa estar no futuro

- **Data:** 2026-12-18
- **Situação:** Pendente de aval da Camila
- **Decisão:** `remarcar` só aceita `novoInicio > agora`. Se a nova data for no passado ou igual a agora, a função devolve erro e a consulta não muda. Enquanto o modal (bônus) não existir, escolher Remarcar aplica direto uma data sugerida: a mesma hora, 7 dias depois do início atual. Se essa data também já tiver passado, usa a mesma hora 7 dias depois de hoje (em São Paulo). Quando o modal existir, ele mostra essa sugestão como valor inicial e o usuário escolhe a data final.
- **Motivo:** remarcar para o passado criaria uma consulta "Aguardando confirmação" que já passou, o que não faz sentido. E o enunciado obriga Remarcar a mudar o status antes de o modal existir. Por isso precisamos de uma sugestão automática que não atrase a entrega do menu.
- **Impacto no código:** validação dentro de `remarcar`. A sugestão de data fica numa função pura separada (`sugerirNovoInicio(consulta, agora)`).
- **Impacto nos testes:** remarcar para o passado e para `agora` dá erro. Remarcar para o futuro dá certo. A sugestão é testada com consulta no futuro e com consulta já passada.
