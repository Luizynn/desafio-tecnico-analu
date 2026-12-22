# História 04. Bônus: confirmação ao cancelar, modal de remarcar, celular e atualização otimista

- **Data:** 2026-12-19
- **Issues:** #22 (confirmação ao cancelar), #23 (modal de remarcar), #24 (layout no celular), #25 (atualização otimista com falha e volta atrás)
- **Prioridade:** bônus, na ordem da lista: confirmação de cancelamento, celular, modal de remarcar, otimista com falha. O estado na URL (primeiro bônus) já entrou na história 02. Nada aqui pode quebrar os critérios obrigatórios das histórias 01 a 03; quando um critério da 03 muda, a seção "Critérios da história 03 que mudam" diz qual substitui qual.
- **Decisões usadas:** D-02, D-04, D-07, D-08, D-09, D-12, D-13, D-14, D-15, D-19, D-21, e as novas D-22 a D-30. Esta fase substitui a D-17 (pela D-23), a D-18 (pela D-22) e a D-20 (pelas D-27, D-28 e D-29).
- **Spec visual:** `docs/design/agenda.md` (responsivo), `docs/design/menu-acoes.md` e `docs/design/dialogos.md` (diálogo de cancelar e modal de remarcar).

## História

**Como** recepcionista da clínica,
**quero** confirmar antes de cancelar e escolher a nova data e o horário ao remarcar,
**para** não cancelar uma consulta por engano e não remarcar para um dia em que a clínica está fechada ou o profissional já está ocupado.

**Como** recepcionista que atende pelo celular, no balcão ou no corredor,
**quero** usar a agenda numa tela pequena sem arrastar a página para os lados e sem errar o toque,
**para** tratar as consultas de qualquer lugar da clínica.

**Como** recepcionista com a agenda cheia,
**quero** que a mudança apareça na hora em que eu escolho a ação e que a tela me diga claramente quando algo não foi salvo,
**para** trabalhar rápido sem achar que salvei o que não salvei.

## Fora do escopo desta história

- Encaixe (duas consultas do mesmo profissional no mesmo horário de propósito). O conflito é bloqueado (D-26).
- Trocar profissional ou duração ao remarcar. O modal muda só data e horário.
- Horário de atendimento por profissional ou por dia da semana, e feriados estaduais e municipais (D-12, D-24).
- Folha inferior (bottom sheet) no celular e menu hambúrguer.
- Desfazer uma ação já salva e histórico de status.
- Hard core (fica para depois desta história).

## Nomes no código

- Regras: as mesmas da história 03 (`getAvailableActions`, `applyAction`, `suggestRescheduleDate` em `lib/appointment-rules.ts`), mais a validação da nova data (D-23 a D-26), que é função pura e é usada pelo modal e pela API fake.
- Horário da clínica (D-24): hoje está só em `data/seed.ts` (`OPENING_HOUR = 8`, `CLOSING_HOUR = 18`). Passa a ter uma fonte única em `lib/` usada pelo seed, pela regra e pelo modal.
- Feriados e domingos: `isClinicClosed(day)` e `holidayName(day)` em `lib/holidays.ts`.
- API: `AgendaApi.applyAppointmentAction` passa a receber a nova data em `reschedule` (hoje usa a sugestão, D-17).
- Simulação de falha na página: parâmetro de URL `falhas` (D-29).
- Mensagens de sucesso: as da história 03 (D-19, D-23).
- Mensagens de falha e de volta atrás: D-28.

## Valores fixos usados nos critérios

Os mesmos da história 03: `agora` = sexta `2026-12-18T14:00:00-03:00`, semana de `2026-12-14`, profissionais `prof-1` (Dra. Ana Exemplo) e `prof-2` (Dr. Bruno Fictício), e as consultas de referência:

