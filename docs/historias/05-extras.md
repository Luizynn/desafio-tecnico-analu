# História 05. Extras

- **Data:** 2026-12-21
- **Prioridade:** extras, depois de todos os obrigatórios e bônus (histórias 01 a 04). Nenhum extra pode quebrar um critério das histórias anteriores. Cada extra é uma seção própria, entregue e revisada sozinha, na ordem abaixo.
- **Seções:**
  1. Remarcar depois de "Não compareceu" (#44 a #46).
  2. Desfazer após cancelar (#38 a #40). Reaproveita o aviso com ação da seção 1.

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
