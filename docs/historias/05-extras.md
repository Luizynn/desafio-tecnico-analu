# História 05. Extras

- **Data:** 2026-12-21
- **Prioridade:** extras, depois de todos os obrigatórios e bônus (histórias 01 a 04). Nenhum extra pode quebrar um critério das histórias anteriores. Cada extra é uma seção própria, entregue e revisada sozinha, na ordem abaixo.
- **Seções:**
  1. Remarcar depois de "Não compareceu" (#44 a #46).
  2. Desfazer após cancelar (#38 a #40). Reaproveita o aviso com ação da seção 1.
  3. Atalhos de teclado (#41 a #43). Reaproveita o `ModalDialog` (D-22) para o painel de ajuda.
  4. Nova consulta (#31 a #34). Reaproveita o casco e os campos do modal de remarcar (D-23 a D-26) e o aviso com ação (D-31, D-34, D-35).

## Valores fixos usados nos critérios

Os mesmos da história 04: `agora` = sexta `2026-12-18T14:00:00-03:00`, semana de `2026-12-14`, profissionais `prof-1` (Dra. Ana Exemplo) e `prof-2` (Dr. Bruno Fictício), e as consultas de referência da história 03:

| Dia        | Início | Duração | Paciente         | Profissional | Status                 |
| ---------- | ------ | ------- | ---------------- | ------------ | ---------------------- |
| qua 16 dez | 08:30  | 30 min  | Márcia Conceição | prof-1       | Confirmada             |
| qua 16 dez | 09:00  | 30 min  | José Antônio     | prof-2       | Aguardando confirmação |
| qua 16 dez | 10:00  | 30 min  | Marcos Lima      | prof-1       | Cancelada              |
| qua 16 dez | 11:00  | 30 min  | Ana Júlia Souza  | prof-2       | Realizada              |
| qua 16 dez | 14:00  | 60 min  | João Marcelo     | prof-1       | Não compareceu         |
| sex 18 dez | 15:00  | 30 min  | Paula Reis       | prof-1       | Aguardando confirmação |
| sex 18 dez | 16:00  | 30 min  | Rui Teixeira     | prof-2       | Cancelada              |

Com esses dados a quarta mostra "4 consultas" na faixa (Marcos Lima está cancelado, D-13). A sugestão de remarcação da Márcia Conceição (D-09, D-12) é `2026-12-23` às 08:30, que não conflita com nada (D-26).

A API fake dos testes usa `latencyMs: 0` e `failureRate: 0`, salvo quando o critério diz outra coisa. "Falha forçada" = `failureRate: 1` ou `random` injetado; nunca depende de sorte.

Os critérios de celular (CA-162 e CA-175) rodam no navegador (Playwright, `e2e/`). Os CA-176 e CA-177 são testes de unidade (regra e API fake). Os outros podem rodar com Testing Library.

---

## Seção 1. Remarcar depois de "Não compareceu" (#44 a #46)

- **Decisões usadas:** D-02, D-03, D-09, D-12, D-19, D-23, D-26, D-27, D-28, D-30, e as novas D-31 a D-33.
- **Spec visual:** `docs/design/aviso-com-acao.md`.

### História

**Como** recepcionista da clínica,
**quero** que, logo depois de marcar uma consulta como "Não compareceu", o aviso me ofereça remarcar com um clique,
**para** já combinar a nova data com o paciente (o caso mais comum depois de uma falta, D-03) sem procurar a linha de novo e abrir o menu ⋯.

### O que muda e o que não muda

- Muda: o aviso de sucesso de "Não compareceu" ganha o botão "Remarcar", que abre o mesmo modal da D-23.
- Não muda: o menu ⋯ continua com "Remarcar" habilitado para "Não compareceu" (D-03, D-07). O modal, a validação, a falha ao salvar e o aviso de remarcada são os da história 04 (CA-122 a CA-135). O aviso continua sem sumir por tempo (D-19).

### Fora do escopo desta seção

- Botão de ação no aviso de qualquer outra ação (Confirmar, Cancelar, Realizada, Remarcar).
- "Desfazer" (seção 2). A convivência dos dois botões já fica decidida na D-31, item 6.
- Avisar o paciente da falta ou da nova data (SMS, e-mail).
- Abrir o modal sozinho depois de "Não compareceu", sem a recepção pedir.

### Critérios de aceite

**CA-151. O botão só aparece quando a API confirma (D-31)**
Dado a quarta selecionada, status "Todos", e a API com `latencyMs: 1000`,
Quando escolho "Não compareceu" no menu da Márcia Conceição,
Então, antes da resposta, a pílula já é "Não compareceu", a linha mostra "Salvando…" e não existe na página nenhum botão com nome "Remarcar consulta de Márcia Conceição".
E quando a resposta chega,
Então a região `role="status"` mostra "Consulta de Márcia Conceição marcada como não compareceu." e, na mesma caixa do aviso, aparece um botão com o texto visível "Remarcar" e nome acessível "Remarcar consulta de Márcia Conceição".
E o botão não fica dentro da região `role="status"` (a região tem só o texto).
E o foco continua no ⋯ da Márcia Conceição (D-19); o botão não recebe foco sozinho.

**CA-152. O botão é alcançável pelo teclado (D-32)**
Dado o aviso do CA-151 com o botão "Remarcar",
Quando o foco está no campo de busca e aperto Tab,
Então o foco vai para o botão "Remarcar", antes de qualquer controle do card do dia.
E quando aperto Tab de novo, o foco segue para o card do dia, na ordem de sempre.
E o botão tem o anel de foco visível.

**CA-153. O botão abre o modal com a data sugerida (D-31, D-32)**
Dado o aviso do CA-151 com o botão "Remarcar",
Quando clico no botão (e, em outros testes, aperto Enter ou Espaço com o foco nele),
Então abre o modal "Remarcar consulta" com a descrição "Consulta de Márcia Conceição com Dra. Ana Exemplo, marcada para qua, 16 dez, 08:30.", "Nova data" com `2026-12-23`, "Horário" com 08:30, o foco em "Nova data", e nenhuma chamada nova à API.
E o modal é o mesmo da história 04 (foco preso do CA-118 e validação dos CA-127 a CA-132).

**CA-154. Fechar o modal sem salvar devolve o foco ao botão do aviso (D-32)**
Dado o modal aberto pelo botão "Remarcar" do aviso,
Quando clico em "Voltar" (e, em outros testes, aperto Esc ou clico no fundo),
Então o modal fecha, o foco vai para o botão "Remarcar" do aviso, o aviso continua com o mesmo texto e o mesmo botão, a Márcia Conceição continua na quarta com "Não compareceu" e nenhuma chamada nova à API foi feita.
E quando clico no botão de novo, o modal abre outra vez com a sugestão (`2026-12-23`, 08:30).

**CA-155. Salvar pelo atalho (D-02, D-19, D-32)**
Dado o modal aberto pelo botão "Remarcar" do aviso, com a sugestão,
Quando clico em "Salvar nova data",
Então o modal fecha, a Márcia Conceição sai da lista da quarta, a quarta passa de "4 consultas" para "3 consultas", o aviso passa a ser "Consulta de Márcia Conceição remarcada para qua, 23 dez, 08:30." **sem** botão, o foco vai para o ⋯ do José Antônio (a seguinte, D-19), a tela continua na quarta e a API recebeu duas chamadas no total (não compareceu e remarcar).
E na semana de `2026-12-21`, a quarta 23 mostra a Márcia Conceição às 08:30 com "Aguardando confirmação".

**CA-156. Falha ao salvar pelo atalho (D-28)**
Dado a API com `failureRate: 1` só na remarcação (a marcação de "Não compareceu" já deu certo) e o modal aberto pelo botão do aviso,
Quando salvo a sugestão,
Então acontece o mesmo que no CA-134: o modal continua aberto com os valores escolhidos e mostra "Não foi possível remarcar. A consulta continua em qua, 16 dez, 08:30." com `role="alert"`.
E quando clico em "Voltar",
Então o foco vai para o botão "Remarcar" do aviso, e o aviso continua "Consulta de Márcia Conceição marcada como não compareceu." com o botão.

**CA-157. Volta atrás e recusa não mostram o botão (D-27, D-31)**
Dado a API com `latencyMs: 1000` e `failureRate: 1`,
Quando escolho "Não compareceu" no menu da Márcia Conceição,
Então a pílula vira "Não compareceu" na hora e nenhum botão "Remarcar" aparece no aviso.
E quando a falha chega,
Então a pílula volta para "Confirmada", aparece "Não foi possível marcar como não compareceu. A consulta voltou para Confirmada." com `role="alert"` e não existe na página nenhum botão "Remarcar consulta de Márcia Conceição".
E quando a API recusa pela regra (`ActionRefusedError`), aparece o `reason` com `role="alert"` e também não há botão.

**CA-158. A consulta saiu da lista pelo filtro (D-33)**
Dado a quarta selecionada e o filtro de status "Confirmadas" (a lista mostra só a Márcia Conceição),
Quando escolho "Não compareceu" no menu dela,
Então ela sai da lista na hora, a lista mostra "Nenhuma consulta com esses filtros" e o foco vai para o título do card do dia (D-19).
E quando a API confirma, o aviso aparece com o botão "Remarcar".
E quando clico no botão, o modal abre com os dados da Márcia Conceição como no CA-153.
E quando fecho sem salvar, o foco vai para o botão "Remarcar" do aviso.
E quando salvo, o aviso passa a ser "Consulta de Márcia Conceição remarcada para qua, 23 dez, 08:30.", o foco vai para o título do card do dia, o filtro continua em "Confirmadas" e a tela continua na quarta.

**CA-159. Quando o botão some (D-19, D-31)**
Dado o aviso do CA-151 com o botão "Remarcar",
Quando espero 30 minutos (relógio falso),
Então o aviso e o botão continuam na tela.
E quando troco de dia, de semana, de profissional, de status ou digito na busca,
Então o aviso e o botão somem.
E quando, em outro teste, faço outra ação que dá certo (por exemplo "Realizada" no José Antônio) ou que falha,
Então o aviso é substituído pela nova mensagem, sem botão.
E quando, em outro teste, marco "Não compareceu" no José Antônio,
Então o aviso passa a ser "Consulta de José Antônio marcada como não compareceu." e o único botão é "Remarcar consulta de José Antônio".

**CA-160. Só "Não compareceu" ganha o botão (D-31)**
Dado a API respondendo normalmente,
Quando confirmo a Paula Reis, cancelo a Paula Reis (em outro teste), marco "Realizada" na Márcia Conceição (em outro teste) ou remarco o João Marcelo pelo menu (em outro teste),
Então o aviso de sucesso aparece sem nenhum botão.

**CA-161. A consulta está salvando outra ação (D-31, D-27)**
Dado o aviso do CA-151 com o botão "Remarcar", a API com `latencyMs: 1000` e o cancelamento da Márcia Conceição salvando (pelo menu e pelo diálogo, D-22),
Quando clico no botão "Remarcar" do aviso (e, em outro teste, aperto Enter com o foco nele),
Então o botão tem `aria-disabled="true"`, continua focável, o modal não abre e nada muda.
E quando a resposta do cancelamento chega,
Então o aviso passa a ser "Consulta de Márcia Conceição cancelada." sem botão.

**CA-162. Celular (D-30)**
Dado as larguras 320 e 375 px e o aviso do CA-151 com o botão,
Quando meço a página,
Então ela não rola na horizontal, o texto do aviso aparece inteiro (quebrando linha, sem cortar) e o botão "Remarcar" tem pelo menos 44×44 px.

### Critérios das histórias anteriores que mudam

- Nenhum é substituído. O CA-105 (história 03) continua valendo: o texto do aviso de "Não compareceu" é o mesmo, só ganha o botão ao lado. O CA-109 continua valendo, e o CA-159 o estende ao botão.

### Pendências

- As decisões **D-31 a D-33 estão pendentes de aval**. Dependem delas: CA-151, CA-153, CA-157, CA-159 a CA-161 (D-31), CA-151 a CA-156 (D-32) e CA-158 (D-33).
- D-31, item 6: substituído pela D-34, item 7 (seção 2). Como o "Desfazer" vale só para Cancelar, o aviso de "Não compareceu" continua só com "Remarcar"; nenhum aviso tem dois botões hoje.

---

## Seção 2. Desfazer após cancelar (#38 a #40)

- **Decisões usadas:** D-07, D-19, D-22, D-26, D-27, D-28, D-29, D-30, D-31 a D-33, e as novas D-34 a D-36.
- **Spec visual:** `docs/design/aviso-com-acao.md` (seções "Desfazer").

### História

**Como** recepcionista da clínica,
**quero** que, logo depois de cancelar uma consulta, o aviso me ofereça "Desfazer",
**para** corrigir na hora um cancelamento feito na consulta errada ou por engano, já que uma consulta cancelada não aceita mais nenhuma ação pelo menu (D-07) e hoje o erro não tem volta.

### O que muda e o que não muda

- Muda: o aviso de sucesso de Cancelar ("Consulta de {paciente} cancelada.") ganha o botão "Desfazer", que devolve a consulta ao status que ela tinha antes do cancelamento.
- Não muda: o diálogo de confirmação da D-22 continua antes de cancelar. A tabela da D-07 continua igual: o menu ⋯ de uma Cancelada segue com as 5 ações desabilitadas; o "Desfazer" não é uma ação do menu, é uma operação à parte, que só existe no aviso (D-35). O aviso continua sem sumir por tempo (D-19), e o "Desfazer" vive o mesmo tanto que ele (D-34).

### Fora do escopo desta seção

- Desfazer Confirmar, Realizada, Não compareceu ou Remarcar (D-34, item 1).
- Prazo com contagem regressiva, pausa ou "estender" (D-34, item 3).
- Atalho de teclado (Ctrl+Z ou outro) (D-36, item 6).
- Histórico de status ou desfazer depois de trocar de tela, de filtro ou de recarregar a página.
- Desfazer o "Desfazer" (refazer).

### Critérios de aceite

**CA-163. O botão só aparece quando a API confirma o cancelamento (D-34)**
Dado a sexta selecionada, status "Todos", e a API com `latencyMs: 1000`,
Quando cancelo a Paula Reis (menu, "Cancelar consulta" no diálogo),
Então, antes da resposta, a pílula já é "Cancelada", a linha mostra "Salvando…" e não existe na página nenhum botão com nome "Desfazer cancelamento de Paula Reis".
E quando a resposta chega,
Então a região `role="status"` mostra "Consulta de Paula Reis cancelada." e, na mesma caixa do aviso, aparece um botão com texto visível "Desfazer" e nome acessível "Desfazer cancelamento de Paula Reis".
E o botão não fica dentro da região `role="status"`.
E o foco continua no ⋯ da Paula Reis (CA-121); o botão não recebe foco sozinho.

**CA-164. O botão é alcançável pelo teclado (D-36)**
Dado o aviso do CA-163 com o botão "Desfazer",
Quando o foco está no campo de busca e aperto Tab,
Então o foco vai para o botão "Desfazer", antes de qualquer controle do card do dia.
E quando aperto Tab de novo, o foco segue para o card do dia, na ordem de sempre.
E o botão tem o anel de foco visível.

**CA-165. Desfazer devolve o status anterior (D-35, D-36)**
Dado o aviso do CA-163 com o botão "Desfazer" e a API com `latencyMs: 1000`,
Quando clico em "Desfazer" (e, em outros testes, aperto Enter ou Espaço com o foco nele),
Então, antes da resposta, a pílula continua "Cancelada" (não é otimista), a linha da Paula Reis mostra "Salvando…", o ⋯ dela tem `aria-disabled="true"`, e o botão passa a mostrar "Desfazendo…" com `aria-disabled="true"` e continua focável.
E um segundo clique (ou Enter) no botão nesse meio tempo não faz nada: a API recebe uma única chamada de desfazer.
E quando a resposta chega,
Então a linha da Paula Reis volta a ter hora e nome sem risco e a pílula "Aguardando confirmação", a sexta passa de "Nenhuma" para "1 consulta", o aviso passa a ser "Cancelamento desfeito. A consulta de Paula Reis voltou para Aguardando." **sem** botão, e o foco vai para o ⋯ da Paula Reis.
E ao abrir o menu dela, Confirmar, Remarcar e Cancelar estão habilitadas e Realizada e Não compareceu desabilitadas (D-07, linha 1).

**CA-166. Volta exatamente para o status de antes (D-35)**
Dado a quarta selecionada, status "Todos" ("4 consultas" na faixa),
Quando cancelo a Márcia Conceição (Confirmada) e uso "Desfazer",
Então ela volta para "Confirmada" e a quarta passa de "3 consultas" para "4 consultas".
E quando, em outro teste, cancelo o João Marcelo (Não compareceu) e uso "Desfazer",
Então ele volta para "Não compareceu" e o aviso é "Cancelamento desfeito. A consulta de João Marcelo voltou para Não compareceu.".

**CA-167. O horário passou entre cancelar e desfazer (D-35)**
Dado o aviso do CA-163 com o botão "Desfazer" (cancelada com `agora` = 14:00),
Quando avanço o relógio falso para `2026-12-18T15:00:00-03:00` (início da Paula Reis) e clico em "Desfazer",
Então a API aceita, a Paula Reis volta para "Aguardando confirmação" com o mesmo início (15:00) e o aviso é o do CA-165.
E ao abrir o menu dela, Confirmar está desabilitada com o motivo "A consulta já começou", e Remarcar, Cancelar, Realizada e Não compareceu estão habilitadas (D-07, linha 6).

**CA-168. Quando o botão some (D-19, D-34)**
Dado o aviso do CA-163 com o botão "Desfazer",
Quando espero 30 minutos (relógio falso), e também quando passo o mouse por cima e tiro, ou foco o botão e saio dele,
Então o aviso e o botão continuam na tela.
E quando troco de dia, de semana, de profissional, de status ou digito na busca,
Então o aviso e o botão somem, e a Paula Reis continua "Cancelada".
E quando, em outro teste, faço outra ação que dá certo (por exemplo, confirmar outra consulta) ou que falha,
Então o aviso é substituído pela nova mensagem, sem botão "Desfazer".

**CA-169. Um "Desfazer" por vez (D-22, D-34)**
Dado a quarta selecionada e o aviso "Consulta de Márcia Conceição cancelada." com o botão "Desfazer",
Quando escolho "Cancelar" no menu do José Antônio,
Então o diálogo da D-22 abre, o botão "Desfazer" do aviso não recebe foco nem clique enquanto ele está aberto (Tab dá a volta só dentro do diálogo), e quando clico em "Manter consulta" o aviso da Márcia Conceição continua com o botão.
E quando, em outro teste, confirmo "Cancelar consulta" do José Antônio e a API responde,
Então o aviso passa a ser "Consulta de José Antônio cancelada." e o único botão é "Desfazer cancelamento de José Antônio"; a Márcia Conceição continua "Cancelada".
E o "Desfazer" nunca abre diálogo de confirmação.

**CA-170. A consulta tinha saído da lista pelo filtro (D-35, D-36)**
Dado a quarta selecionada e o filtro de status "Confirmadas" (a lista mostra só a Márcia Conceição),
Quando cancelo a Márcia Conceição,
Então ela sai da lista na hora, a lista mostra "Nenhuma consulta com esses filtros" e o foco vai para o título do card do dia (D-19).
E quando a API confirma, o aviso aparece com o botão "Desfazer".
E quando clico em "Desfazer" e a API responde,
Então a Márcia Conceição volta para a lista com "Confirmada", o foco vai para o ⋯ dela, o filtro continua em "Confirmadas" e a tela continua na quarta.

**CA-171. Falha ao desfazer (D-35, D-36)**
Dado o aviso do CA-163 com o botão "Desfazer" e a API com `failureRate: 1` só no desfazer (o cancelamento já deu certo),
Quando clico em "Desfazer",
Então a Paula Reis continua "Cancelada" (a pílula nunca mudou), aparece "Não foi possível desfazer o cancelamento. A consulta continua Cancelada." com `role="alert"`, e na mesma caixa do alerta, fora da região `role="alert"`, continua o botão "Desfazer" (nome "Desfazer cancelamento de Paula Reis"), sem `aria-disabled`.
E o foco fica no botão "Desfazer".
E quando a API volta a responder normalmente e clico em "Desfazer" de novo,
Então acontece o mesmo que no CA-165.

**CA-172. Recusa da API não mostra o botão (D-35)**
Dado o aviso do CA-163 com o botão "Desfazer" e uma API que recusa o desfazer com `ActionRefusedError("Este cancelamento não pode mais ser desfeito.")`,
Quando clico em "Desfazer",
Então a Paula Reis continua "Cancelada", aparece "Este cancelamento não pode mais ser desfeito." com `role="alert"`, não existe botão "Desfazer" na página e o foco vai para o ⋯ da Paula Reis (ou para o título do card, se ela não está na lista).

**CA-173. Volta atrás do cancelamento não mostra o botão (D-27, D-34)**
Dado a API com `latencyMs: 1000` e `failureRate: 1`,
Quando cancelo a Paula Reis,
Então a pílula vira "Cancelada" na hora, nenhum botão "Desfazer" aparece, e quando a falha chega a pílula volta para "Aguardando confirmação", aparece "Não foi possível cancelar. A consulta voltou para Aguardando." com `role="alert"` e não existe botão "Desfazer" na página.
E quando a API recusa o cancelamento pela regra, aparece o `reason` com `role="alert"` e também não há botão.

**CA-174. Só Cancelar ganha o botão (D-34)**
Dado a API respondendo normalmente,
Quando confirmo a Paula Reis, marco "Realizada" na Márcia Conceição, marco "Não compareceu" na Márcia Conceição ou remarco o João Marcelo (cada um em outro teste),
Então nenhum aviso tem botão "Desfazer" (o de "Não compareceu" tem só "Remarcar", CA-151).
E o aviso de sucesso do desfazer (CA-165) também não tem botão.

**CA-175. Celular (D-30)**
Dado as larguras 320 e 375 px e o aviso do CA-163 com o botão, e também o alerta do CA-171 com o botão,
Quando meço a página (e, com latência, durante o "Desfazendo…"),
Então ela não rola na horizontal, o texto aparece inteiro (quebrando linha, sem cortar) e o botão tem pelo menos 44×44 px.

**CA-176. Regra do desfazer (unidade, D-35)**
Dado `undoCancellation(appointment, previousStatus)` em `lib/appointment-rules.ts` (nome sugerido),
Quando a consulta está `cancelled` e `previousStatus` é `awaiting_confirmation`, `confirmed` ou `no_show`, no passado ou no futuro,
Então devolve `{ ok: true }` com `status = previousStatus`, o mesmo `start`, e o objeto recebido não muda.
E quando a consulta não está `cancelled`, quando `previousStatus` é `completed` ou `cancelled`, ou quando o `start` é inválido (D-11),
Então devolve `{ ok: false, reason }` sem lançar exceção.
E `getAvailableActions` de uma consulta Cancelada continua com as 5 ações desabilitadas (D-07, linhas 4 e 9).

**CA-177. API fake do desfazer (unidade, D-35, D-29)**
Dado a API fake com as consultas de referência,
Quando cancelo a Paula Reis pela API e depois chamo o desfazer dela,
Então a API devolve a Paula Reis com `awaiting_confirmation`, e `listAppointments` da semana passa a trazê-la assim.
E quando chamo o desfazer dela outra vez, ou o do Marcos Lima (já cancelado nos dados, sem cancelamento feito nesta API), ou o de uma consulta que não está cancelada,
Então a API rejeita com `ActionRefusedError` e a mensagem "Este cancelamento não pode mais ser desfeito.", e nada muda.
E com `failureRate: 1` e `failOnlyOnChanges: true`, o desfazer falha com a mensagem de falha simulada e a consulta continua `cancelled` e ainda pode ser desfeita depois.

### Critérios das histórias anteriores que mudam

- O CA-121 (história 04) continua valendo: o texto do aviso de cancelada é o mesmo, só ganha o botão. O CA-159 continua valendo.
- Mudam num ponto só, na seção 1: no CA-160, o aviso de "cancelo a Paula Reis" deixa de ser "sem nenhum botão" e passa a ter só o "Desfazer" (os outros casos continuam sem botão). No CA-161, o aviso final "Consulta de Márcia Conceição cancelada." passa a vir sem "Remarcar" e com o "Desfazer". O resto desses critérios continua igual.

### Pendências

- As decisões **D-34 a D-36 estão pendentes de aval**. Dependem delas: CA-163, CA-168, CA-169, CA-173 e CA-174 (D-34), CA-165 a CA-167 e CA-170 a CA-172, CA-176, CA-177 (D-35), CA-163 a CA-165 e CA-170 a CA-172 (D-36).
- A D-34 contraria o texto da issue #38 ("por alguns segundos"): o botão não tem prazo próprio. Precisa de aval explícito.
- A D-35 abre uma exceção controlada à D-07 (uma Cancelada volta a um status anterior), fora do menu e só pela operação de desfazer.

---

## Seção 3. Atalhos de teclado (#41 a #43)

- **Decisões usadas:** D-05, D-14, D-19, D-21, D-22, D-29, D-30, D-34, D-36 (item 6, continua valendo), e as novas D-37 a D-41.
- **Spec do painel de ajuda:** nesta seção ("Painel de ajuda") e na D-41. Cores, medidas e classes ficam com o designer, só com os tokens e componentes que já existem.

### História

**Como** recepcionista da clínica que passa o dia na agenda,
**quero** trocar de semana, voltar para hoje e ir para a busca com uma tecla, e ver a lista dessas teclas quando esquecer,
**para** atender o telefone e achar a consulta sem tirar a mão do teclado e sem caçar os botões ‹ Hoje › e o campo de busca.

**Como** pessoa que usa leitor de tela ou comando de voz,
**quero** poder desligar esses atalhos,
**para** que uma tecla solta ou uma palavra ditada não troque a semana sem eu pedir (WCAG 2.1.4).

### O que muda e o que não muda

- Muda: cinco atalhos globais na tela da agenda (←, →, T, / e ?), um botão "?" no cabeçalho e um painel de ajuda com a lista e o controle para desligar.
- Não muda: os botões ‹ Hoje ›, a busca, a faixa de dias, o menu ⋯ (D-21), os diálogos (D-22, D-23) e os avisos (D-19, D-31 a D-36) funcionam como hoje. Cada atalho faz exatamente o que o controle equivalente já faz (D-37). O "Desfazer" continua sem atalho (D-36, item 6).

### Fora do escopo desta seção

- Atalhos para as ações do menu (Confirmar, Cancelar etc.), para dia anterior e seguinte, ou para o "Desfazer".
- Setas dentro da faixa de dias (navegação por setas entre os dias). A D-38, item 5, só reserva as setas nela.
- Trocar as teclas (remapear), atalhos com Ctrl, Alt ou Cmd, e sequências de teclas (por exemplo "g" e depois "h").
- `aria-keyshortcuts`, dicas de tecla nos botões (tooltip ou `title`) e indicação de tecla dentro do campo de busca.
- Guardar a escolha de ligar ou desligar por pessoa (não há login) ou sincronizar entre abas abertas.

### Valores fixos desta seção

- Os mesmos das seções 1 e 2 (`agora`, semana de `2026-12-14`, profissionais e consultas de referência). Na semana de `2026-12-21` não há consultas.
- Antes de cada teste o `localStorage` está vazio, então os atalhos estão ligados (D-39, item 1).
- "Aperto →" é um `keydown` com `key` igual a `ArrowRight`, sem modificadores e sem `repeat`, com o foco onde o critério diz. Quando o critério não diz, o foco está no corpo da página (`document.body`).
- O CA-187 é teste de unidade; o CA-197 roda no navegador (Playwright); o CA-198 é conferido na revisão. Os outros podem rodar com Testing Library.

### Critérios de aceite

**CA-178. → vai para a próxima semana, como o botão (D-37)**
Dado a semana de `2026-12-14` com a sexta `2026-12-18` selecionada, profissional `prof-1`, status "Confirmadas" e busca "marc",
Quando aperto →,
Então vejo a semana "21 dez – 27 dez" com a segunda `2026-12-21` selecionada, profissional, status e busca continuam os mesmos, e a URL é `semana=2026-12-21&dia=2026-12-21&prof=prof-1&status=confirmed&q=marc` (o mesmo do CA-40 e do CA-44).
E a troca criou uma entrada no histórico: Voltar do navegador leva de novo à semana de `2026-12-14` com a sexta selecionada.
E o evento teve `preventDefault`.

**CA-179. ← vai para a semana anterior e, na semana atual, seleciona hoje (D-37)**
Dado a semana de `2026-12-21` aberta,
Quando aperto ←,
Então vejo a semana "14 dez – 20 dez" com a sexta `2026-12-18` (hoje) selecionada (CA-42).
E quando aperto ← de novo,
Então vejo a semana "7 dez – 13 dez" com a segunda `2026-12-07` selecionada (CA-41).
E com `?falhas=1` na URL, as duas trocas mantêm `falhas=1` (D-29).

**CA-180. T vai para hoje, como o botão "Hoje" (D-37)**
Dado a semana de `2026-12-21` com a quarta `2026-12-23` selecionada e profissional `prof-2`,
Quando aperto T (e, em outros testes, `t` minúsculo e `T` com Shift),
Então vejo a semana de `2026-12-14` com a sexta `2026-12-18` selecionada, e o profissional continua `prof-2`.
E dado a semana atual com a quarta selecionada,
Quando aperto T,
Então a semana não muda e a sexta passa a ser o dia selecionado (CA-43).

**CA-181. "Hoje" do T é o de São Paulo, com o navegador em outro fuso (D-05, D-37)**
Dado o processo em `TZ=Asia/Tokyo`, `agora` = `2026-12-20T23:30:00-03:00` (domingo 20 em São Paulo, já segunda 21 em Tóquio) e a semana de `2026-12-07` aberta,
Quando aperto T,
Então vejo a semana "14 dez – 20 dez" com o domingo `2026-12-20` selecionado e marcado como "HOJE", igual ao que o botão "Hoje" faz com o mesmo relógio.

**CA-182. / leva à busca sem escrever a barra (D-37)**
Dado a quarta selecionada, busca "marc", o aviso "Consulta de Márcia Conceição marcada como realizada." na tela e o foco no ⋯ da Márcia Conceição,
Quando aperto /,
Então o foco vai para o campo "Buscar paciente", o campo continua "marc" (sem "/"), o cursor fica no fim do texto e nada fica selecionado.
E a URL não muda, nenhuma entrada nova entra no histórico e o aviso continua na tela.
E o evento teve `preventDefault` (assim a Busca rápida do Firefox não abre, D-39, item 7).

**CA-183. ? abre a ajuda (D-37, D-41)**
Dado a tela carregada,
Quando aperto ? (`key` igual a `?`, com Shift),
Então abre um diálogo com nome "Atalhos de teclado" e o foco no botão "Fechar".
E o campo de busca continua vazio e o evento teve `preventDefault`.
E quando, em outro teste, a tecla chega como `key` igual a `/` com `shiftKey` (a barra dos layouts alemão, francês, espanhol e PT-PT), o foco vai para a busca como no CA-182 e a ajuda não abre.

**CA-184. Dentro de campos as teclas são do campo (D-38)**
Dado o foco no campo "Buscar paciente" vazio,
Quando digito "t/?" e aperto ← e →,
Então o campo mostra "t/?", o cursor anda dentro do texto, a semana não muda e a ajuda não abre.
E dado o foco no seletor "Profissional" (e, em outro teste, no "Status"),
Quando aperto ←, →, T, / e ?,
Então a semana continua a mesma, o foco continua no seletor e a ajuda não abre (o que o seletor faz com a tecla é do navegador).
E nesses casos nenhum evento teve `preventDefault` por causa dos atalhos.

**CA-185. Menu ⋯ aberto: os atalhos não valem e o menu não muda (D-38, D-21)**
Dado a quarta selecionada e o menu da Márcia Conceição aberto com o foco em "Remarcar",
Quando aperto ←, →, T, / e ?,
Então o menu continua aberto, o foco continua em "Remarcar", a semana e o dia não mudam, o foco não vai para a busca e a ajuda não abre.
E quando aperto seta para baixo, o foco vai para o próximo item habilitado, como antes (CA-88 a CA-97).

**CA-186. Diálogo aberto: os atalhos não valem (D-38)**
Dado o diálogo "Cancelar a consulta?" da Paula Reis aberto, com o foco em "Manter consulta",
Quando aperto ←, →, T, / e ?,
Então o diálogo continua aberto com o foco em "Manter consulta", a semana não muda e a ajuda não abre.
E quando aperto Esc, o diálogo fecha como no CA-119.
E o mesmo vale com o modal "Remarcar consulta" aberto (foco em "Nova data" e, em outro teste, em "Horário") e com o próprio painel de ajuda aberto (? não abre um segundo painel).

**CA-187. Modificadores, tecla segurada e composição (unidade, D-38)**
Dado a função pura que traduz a tecla, os modificadores e o contexto em atalho (`shortcutFromKey`, nome sugerido, em `lib/keyboard-shortcuts.ts`),
Quando recebe ← ou → com Ctrl, Alt, Meta ou Shift; T com Ctrl, Alt ou Meta; / ou ? com Ctrl ou Meta; qualquer tecla com `repeat` verdadeiro, com `isComposing` verdadeiro, com `key` igual a `Dead` ou `Process`, ou com o evento já tratado (`defaultPrevented`),
Então devolve "nenhum atalho".
E quando recebe `t`, `T`, `/` sem Shift, `/` com Shift, `?`, ← e → sem modificadores, devolve, na ordem, hoje, hoje, busca, busca, ajuda, semana anterior e próxima semana.
E quando recebe `/` com Ctrl e Alt e o estado `AltGraph` ligado (AltGr+Q no ABNT2 do Windows), devolve busca.
E quando o contexto é campo de texto ou de escolha, menu aberto, diálogo aberto ou atalhos desligados, devolve "nenhum atalho" para qualquer tecla; e quando o contexto é faixa de dias, devolve "nenhum atalho" só para ← e →.
E na tela, segurar → (um `keydown` normal seguido de três com `repeat`) troca uma semana só.

**CA-188. Faixa de dias: as setas não trocam de semana (D-38)**
Dado a semana de `2026-12-14` e o foco no dia quarta da faixa,
Quando aperto ← e →,
Então a semana não muda, o foco continua na quarta e nenhum evento teve `preventDefault` (no celular o navegador pode rolar a faixa).
E quando aperto T, a sexta passa a ser o dia selecionado; quando aperto /, o foco vai para a busca; e quando aperto ? (em outro teste), a ajuda abre.
E a ordem do Tab na faixa continua a mesma de hoje (um botão por dia).

**CA-189. Foco depois de ←, → e T (D-40)**
Dado o foco no botão "Próxima semana",
Quando aperto →,
Então a semana muda e o foco continua no botão "Próxima semana".
E dado a sexta selecionada e o foco no ⋯ da Paula Reis,
Quando aperto →,
Então a linha dela sai da tela e o foco vai para o título do card do dia (o mesmo destino da D-19 com lista vazia).
E dado o aviso "Consulta de Paula Reis cancelada." com o foco no botão "Desfazer",
Quando aperto ←,
Então o aviso some (CA-168) e o foco vai para o título do card do dia.
E dado o foco no corpo da página, depois de qualquer um dos três o foco continua no corpo da página.

**CA-190. O resultado é anunciado pela região que já existe (D-40)**
Dado a semana de `2026-12-14` com a sexta selecionada, sem filtros,
Quando aperto →,
Então a região `aria-live="polite"` da tela passa a dizer "Nenhuma consulta em segunda, 21 de dezembro".
E quando aperto T,
Então ela passa a dizer "2 consultas em sexta, 18 de dezembro" (a lista conta a cancelada; a regra da D-13 vale só para a faixa).
E nenhuma outra região viva é criada e nenhum `role="alert"` aparece.

**CA-191. Trocar de semana pelo atalho tira o aviso, como o botão (D-34, D-37)**
Dado o aviso "Consulta de Paula Reis cancelada." com o botão "Desfazer",
Quando aperto ← (e, em outro teste, →),
Então o aviso e o botão somem e a Paula Reis continua "Cancelada" (o mesmo do CA-168).
E quando, em outro teste, aperto / com o mesmo aviso na tela,
Então o foco vai para a busca e o aviso e o botão "Desfazer" continuam.

**CA-192. O painel de ajuda mostra a lista e o controle (D-41)**
Dado a ajuda aberta,
Quando leio o diálogo,
Então ele tem `aria-modal="true"`, nome "Atalhos de teclado" (vindo do título) e descrição "Valem fora dos campos de texto e de escolha, com o menu ⋯ e os diálogos fechados.".
E tem uma lista de descrição (`dl`) com 5 itens, nesta ordem, cada tecla dentro de `<kbd>`: ← "Semana anterior", → "Próxima semana", T "Ir para hoje", / "Buscar paciente", ? "Abrir esta ajuda".
E as setas são lidas como "Seta para a esquerda" e "Seta para a direita" (o símbolo fica escondido do leitor de tela).
E tem uma caixa de seleção "Usar atalhos de teclado", marcada, com a descrição "Desligue se as teclas atrapalham o leitor de tela, o comando de voz ou outro programa. A escolha fica salva neste navegador." e o botão "Fechar". Não há outros controles.

**CA-193. Abrir e fechar a ajuda devolve o foco a quem estava com ele (D-41)**
Dado a quarta selecionada e o foco no ⋯ da Márcia Conceição,
Quando aperto ?,
Então o foco vai para "Fechar", Tab vai para a caixa de seleção e Tab de novo volta para "Fechar" (o foco não sai do diálogo, como no CA-118), e a página atrás não recebe foco nem clique.
E quando clico em "Fechar" (e, em outros testes, aperto Esc ou clico no fundo),
Então a ajuda fecha, o foco volta para o ⋯ da Márcia Conceição e nada mais mudou na tela.
E quando, em outro teste, abro a ajuda pelo botão "?" e fecho, o foco volta para o botão "?".
E quando, em outro teste, abro com ? com o foco no corpo da página e fecho, o foco vai para o botão "?".
E marcar ou desmarcar a caixa não fecha a ajuda.

**CA-194. Botão "?" no cabeçalho (D-41)**
Dado a tela carregada,
Quando ando com Tab a partir do botão "Próxima semana",
Então o próximo foco é um botão com texto visível "?", nome acessível "Atalhos de teclado", dica (`title`) "Atalhos de teclado" e `aria-haspopup="dialog"`, e o seguinte é o primeiro dia da faixa.
E quando clico nele (e, em outros testes, aperto Enter ou Espaço com o foco nele),
Então a ajuda abre como no CA-183.
E o botão tem o anel de foco visível.

**CA-195. Desligar os atalhos (D-39)**
Dado a ajuda aberta,
Quando desmarco "Usar atalhos de teclado" e fecho a ajuda,
Então ←, →, T, / e ? não fazem nada: a semana e o dia não mudam, o foco não se move, a ajuda não abre e nenhum evento teve `preventDefault`.
E o botão "?" continua abrindo a ajuda, agora com a caixa desmarcada.
E quando marco a caixa de novo e fecho, → volta a trocar de semana na hora, sem recarregar.

**CA-196. A escolha é lembrada entre visitas (D-39)**
Dado os atalhos desligados pelo CA-195,
Quando recarrego a página,
Então a caixa continua desmarcada, → não troca de semana e o `localStorage` tem `agenda:atalhos` igual a `desligados`.
E quando religo, a chave `agenda:atalhos` sai do `localStorage`.
E dado um `localStorage` que lança erro ao ler e ao gravar,
Quando abro a tela, os atalhos estão ligados, desligar funciona até recarregar e nenhuma mensagem de erro aparece.

**CA-197. Celular e axe (D-30, navegador)**
Dado as larguras 320 e 375 px,
Quando meço a página com o botão "?" e, depois, com a ajuda aberta,
Então a página não rola na horizontal, o botão "?", a linha da caixa de seleção e o botão "Fechar" têm pelo menos 44×44 px, e a ajuda cabe na janela com a margem do D-30 (rola por dentro se for preciso).
E o axe (`e2e/atalhos.spec.ts`, bloco "axe com a ajuda aberta") com a ajuda aberta, no desktop e a 375 px, não encontra violações sérias nem críticas.
E num teste só com teclado (`e2e/atalhos.spec.ts`, bloco "só com teclado"), →, T, / com digitação de "paula", ? e o desligar pela caixa funcionam sem mouse.

**CA-198. README documenta os atalhos (revisão)**
Dado o README depois desta seção,
Quando o leio,
Então ele tem a seção "Atalhos de teclado" com as 5 teclas e o que fazem, onde não valem (campos, menu aberto, diálogo aberto, setas na faixa de dias, com Ctrl, Alt ou Cmd), como desligar e por quê (WCAG 2.1.4), e a tabela de decisões traz as D-37 a D-41.
E "Atalhos de teclado (#41 a #43)" sai de "O que ficou de fora" e de "Próximos passos".

### Painel de ajuda

Resumo da D-41 para o designer e o engenheiro:

- **Abre por:** ? (D-37) ou o botão "?" do cabeçalho. Funciona do mesmo jeito nos dois.
- **Casco:** `ModalDialog` (D-22), sem mudanças nele: foco preso, página inerte, Esc e clique no fundo chamam o fechar, mesmas regras de celular.
- **Ordem do conteúdo:** título (`h2`) "Atalhos de teclado"; descrição; lista de descrição com `<kbd>`; caixa de seleção com a dica ligada por `aria-describedby`; botão "Fechar".
- **Foco:** ao abrir, em "Fechar". Ao fechar, de volta a quem tinha o foco antes, se ainda existe e não era o corpo da página; senão, no botão "?".
- **Sem:** botão "×" no canto, ícones, abas ou atalhos de outras telas.

### Critérios das histórias anteriores que mudam

- Nenhum é substituído. Os CA-40 a CA-44 continuam valendo e os CA-178 a CA-181 os repetem pelo teclado.
- A ordem do Tab ganha uma parada entre "Próxima semana" e a faixa de dias (o botão "?"). Os testes que contam Tabs desde o topo da página (`e2e/teclado.spec.ts`) precisam de um Tab a mais. Os CA-152 e CA-164 (Tab da busca para o botão do aviso) não mudam.

### Pendências

- As decisões **D-37 a D-41 estão pendentes de aval**. Dependem delas: CA-178 a CA-183 e CA-191 (D-37), CA-184 a CA-188 (D-38), CA-195 e CA-196 (D-39), CA-189 e CA-190 (D-40), CA-183 e CA-192 a CA-194 (D-41).
- A D-39 desliga também ← e →, que a WCAG 2.1.4 não exige (não são teclas de caractere). Foi escolhido um controle só, mais simples de explicar; se preferirem, as setas podem ficar fora do interruptor.
- A D-41 põe o botão "?" também no celular, onde quase ninguém tem teclado físico. Sem ele, quem desligasse os atalhos num tablet com teclado não teria como religar.

---

## Seção 4. Nova consulta (#31 a #34)

- **Decisões usadas:** D-02, D-04, D-07, D-12, D-13, D-14, D-15, D-19, D-22 a D-27, D-29, D-30, D-32, D-34, D-35, D-38, D-40, D-41, e as novas D-42 a D-48.
- **Spec visual:** `docs/design/dialogos.md` (modal de remarcar, que este modal segue) e `docs/design/aviso-com-acao.md` (botões "Ver consulta" e "Revisar"). O que for novo (quatro campos, botão no cabeçalho) fica com o designer, só com os tokens e componentes que já existem.

### História

**Como** recepcionista da clínica,
**quero** marcar uma consulta nova direto na agenda, escolhendo paciente, profissional, data e horário,
**para** atender o pedido do paciente ao telefone sem sair da tela onde trato as consultas, e sem marcar no passado, num dia em que a clínica está fechada ou num horário em que o profissional já está ocupado.

### O que muda e o que não muda

- Muda: o cabeçalho ganha o botão "Nova consulta", que abre um modal com Paciente, Profissional, Data e Horário. A consulta criada aparece na hora (otimista), nasce "Aguardando confirmação" e dura 30 minutos (D-42). A `AgendaApi` ganha `createAppointment`.
- Não muda: as regras do menu ⋯ (D-07) valem para a consulta nova como para qualquer outra. O modal de remarcar (D-23 a D-26), o aviso (D-19), os filtros, a contagem da faixa (D-13) e os atalhos (D-37 a D-41) funcionam como hoje.

### Fora do escopo desta seção

- Backend real e persistência: a consulta criada some ao recarregar, como qualquer outra mudança (D-42, item 7).
- Cadastro, busca ou sugestão de paciente; telefone do paciente (D-43).
- Login e permissões.
- Escolher a duração, encaixe (D-26), consulta recorrente e avisar o paciente.
- Atalho de teclado para "Nova consulta" (D-48, item 6).
- Conferir conflito na tela também ao remarcar (D-45, item 4: fica como está).

### Valores fixos desta seção

- Os mesmos das seções 1 a 3 (`agora` = sexta `2026-12-18T14:00:00-03:00`, semana de `2026-12-14`, profissionais `prof-1` (Dra. Ana Exemplo) e `prof-2` (Dr. Bruno Fictício) e as consultas de referência). Na sexta estão Paula Reis (15:00, 30 min, `prof-1`, Aguardando confirmação) e Rui Teixeira (16:00, 30 min, `prof-2`, Cancelada), e a faixa mostra "1 consulta" (D-13). O sábado 19 e a semana de `2026-12-21` não têm consultas.
- Paciente novo dos critérios: "Lia Exemplo" (nome inventado).
- "Crio a consulta {paciente}, {profissional}, {data}, {horário}" = clico em "Nova consulta", preencho os quatro campos e clico em "Criar consulta".
- A API fake usa `latencyMs: 0` e `failureRate: 0`, salvo quando o critério diz outra coisa. A primeira consulta criada por ela tem o id `nova-001`.
- O CA-202 tem parte em teste de unidade; os CA-222 e CA-223 são testes de unidade; o CA-224 roda no navegador (Playwright); o CA-225 é conferido na revisão. Os outros podem rodar com Testing Library.

### Critérios de aceite

**CA-199. Botão "Nova consulta" no cabeçalho (D-48)**
Dado a tela carregada,
Quando ando com Tab a partir do botão "?",
Então o próximo foco é um botão com texto visível e nome acessível "Nova consulta" e `aria-haspopup="dialog"`, e o seguinte é o primeiro dia da faixa.
E o botão tem o anel de foco visível.

**CA-200. O modal abre com os valores iniciais (D-42, D-44, D-45)**
Dado a sexta selecionada e o profissional "Todos",
Quando clico em "Nova consulta" (e, em outros testes, aperto Enter ou Espaço com o foco nele),
Então abre um diálogo com `aria-modal="true"`, nome "Nova consulta" e descrição "A consulta nasce como Aguardando confirmação e dura 30 minutos.".
E os campos são, nesta ordem: "Paciente" vazio; "Profissional" com "Escolha o profissional" e as opções Dra. Ana Exemplo e Dr. Bruno Fictício; "Data" com `2026-12-18` e mínimo `2026-12-18`; "Horário" com "Escolha o horário" e 20 opções, de 08:00 a 17:30.
E os botões são "Voltar" e "Criar consulta", o foco está em "Paciente" e nenhuma chamada nova à API foi feita.

**CA-201. O profissional vem do filtro (D-44)**
Dado o filtro de profissional em `prof-2`,
Quando abro "Nova consulta",
Então "Profissional" vem com Dr. Bruno Fictício, e posso trocar para Dra. Ana Exemplo.

**CA-202. Data inicial quando o dia selecionado não serve (D-44)**
Dado `initialNewAppointmentValues` (nome sugerido) e, na tela, o dia selecionado na faixa,
Quando o dia selecionado é a quarta 16 (passado), o sábado 19, o domingo 20 ou a sexta 25 (Natal, na semana de `2026-12-21`),
Então a Data inicial é, na ordem, `2026-12-18`, `2026-12-19`, `2026-12-21` e `2026-12-26`.
E com `agora` = sexta 17:45 (e, em outro teste, 17:30 em ponto) e a sexta selecionada, a Data inicial é `2026-12-19`.
E em todos os casos o Horário vem sem escolha.

**CA-203. Fechar sem criar e foco preso (D-42, D-22)**
Dado o modal "Nova consulta" aberto, com "Lia Exemplo" digitado,
Quando aperto Tab a partir de "Criar consulta",
Então o foco volta para "Paciente"; Shift+Tab em "Paciente" vai para "Criar consulta", e a página atrás não recebe foco nem clique.
E quando clico em "Voltar" (e, em outros testes, aperto Esc ou clico no fundo),
Então o modal fecha, o foco volta para "Nova consulta", nada muda na tela e nenhuma chamada nova à API foi feita.
E quando abro de novo, "Paciente" está vazio e os outros campos voltam aos valores iniciais.

**CA-204. Nome do paciente (D-43, D-45)**
Dado o modal aberto com Profissional, Data e Horário válidos,
Quando deixo "Paciente" vazio (e, em outro teste, só com espaços) e clico em "Criar consulta",
Então aparece "Informe o nome do paciente." abaixo de "Paciente", o campo tem `aria-invalid="true"` e `aria-describedby` apontando para o texto, o foco vai para ele, o modal continua aberto e nenhuma chamada à API foi feita.
E quando digito uma letra, a mensagem some e o `aria-invalid` sai.
E quando colo um nome de 81 caracteres, o campo mostra os 81 (sem cortar) e, ao criar, aparece "O nome do paciente pode ter no máximo 80 caracteres.".
E um nome de 80 caracteres é aceito, e " Lia Exemplo " é criado como "Lia Exemplo".

**CA-205. Campos vazios e ordem dos erros (D-45)**
Dado o modal aberto com todos os campos vazios (Data apagada),
Quando clico em "Criar consulta",
Então só aparece o erro de "Paciente".
E quando preencho "Lia Exemplo" e clico de novo, só aparece "Escolha o profissional." em "Profissional".
E depois de escolher o profissional, "Escolha a data." em "Data"; depois de escolher a data, "Escolha o horário." em "Horário". Em cada caso o foco vai para o campo do erro.

**CA-206. Passado (D-45, D-04)**
Dado o modal com "Lia Exemplo" e Dra. Ana Exemplo,
Quando escolho `2026-12-17` às 10:00 e crio,
Então aparece "Escolha uma data e um horário no futuro." em "Data".
E quando escolho `2026-12-18` às 14:00 (igual a `agora`) e, em outro teste, às 13:30,
Então a mesma mensagem aparece em "Horário".
E `2026-12-18` às 14:30 é aceito.

**CA-207. Domingo e feriado (D-45, D-25)**
Dado o modal com "Lia Exemplo", Dra. Ana Exemplo e 10:00,
Quando escolho `2026-12-20`,
Então aparece "A clínica não atende aos domingos. Escolha outro dia." em "Data".
E com `2026-12-25` aparece "25/12 é feriado (Natal). Escolha outro dia.", e com `2027-01-01` aparece "01/01 é feriado (Confraternização Universal). Escolha outro dia.".
E com `2026-12-19` (sábado) a consulta é criada.

**CA-208. Conflito na semana aberta é pego antes de fechar (D-45)**
Dado a sexta selecionada,
Quando tento criar "Lia Exemplo", Dra. Ana Exemplo, `2026-12-18`, 15:00,
Então o modal continua aberto, aparece "Dra. Ana Exemplo já tem uma consulta das 15:00 às 15:30 neste dia. Escolha outro horário." em "Horário", com `aria-invalid="true"`, o foco vai para "Horário" e nenhuma chamada à API foi feita.
E quando troco para 15:30, a mensagem some, e a consulta é criada.

**CA-209. O que não é conflito (D-45, D-26)**
Dado a sexta selecionada,
Quando crio "Lia Exemplo" com Dr. Bruno Fictício às 16:00 (Rui Teixeira, cancelado, no mesmo horário), com Dr. Bruno Fictício às 15:00 (Paula Reis é de outro profissional) ou com Dra. Ana Exemplo às 14:30 (termina às 15:00, só encosta na Paula Reis), cada um em outro teste,
Então a consulta é criada, sem erro de conflito.

**CA-210. Criação otimista na lista do dia (D-46, D-47)**
Dado a sexta selecionada, status "Todos", e a API com `latencyMs: 1000`,
Quando crio "Lia Exemplo", Dra. Ana Exemplo, `2026-12-18`, 16:30,
Então, antes da resposta, o modal já fechou, a lista mostra Paula Reis, Rui Teixeira e Lia Exemplo, nesta ordem, a linha da Lia Exemplo tem a pílula "Aguardando confirmação" e "Salvando…", o ⋯ dela tem `aria-disabled="true"` e está com o foco, a sexta passa de "1 consulta" para "2 consultas" e nenhum aviso de sucesso apareceu.
E quando a resposta chega,
Então "Salvando…" some, o foco continua no ⋯ da Lia Exemplo, a região `role="status"` mostra "Consulta de Lia Exemplo criada para sex, 18 dez, 16:30." sem botão, e a API recebeu uma única chamada de criação.
E `listAppointments` da semana traz a Lia Exemplo com id `nova-001`, `prof-1`, 30 minutos, `awaiting_confirmation` e `patientPhone` vazio.

**CA-211. O menu ⋯ vale para a consulta criada (D-42, D-07)**
Dado a consulta da Lia Exemplo criada como no CA-210,
Quando abro o menu dela,
Então Confirmar, Remarcar e Cancelar estão habilitadas e Realizada e Não compareceu desabilitadas.
E quando confirmo, aparece "Consulta de Lia Exemplo confirmada." e a pílula vira "Confirmada".
E quando, em outro teste, cancelo pelo diálogo da D-22, o aviso tem o "Desfazer", e desfazer volta para "Aguardando confirmação" (CA-165).
E quando, em outro teste, escolho Remarcar, o modal mostra "Consulta de Lia Exemplo com Dra. Ana Exemplo, marcada para sex, 18 dez, 16:30.".

**CA-212. Consulta em outro dia da semana: "Ver consulta" (D-47)**
Dado a sexta selecionada e a API com `latencyMs: 1000`,
Quando crio "Lia Exemplo", Dra. Ana Exemplo, `2026-12-19`, 10:00,
Então a lista da sexta não muda, o sábado passa de "Nenhuma" para "1 consulta", a tela continua na sexta e o foco vai para "Nova consulta".
E quando a resposta chega, o aviso é "Consulta de Lia Exemplo criada para sáb, 19 dez, 10:00." e, na mesma caixa e fora da região `role="status"`, aparece o botão "Ver consulta" com nome acessível "Ver consulta de Lia Exemplo". O foco continua em "Nova consulta".
E quando clico em "Ver consulta",
Então o sábado fica selecionado, a URL tem `dia=2026-12-19`, uma entrada nova entra no histórico, a lista mostra a Lia Exemplo, o aviso some e o foco vai para o ⋯ dela.

**CA-213. Consulta em outra semana (D-47, D-14)**
Dado a sexta selecionada,
Quando crio "Lia Exemplo", Dra. Ana Exemplo, `2026-12-21`, 09:00,
Então a faixa da semana de `2026-12-14` não muda e o aviso "Consulta de Lia Exemplo criada para seg, 21 dez, 09:00." tem o botão "Ver consulta".
E quando clico nele,
Então vejo a semana "21 dez – 27 dez" com a segunda `2026-12-21` selecionada, a região `aria-live` diz "1 consulta em segunda, 21 de dezembro", e o foco vai para o ⋯ da Lia Exemplo quando a lista carrega.
E Voltar do navegador leva de novo à semana de `2026-12-14` com a sexta selecionada.

**CA-214. Consulta escondida pelos filtros (D-47, D-13, D-19)**
Dado a sexta selecionada e o filtro de status "Confirmadas" (a lista mostra "Nenhuma consulta com esses filtros"),
Quando crio "Lia Exemplo", Dra. Ana Exemplo, `2026-12-18`, 16:30,
Então a lista continua vazia, o filtro continua "Confirmadas", a sexta passa de "1 consulta" para "2 consultas" (a contagem não olha o status), o foco vai para "Nova consulta" e o aviso tem o botão "Ver consulta".
E quando clico nele, o status volta para "Todos", a semana e o dia continuam os mesmos, a Lia Exemplo aparece e o foco vai para o ⋯ dela.
E quando, em outro teste, o filtro é de profissional `prof-2` com a busca "paula", e crio a mesma consulta, a sexta continua "Nenhuma" na faixa; "Ver consulta" volta o profissional para "Todos" e esvazia a busca, e o status continua o mesmo.

**CA-215. Falha ao criar: volta atrás e "Revisar" (D-46)**
Dado a sexta selecionada e a API com `latencyMs: 1000` e `failureRate: 1`,
Quando crio "Lia Exemplo", Dra. Ana Exemplo, `2026-12-18`, 16:30, e deixo o foco no ⋯ dela,
Então a linha aparece com "Salvando…" e, quando a falha chega, sai da lista, a sexta volta para "1 consulta" e aparece "Não foi possível criar a consulta de Lia Exemplo. Nada foi salvo." com `role="alert"`.
E na mesma caixa, fora da região `role="alert"`, há o botão "Revisar" com nome acessível "Revisar consulta de Lia Exemplo", e o foco vai para ele (o ⋯ deixou de existir).
E quando, em outro teste, o foco estava no campo de busca quando a falha chegou, ele continua lá.

**CA-216. "Revisar" reabre o modal com os dados (D-46)**
Dado o alerta do CA-215 com o botão "Revisar",
Quando clico em "Revisar",
Então abre o modal "Nova consulta" com "Lia Exemplo", Dra. Ana Exemplo, `2026-12-18` e 16:30, sem nenhum erro, e o foco em "Criar consulta"; nenhuma chamada nova à API foi feita.
E quando clico em "Voltar", o foco vai para o botão "Revisar" e o alerta continua igual.
E quando abro de novo pelo "Revisar", a API volta a responder normalmente e clico em "Criar consulta",
Então o alerta some na hora, a linha volta com "Salvando…" e, com a resposta, acontece o mesmo que no CA-210.

**CA-217. Recusa da API por conflito fora do cache (D-45, D-46)**
Dado a API fake com mais uma consulta, de `prof-1`, em `2026-12-22` às 09:00, 30 min, Confirmada, a semana de `2026-12-21` nunca aberta, e a sexta selecionada,
Quando crio "Lia Exemplo", Dra. Ana Exemplo, `2026-12-22`, 09:00,
Então o modal fecha (a tela não tinha a semana para conferir), o foco vai para "Nova consulta", e quando a API recusa aparece "A consulta de Lia Exemplo não foi criada. Revise os dados." com `role="alert"` e o botão "Revisar"; nenhum aviso de sucesso aparece e o foco continua em "Nova consulta".
E quando clico em "Revisar",
Então o modal abre com os valores enviados, "Dra. Ana Exemplo já tem uma consulta das 09:00 às 09:30 neste dia. Escolha outro horário." aparece em "Horário", com `aria-invalid="true"`, e o foco está em "Horário".
E quando troco para 09:30 e crio, a consulta é criada e o aviso tem "Ver consulta".

**CA-218. Quando o "Revisar" some (D-46, D-19)**
Dado o alerta do CA-215 com o botão "Revisar",
Quando espero 30 minutos (relógio falso),
Então o alerta e o botão continuam.
E quando troco de dia, de semana, de profissional, de status ou digito na busca,
Então o alerta e o botão somem.
E quando, em outro teste, confirmo a Paula Reis, o alerta é substituído por "Consulta de Paula Reis confirmada." sem botão.

**CA-219. Duas criações ao mesmo tempo (D-46)**
Dado a sexta selecionada, a API com `latencyMs: 1000` e falha forçada só na segunda criação,
Quando crio "Lia Exemplo" às 16:30 e, antes da resposta, crio "Nina Amostra" com Dr. Bruno Fictício às 17:00,
Então o botão "Nova consulta" abre o segundo modal normalmente e as duas linhas aparecem com "Salvando…".
E quando as respostas chegam, a Lia Exemplo continua na lista, só a Nina Amostra sai, e aparece o alerta da Nina Amostra com "Revisar".

**CA-220. Atalhos com o modal aberto (D-48, D-38)**
Dado o modal "Nova consulta" aberto com o foco em "Paciente" vazio,
Quando digito "t/?" e aperto ← e →,
Então o campo mostra "t/?", a semana não muda e a ajuda não abre.
E com o foco em "Voltar", ←, →, T, / e ? também não fazem nada fora do modal.
E Esc fecha o modal como no CA-203.
E o painel de ajuda continua com os mesmos 5 atalhos (CA-192).

**CA-221. Antes de os profissionais carregarem (D-48)**
Dado a API com `listProfessionals` ainda sem resposta,
Quando clico em "Nova consulta" (e, em outro teste, aperto Enter com o foco nele),
Então o botão tem `aria-disabled="true"`, continua focável e o modal não abre.
E quando a lista chega, o mesmo clique abre o modal com os dois profissionais.

**CA-222. Regra da nova consulta (unidade, D-43, D-45)**
Dado a função pura de validação da nova consulta em `lib/` (nome a cargo do planejamento), com `agora` e as consultas de referência,
Quando recebe cada caso dos CA-204 a CA-209,
Então devolve o mesmo campo e a mesma mensagem, ou nenhum erro, e o nome normalizado.
E aceita 17:30 (30 min termina às 18:00) e recusa "08:15" com "Horário fora do atendimento da clínica.".
E com o processo em `TZ=Asia/Tokyo` o resultado é o mesmo (D-01).
E as mensagens comuns são as mesmas do remarcar: os testes de `validateReschedule` continuam passando sem mudança.

**CA-223. API fake: `createAppointment` (unidade, D-42, D-46, D-29)**
Dado a API fake com as consultas de referência,
Quando crio " Lia Exemplo ", `prof-1`, `2026-12-18` 16:30, com o `now` = `agora`,
Então ela devolve a consulta com id `nova-001`, "Lia Exemplo", 30 minutos, `awaiting_confirmation` e `patientPhone` vazio, `listAppointments` da semana passa a trazê-la, e o array recebido nas opções não mudou.
E a segunda criação recebe `nova-002`.
E com conflito, nome vazio, profissional que não existe, passado, domingo ou feriado, ela rejeita com `ActionRefusedError` com a mensagem e o campo da D-45 (`patient`, `professional`, `date` ou `time`), e nada é criado.
E com `latencyMs: 50` a resposta só chega depois de 50 ms; com `failureRate: 1` e `failOnlyOnChanges: true`, a criação rejeita com "Não foi possível salvar a alteração." e nada é criado, enquanto `listAppointments` continua respondendo.
E cancelar a consulta criada e desfazer pela API volta para `awaiting_confirmation` (D-35).

**CA-224. Celular e axe (D-30, D-48, navegador)**
Dado as larguras 320 e 375 px,
Quando meço a página,
Então ela não rola na horizontal, e o botão "Nova consulta" ocupa a largura toda numa linha abaixo do intervalo de datas, com pelo menos 44 px de altura.
E com o modal aberto, ele cabe na janela com a margem da D-30 (rola por dentro se for preciso), os quatro campos e os dois botões têm pelo menos 44 px de altura, e os botões ficam em coluna.
E o aviso com "Ver consulta" e o alerta com "Revisar" aparecem inteiros, e os botões têm pelo menos 44×44 px.
E o axe com o modal aberto e com um erro de campo visível, no desktop e a 375 px, não encontra violações sérias nem críticas.

**CA-225. README cita o extra e por que não tem backend (revisão)**
Dado o README depois desta seção,
Quando o leio,
Então ele tem a seção "Nova consulta" dizendo que é um extra (não pedido no enunciado, #31 a #34), os campos e as regras (sem passado, sem domingo e feriado, dentro do horário da clínica, sem conflito com o mesmo profissional, nasce Aguardando confirmação, 30 minutos), e por que não tem backend: a API é fake e em memória, o enunciado aceita API fake, a consulta some ao recarregar, e `AgendaApi.createAppointment` é o ponto para ligar um servidor que confira as mesmas regras.
E a linha "Cadastro de paciente" de "O que ficou de fora" diz que o nome é digitado na nova consulta e que não há cadastro.
E "Nova consulta" sai do item "Extra planejado, não feito" e de "Próximos passos", e a tabela de decisões traz as D-42 a D-48.

### Critérios das histórias anteriores que mudam

- CA-194 (seção 3): o foco depois do botão "?" passa a ser "Nova consulta", e não o primeiro dia da faixa. O resto do critério continua igual. Os testes que contam Tabs desde o topo (`e2e/teclado.spec.ts`) precisam de mais um Tab.
- CA-198 (seção 3): continua valendo; o CA-225 acrescenta ao README.
- Nenhum outro é substituído. O CA-131 (remarcar, conflito só na API) continua valendo: a conferência de conflito na tela vale só para a nova consulta (D-45, item 4).

### Pendências

- As decisões **D-42 a D-48 estão pendentes de aval**. Dependem delas: CA-200, CA-210, CA-211 e CA-223 (D-42), CA-204, CA-222 e CA-223 (D-43), CA-200 a CA-202 (D-44), CA-204 a CA-209, CA-222 e CA-223 (D-45), CA-210 e CA-215 a CA-219 (D-46), CA-210 e CA-212 a CA-214 (D-47), CA-199, CA-220, CA-221 e CA-224 (D-48).
- A D-42 fixa a duração em 30 minutos e não oferece campo de duração. Se a "duração padrão da agenda" da issue #31 for outra, só a constante muda.
- A D-44 deixa o horário inicial vazio, em vez do "primeiro horário livre" que a issue deixava em aberto.
- A D-45 confere conflito na tela (com a semana em cache) só na nova consulta; o remarcar continua conferindo só na API. Se preferirem igualar, o remarcar muda junto e o CA-131 é revisto.
- A D-46 mantém a atualização otimista que a issue #34 pede, ao contrário do remarcar (D-23, item 5), e por isso precisa do "Revisar" para não perder os dados na falha.