| Dia        | Início | Duração | Paciente         | Profissional | Status                 |
| ---------- | ------ | ------- | ---------------- | ------------ | ---------------------- |
| qua 16 dez | 08:30  | 30 min  | Márcia Conceição | prof-1       | Confirmada             |
| qua 16 dez | 09:00  | 30 min  | José Antônio     | prof-2       | Aguardando confirmação |
| qua 16 dez | 10:00  | 30 min  | Marcos Lima      | prof-1       | Cancelada              |
| qua 16 dez | 11:00  | 30 min  | Ana Júlia Souza  | prof-2       | Realizada              |
| qua 16 dez | 14:00  | 60 min  | João Marcelo     | prof-1       | Não compareceu         |
| sex 18 dez | 15:00  | 30 min  | Paula Reis       | prof-1       | Aguardando confirmação |
| sex 18 dez | 16:00  | 30 min  | Rui Teixeira     | prof-2       | Cancelada              |

Só nesta história, para os critérios de conflito (D-26), a API fake também tem na semana de `2026-12-21`:

| Dia        | Início | Duração | Paciente    | Profissional | Status                 |
| ---------- | ------ | ------- | ----------- | ------------ | ---------------------- |
| ter 22 dez | 09:00  | 30 min  | Bia Nunes   | prof-2       | Aguardando confirmação |
| ter 22 dez | 10:00  | 60 min  | Lucas Prado | prof-1       | Confirmada             |
| ter 22 dez | 14:00  | 30 min  | Caio Mendes | prof-1       | Cancelada              |

Essas três ficam na terça 22 e não mudam os critérios da história 03 (que olham a quarta 23 e o sábado 26).

Semana de `2026-12-21`: seg 21, ter 22, qua 23, qui 24, sex 25 (Natal), sáb 26, dom 27. Sexta `2027-01-01` é feriado (Confraternização Universal).

A API fake dos testes usa `latencyMs: 0` e `failureRate: 0`, salvo quando o critério diz outra coisa. "Falha forçada" = `failureRate: 1` ou `random` injetado; nunca depende de sorte.

Os critérios das seções W (celular) medem layout e rodam no navegador (Playwright, `e2e/`). Os outros podem rodar com Testing Library.

## Critérios de aceite

### S. Confirmação antes de cancelar (#22, D-22)

**CA-117. Cancelar abre o diálogo e não muda nada ainda**
Dado a sexta selecionada, status "Todos",
Quando escolho "Cancelar" no menu da Paula Reis,
Então o menu fecha e abre um elemento `role="dialog"` com `aria-modal="true"`, nome acessível "Cancelar a consulta?" e descrição "Consulta de Paula Reis com Dra. Ana Exemplo, sex, 18 dez, 15:00. Depois de cancelada, a consulta não pode mais ser alterada.", com os botões "Manter consulta" e "Cancelar consulta".
E o foco está em "Manter consulta", a pílula continua "Aguardando confirmação" e nenhuma chamada à API foi feita.

**CA-118. O foco fica preso no diálogo**
Dado o diálogo de cancelar aberto com o foco em "Manter consulta",
Quando aperto Tab duas vezes,
Então o foco vai para "Cancelar consulta" e volta para "Manter consulta", sem sair do diálogo.
E com Shift+Tab acontece o mesmo no sentido contrário.
E nenhum elemento fora do diálogo recebe foco ou clique enquanto ele está aberto.

**CA-119. Esc fecha sem cancelar**
Dado o diálogo de cancelar da Paula Reis aberto,
Quando aperto Esc,
Então o diálogo fecha, o foco volta para o ⋯ da Paula Reis, a pílula continua "Aguardando confirmação", a faixa continua com "1 consulta" na sexta, nenhuma chamada à API foi feita e a região de aviso continua vazia.

**CA-120. "Manter consulta" e clique no fundo também não cancelam**
Dado o diálogo de cancelar da Paula Reis aberto,
Quando clico em "Manter consulta" (e, em outro teste, no fundo escurecido fora do diálogo),
Então acontece o mesmo que no CA-119.

**CA-121. Confirmar o cancelamento**
Dado o diálogo de cancelar da Paula Reis aberto,
Quando clico em "Cancelar consulta" (ou aperto Enter com o foco nele),
Então o diálogo fecha, a linha da Paula Reis fica com hora e nome riscados e a pílula "Cancelada" na hora (D-27), a sexta passa a mostrar "Nenhuma", o foco volta para o ⋯ da Paula Reis, a API recebe uma única chamada, e quando ela responde aparece "Consulta de Paula Reis cancelada.".
E ao abrir o menu de novo, as 5 ações estão desabilitadas.

### T. Modal de remarcar (#23, D-23 a D-26)

**CA-122. Remarcar abre o modal com a data sugerida**
Dado a sexta selecionada,
Quando escolho "Remarcar" no menu da Paula Reis,
Então o menu fecha e abre um `role="dialog"` com `aria-modal="true"`, nome acessível "Remarcar consulta" e descrição "Consulta de Paula Reis com Dra. Ana Exemplo, marcada para sex, 18 dez, 15:00.".
E o campo "Nova data" vem com `2026-12-26` (sábado; a sexta 25 é Natal, D-12), o campo "Horário" vem com 15:00, o foco está em "Nova data", os botões são "Salvar nova data" e "Voltar", e nenhuma chamada à API foi feita.
E o foco fica preso no modal como no CA-118.

**CA-123. Horários oferecidos dependem da duração (D-24)**
Dado o modal de remarcar da Paula Reis (30 min),
Quando abro o campo "Horário",
Então as opções são de 08:00 a 17:30, de 30 em 30 minutos (20 opções).
E no modal do João Marcelo (60 min), as opções são de 08:00 a 17:00 (19 opções).

**CA-124. Fechar sem salvar**
Dado o modal de remarcar da Paula Reis aberto com a data trocada para `2026-12-22`,
Quando clico em "Voltar" (e, em outros testes, aperto Esc ou clico no fundo),
Então o modal fecha, o foco volta para o ⋯ da Paula Reis, ela continua na sexta às 15:00 com "Aguardando confirmação" e nenhuma chamada à API foi feita.
E quando abro o modal de novo, a data volta a ser a sugerida (`2026-12-26`).

**CA-125. Salvar muda o dia, o status e a contagem** (substituído pelo CA-257 da história 05, D-60)
Dado o modal de remarcar da Paula Reis com `2026-12-22` e 11:00, e a API com `latencyMs: 1000`,
Quando clico em "Salvar nova data",
Então, até a resposta chegar, o botão mostra "Salvando…" com `aria-disabled="true"`, os campos não podem ser editados, o modal continua aberto e a Paula Reis continua na lista da sexta (remarcar não é otimista, D-23).
E quando a resposta chega,
Então o modal fecha, a Paula Reis sai da lista da sexta, a sexta mostra "Nenhuma", a tela continua na sexta, o foco vai para o ⋯ do Rui Teixeira (a seguinte, D-19), aparece "Consulta de Paula Reis remarcada para ter, 22 dez, 11:00." e a API recebeu uma única chamada.
E quando vou para a semana de `2026-12-21` e seleciono a terça 22,
Então a Paula Reis aparece às 11:00 com "Aguardando confirmação" e a terça mostra "3 consultas" (Bia Nunes, Lucas Prado e Paula Reis; Caio Mendes está cancelado).

**CA-126. Remarcar para outro horário do mesmo dia**
Dado o modal de remarcar da Paula Reis,
Quando escolho `2026-12-18` e 17:00 e salvo,
Então a Paula Reis continua na lista da sexta, agora depois do Rui Teixeira (16:00), com 17:00 e "Aguardando confirmação", a sexta continua com "1 consulta", o foco vai para o ⋯ da Paula Reis na nova posição e aparece "Consulta de Paula Reis remarcada para sex, 18 dez, 17:00.".

**CA-127. Data e horário no passado (D-09)**
Dado o modal de remarcar da Paula Reis,
Quando escolho `2026-12-17` e salvo,
Então o modal continua aberto, aparece "Escolha uma data e um horário no futuro." abaixo de "Nova data", o campo tem `aria-invalid="true"` e `aria-describedby` apontando para a mensagem, o foco vai para "Nova data" e nenhuma chamada à API é feita.
E quando escolho `2026-12-18` e 13:00 (e, em outro teste, 14:00, que é igual a `agora`, D-04) e salvo,
Então a mesma mensagem aparece abaixo de "Horário" e o foco vai para "Horário".
E quando troco o campo com erro,
Então a mensagem some.

**CA-128. Domingo e feriado (D-25)**
Dado o modal de remarcar da Paula Reis,
Quando escolho `2026-12-27` e salvo,
Então aparece "A clínica não atende aos domingos. Escolha outro dia." abaixo de "Nova data", com o foco nele e nenhuma chamada à API.
E com `2026-12-25`, aparece "25/12 é feriado (Natal). Escolha outro dia.".
E com `2027-01-01`, aparece "01/01 é feriado (Confraternização Universal). Escolha outro dia.".

**CA-129. Mesma data e mesmo horário de agora**
Dado o modal de remarcar da Paula Reis,
Quando escolho `2026-12-18` e 15:00 e salvo,
Então aparece "Escolha uma data ou um horário diferente do atual." abaixo de "Horário" e nenhuma chamada à API é feita.

**CA-130. Campos vazios**
Dado o modal de remarcar da Paula Reis,
Quando apago a data e salvo,
Então aparece "Escolha a nova data." abaixo de "Nova data".
E quando preencho a data, deixo o horário sem escolha e salvo,
Então aparece "Escolha o horário." abaixo de "Horário".

**CA-131. Conflito com o mesmo profissional (D-26)** (substituído pelos CA-258 e CA-259 da história 05, D-60)
Dado o modal de remarcar da Paula Reis (prof-1) e a semana de `2026-12-21` nunca aberta na tela,
Quando escolho `2026-12-22` e 10:30 e salvo,
Então o modal continua aberto com os valores escolhidos, aparece "Dra. Ana Exemplo já tem uma consulta das 10:00 às 11:00 neste dia. Escolha outro horário." abaixo de "Horário", o foco vai para "Horário" e a Paula Reis continua na sexta às 15:00.
E com 09:30 (fim às 10:00, encostado no início do Lucas Prado), a remarcação dá certo.

**CA-132. O que não conta como conflito**
Dado o modal de remarcar da Paula Reis (prof-1),
Quando salvo `2026-12-22` às 11:00 (logo depois do fim do Lucas Prado), e em outros testes às 14:00 (Caio Mendes, cancelado) e às 09:00 (Bia Nunes, de outro profissional),
Então a remarcação dá certo nos três casos.

**CA-133. Data e horário são de São Paulo em qualquer fuso**
Dado o navegador em `TZ=UTC` (e, em outro teste, `TZ=Asia/Tokyo`),
Quando remarco a Paula Reis para `2026-12-22` às 11:00,
Então a API recebe `2026-12-22T14:00:00.000Z`, e a lista e a mensagem mostram 11:00 na terça 22.

**CA-134. Falha ao salvar a remarcação** (substituído pelo CA-260 da história 05, D-60)
Dado a API com `failureRate: 1`,
Quando salvo a remarcação da Paula Reis para `2026-12-22` às 11:00,
Então o modal continua aberto com os valores escolhidos, aparece no topo do modal, com `role="alert"`, "Não foi possível remarcar. A consulta continua em sex, 18 dez, 15:00.", o botão "Salvar nova data" volta a funcionar e recebe o foco, e a Paula Reis continua na sexta às 15:00.
E quando a API volta a responder e clico em "Salvar nova data" de novo,
Então acontece o mesmo que no CA-125.

**CA-135. Horário original fora da grade**
Dado uma consulta vinda da API às 08:15 de `2026-12-21` (30 min, Aguardando),
Quando abro o modal de remarcar dela,
Então "Nova data" vem com a data sugerida (D-09) e "Horário" vem sem escolha.
E quando salvo sem escolher,
Então aparece "Escolha o horário.".

### U. Atualização otimista e volta atrás (#25, D-27 e D-28)

**CA-136. A mudança aparece na hora**
Dado a API com `latencyMs: 1000`,
Quando escolho "Confirmar" no menu da Paula Reis,
Então, antes da resposta, a pílula já é "Confirmada", a linha mostra "Salvando…", o ⋯ dela tem `aria-disabled="true"`, e a região de aviso ainda não diz "confirmada".
E quando a resposta chega,
Então "Salvando…" some, o ⋯ volta a funcionar, aparece "Consulta de Paula Reis confirmada." e a API recebeu uma única chamada.

**CA-137. Falha: volta atrás com aviso**
Dado a API com `latencyMs: 1000` e `failureRate: 1`,
Quando escolho "Confirmar" no menu da Paula Reis,
Então a pílula vira "Confirmada" na hora.
E quando a resposta (com falha) chega,
Então a pílula volta para "Aguardando confirmação", "Salvando…" some, o ⋯ volta a funcionar e aparece exatamente "Não foi possível confirmar. A consulta voltou para Aguardando." numa região com `role="alert"`.
E se o foco estava no ⋯ da Paula Reis, continua lá; se eu tinha ido para o campo de busca enquanto salvava, continua no campo de busca (a volta atrás não move o foco).

**CA-138. Volta atrás com filtro**
Dado a sexta, o filtro de status "Aguardando confirmação" e a API com `latencyMs: 1000` e `failureRate: 1`,
Quando escolho "Confirmar" no menu da Paula Reis,
Então ela sai da lista na hora e o foco vai para o título do card do dia (D-19).
E quando a falha chega,
Então ela volta para a lista com "Aguardando confirmação", o foco continua no título do card e aparece "Não foi possível confirmar. A consulta voltou para Aguardando.".

**CA-139. Texto da volta atrás em cada ação (D-28)**
Dado a API com `failureRate: 1`,
Quando faço cada ação abaixo (o cancelamento depois de "Cancelar consulta" no diálogo),
Então a consulta volta ao status anterior, a contagem da faixa volta ao valor de antes e aparece o texto da tabela:

| Ação                             | Texto                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------- |
| Cancelar, Paula Reis             | Não foi possível cancelar. A consulta voltou para Aguardando.                   |
| Cancelar, Márcia Conceição       | Não foi possível cancelar. A consulta voltou para Confirmada.                   |
| Cancelar, João Marcelo           | Não foi possível cancelar. A consulta voltou para Não compareceu.               |
| Realizada, José Antônio          | Não foi possível marcar como realizada. A consulta voltou para Aguardando.      |
| Não compareceu, Márcia Conceição | Não foi possível marcar como não compareceu. A consulta voltou para Confirmada. |

E no cancelamento da Paula Reis, a sexta passa de "1 consulta" para "Nenhuma" na hora e volta para "1 consulta" com a falha, e hora e nome deixam de ficar riscados.

**CA-140. Duas ações seguidas na mesma consulta**
Dado a API com `latencyMs: 1000` e a confirmação da Paula Reis salvando,
Quando clico no ⋯ dela (e, em outro teste, aperto Enter com o foco nele),
Então o menu não abre, o foco continua no ⋯ e nada muda.
E quando dou clique duplo em "Confirmar" no menu,
Então a API recebe uma única chamada.

**CA-141. A volta atrás desfaz só a consulta que falhou**
Dado a quarta, a API com `latencyMs: 1000` e `random` injetado para a primeira chamada dar certo e a segunda falhar,
Quando escolho "Realizada" na Márcia Conceição e, logo depois, "Não compareceu" no José Antônio,
Então as duas pílulas mudam na hora.
E quando as respostas chegam,
Então a Márcia continua "Realizada", o José volta para "Aguardando confirmação" e a mensagem final é "Não foi possível marcar como não compareceu. A consulta voltou para Aguardando.".

**CA-142. Ação recusada pela regra não pisca (D-08)**
Dado o relógio às 14:59:59 e o menu da Paula Reis aberto com "Confirmar" habilitado,
Quando o relógio passa das 15:00 e escolho "Confirmar",
Então a pílula nunca vira "Confirmada", aparece "A consulta já começou." com `role="alert"` e nenhuma chamada à API é feita.

### V. Simulação de falha na página (D-29)

**CA-143. Sem parâmetro, nada falha de propósito**
Dado a página aberta sem o parâmetro `falhas`,
Quando faço qualquer ação,
Então nenhuma falha é sorteada (a API da página usa `failureRate: 0`) e nenhum aviso de simulação aparece.

**CA-144. `?falhas=1` liga a simulação só nas alterações**
Dado a página aberta com `?falhas=1`,
Então aparece no topo da agenda o texto "Simulação de falhas ligada: cerca de 1 em cada 5 alterações falha de propósito." com o link "Desligar simulação", que leva para a mesma tela sem `falhas`.
E as ações usam `failureRate: 0.2`: com `random` injetado devolvendo 0,19 a ação falha, e com 0,2 ela dá certo.
E carregar profissionais e consultas nunca falha de propósito.
E ao trocar de semana, de dia ou de filtro, e ao recarregar, `falhas=1` continua na URL.

**CA-145. Valor diferente de 1**
Dado a página aberta com `?falhas=0` (e, em outro teste, `?falhas=abc`),
Então a simulação fica desligada e nenhum aviso aparece.

### W. Celular (#24, D-30)

**CA-146. Sem rolagem horizontal da página**
Dado as larguras 320, 375, 639 e 759 px,
Quando abro a agenda com filtros preenchidos, e depois com o menu, o diálogo de cancelar e o modal de remarcar abertos,
Então a página nunca rola na horizontal (`scrollWidth` do documento menor ou igual à largura da janela).

**CA-147. Faixa de dias rolável**
Dado a janela com 375×667,
Quando abro a semana de `2026-12-14`,
Então a faixa rola na horizontal dentro dela mesma, os 7 dias podem ser alcançados e o dia selecionado está visível.
E quando abro `?dia=2026-12-20` (domingo) ou troco de semana,
Então o dia selecionado é rolado para dentro da faixa visível.

**CA-148. Alvos de toque de 44px**
Dado a janela com 375×667,
Quando meço os controles,
Então ‹, Hoje, ›, cada dia da faixa, os filtros, a busca, "Limpar filtros", cada ⋯, cada item do menu, os botões do diálogo de cancelar e os campos e botões do modal de remarcar têm pelo menos 44×44 px.

**CA-149. Menu, diálogo e modal cabem na tela**
Dado a janela com 375×667 (e, em outro teste, 320×568),
Quando abro o menu da última consulta da lista, o diálogo de cancelar e o modal de remarcar,
Então cada um fica inteiro dentro da janela com pelo menos 8 px de margem, os botões ficam visíveis, e se o conteúdo for mais alto que a janela ele rola por dentro, sem rolar a página.

**CA-150. Desktop a partir de 760 px**
Dado a janela com 760 px de largura,
Então a agenda usa o layout de desktop (barra lateral visível, faixa com os 7 dias sem rolagem).
E com 759 px, usa o layout de celular dos CA-146 a CA-149.

## Critérios da história 03 que mudam

- CA-110 (cancelar sem confirmação) é substituído pelos CA-117 a CA-121.
- CA-111 e CA-112 (remarcar aplica a sugestão) são substituídos pelos CA-122 e CA-125. A mensagem e o "não navegar sozinha" continuam valendo. Remarcar o João Marcelo agora é: abrir o modal (vem com `2026-12-23` e 14:00) e salvar; o resultado é o do CA-112.
- CA-113 (enquanto salva, sem otimista) é substituído pelo CA-136.
- CA-114 (falha sem otimista) é substituído pelo CA-137.
- CA-115 continua, mais forte, no CA-142.
- CA-116 continua valendo, com o texto de erro do José trocado pelo da D-28.
- Os testes `e2e/` da fase 4 que remarcam ou cancelam direto precisam passar pelo modal e pelo diálogo.

## Pendências

- As decisões **D-22 a D-30 foram aprovadas** (2026-12-22). Dependem delas: CA-117 a CA-121 (D-22), CA-122 a CA-135 (D-23 a D-26), CA-136 a CA-142 (D-27, D-28), CA-143 a CA-145 (D-29), CA-146 a CA-150 (D-30).
- D-28: os textos de volta atrás seguem o modelo do enunciado ao pé da letra e não dizem o nome do paciente. Se for preferível usar o nome ("A consulta de Paula Reis voltou para Aguardando."), mudam só os textos do CA-137 ao CA-141.
- D-29: se for preferível a falha de 20% sempre ligada na página, basta inverter o padrão; o aviso no topo continua obrigatório.
- Spec visual do diálogo de cancelar e do modal de remarcar (designer), antes da implementação de #22 e #23.
