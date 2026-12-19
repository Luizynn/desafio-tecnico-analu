# História 03. Menu de ações ⋯ da consulta

- **Data:** 2026-12-19
- **Issues:** #15 a #21 (fase 4: menu de ações ⋯)
- **Prioridade:** obrigatória. É o centro do desafio. Nada de bônus entra nesta história, exceto o que já vem de graça das fases anteriores (URL).
- **Decisões usadas:** D-02 (remarcar volta para Aguardando), D-07 (tabela de ações), D-08 (revalidação com o `now` do clique), D-09 e D-12 (data sugerida), D-11 (data inválida), D-13 (contagem), D-15 (canceladas na lista), e as novas D-17 a D-21.
- **Spec visual:** `docs/design/agenda.md` (o espaço do ⋯ reservado na fase 3 vira o botão, com o mesmo tamanho).

## História

**Como** recepcionista da clínica,
**quero** abrir um menu ⋯ em cada consulta e escolher Confirmar, Remarcar, Cancelar, Realizada ou Não compareceu, vendo na hora quais ações valem e por que as outras não valem,
**para** atualizar a agenda sem sair da tela e sem errar o status.

**Como** recepcionista que usa só o teclado ou leitor de tela,
**quero** que o menu funcione como os menus do sistema (setas, Enter, Esc) e diga de qual consulta ele é,
**para** trabalhar tão rápido quanto quem usa o mouse.

## Fora do escopo desta história

- Modal para escolher a data ao remarcar (#23). Nesta fase Remarcar aplica a data sugerida (D-17).
- Confirmação antes de cancelar (#22). Nesta fase Cancelar é direto (D-18).
- Atualização otimista com volta atrás (#25) e falha simulada na página. Nesta fase a tela espera a API (D-20).
- Layout de celular (bônus da fase 5). O menu só precisa não ser cortado na tela pequena (CA-102).
- Busca por letra dentro do menu (D-21) e histórico de mudanças de status.

## Nomes no código

- Regras: `getAvailableActions(appointment, now)`, `applyAction(appointment, action, now, newStart?)` e `suggestRescheduleDate(appointment, now)` em `lib/appointment-rules.ts`. A interface só lê o resultado delas.
- Ações e textos: `ACTIONS` e `ACTION_LABEL` em `lib/types.ts`. A ordem no menu é sempre a de `ACTIONS`: Confirmar, Remarcar, Cancelar, Realizada, Não compareceu.
- "Habilitado" = `enabled: true`. "Motivo" = o `reason` devolvido pela regra, mostrado sem alteração.
- Mensagens de sucesso (D-19): "Consulta de {paciente} confirmada.", "… remarcada para {dia}, {data}, {hora}." (D-17), "… cancelada.", "… marcada como realizada.", "… marcada como não compareceu.".
- Mensagens de falha (D-20): "Não foi possível {confirmar | remarcar | cancelar | marcar como realizada | marcar como não compareceu} a consulta de {paciente}. Tente de novo."

## Valores fixos usados nos critérios

Os mesmos da história 02: `agora` = sexta `2026-12-18T14:00:00-03:00`, semana de `2026-12-14`, e as consultas de referência:

| Dia        | Início | Paciente         | Status                 | Passou? | Ações habilitadas (D-07)                      |
| ---------- | ------ | ---------------- | ---------------------- | ------- | --------------------------------------------- |
| qua 16 dez | 08:30  | Márcia Conceição | Confirmada             | Sim     | Remarcar, Cancelar, Realizada, Não compareceu |
| qua 16 dez | 09:00  | José Antônio     | Aguardando confirmação | Sim     | Remarcar, Cancelar, Realizada, Não compareceu |
| qua 16 dez | 10:00  | Marcos Lima      | Cancelada              | Sim     | nenhuma                                       |
| qua 16 dez | 11:00  | Ana Júlia Souza  | Realizada              | Sim     | nenhuma                                       |
| qua 16 dez | 14:00  | João Marcelo     | Não compareceu         | Sim     | Remarcar, Cancelar                            |
| sex 18 dez | 15:00  | Paula Reis       | Aguardando confirmação | Não     | Confirmar, Remarcar, Cancelar                 |
| sex 18 dez | 16:00  | Rui Teixeira     | Cancelada              | Não     | nenhuma                                       |

Datas sugeridas para remarcar (D-09, D-12): Paula Reis vai para **sáb 26 dez, 15:00** (sex 25 é Natal); João Marcelo vai para **qua 23 dez, 14:00**; Márcia Conceição vai para **qua 23 dez, 08:30**.

A API fake dos testes usa `latencyMs: 0` e `failureRate: 0`, salvo quando o critério diz outra coisa.

## Critérios de aceite

### N. Botão ⋯, rótulo e ARIA

**CA-84. Botão com rótulo da consulta**
Dado a sexta selecionada,
Quando a lista aparece,
Então cada linha tem um botão ⋯ no espaço reservado na fase 3, e o da Paula Reis tem o nome acessível "Ações da consulta de Paula Reis às 15:00" (hora em São Paulo, `HH:mm`, mesmo com o navegador em `TZ=UTC`).

**CA-85. ARIA com o menu fechado e aberto**
Dado o ⋯ da Paula Reis,
Quando o menu está fechado,
Então o botão tem `aria-haspopup="menu"` e `aria-expanded="false"`, e nenhum elemento `role="menu"` existe na página.
E quando o menu abre,
Então o botão tem `aria-expanded="true"` e `aria-controls` com o id do elemento `role="menu"`, o menu tem nome acessível vindo do botão (`aria-labelledby`), tem 5 filhos `role="menuitem"` na ordem de `ACTIONS`, e só os itens desabilitados têm `aria-disabled="true"`.

**CA-86. Abrir com clique**
Dado o menu da Paula Reis fechado,
Quando clico no ⋯,
Então o menu abre logo abaixo do botão e o foco vai para "Confirmar" (primeiro habilitado, D-21).
E quando clico no ⋯ de novo,
Então o menu fecha e o foco fica no ⋯.

**CA-87. Um menu aberto por vez**
Dado o menu da Márcia Conceição aberto (quarta),
Quando clico no ⋯ do José Antônio,
Então o menu da Márcia fecha, o do José abre no mesmo clique, existe um só `role="menu"` na página e só o ⋯ do José tem `aria-expanded="true"`.

### O. Teclado (padrão WAI-ARIA Menu Button, D-21)

**CA-88. Enter, Espaço e seta para baixo abrem no primeiro habilitado**
Dado o foco no ⋯ da Paula Reis e o menu fechado,
Quando aperto Enter (e, em outro teste, Espaço, e em outro, seta para baixo),
Então o menu abre e o foco vai para "Confirmar".
E dado o foco no ⋯ do João Marcelo,
Quando aperto Enter,
Então o foco vai para "Remarcar" (Confirmar está desabilitado e é pulado).

**CA-89. Seta para cima abre no último habilitado**
Dado o foco no ⋯ da Paula Reis e o menu fechado,
Quando aperto seta para cima,
Então o menu abre e o foco vai para "Cancelar" (Realizada e Não compareceu estão desabilitados).

**CA-90. Setas pulam desabilitados e dão a volta**
Dado o menu da Paula Reis aberto com o foco em "Confirmar",
Quando aperto seta para baixo três vezes,
Então o foco passa por "Remarcar", "Cancelar" e volta para "Confirmar" (Realizada e Não compareceu nunca recebem foco).
E quando aperto seta para cima,
Então o foco vai para "Cancelar".

**CA-91. Pular desabilitado no começo da lista**
Dado o menu do João Marcelo aberto com o foco em "Remarcar",
Quando aperto seta para cima,
Então o foco vai para "Cancelar" (dá a volta pulando Confirmar, Não compareceu e Realizada).
E quando aperto seta para baixo,
Então o foco volta para "Remarcar".

**CA-92. Home e End**
Dado o menu da Paula Reis aberto com o foco em "Remarcar",
Quando aperto End,
Então o foco vai para "Cancelar".
E quando aperto Home,
Então o foco vai para "Confirmar".
E dado o menu do João Marcelo aberto, Home vai para "Remarcar" e End vai para "Cancelar".

**CA-93. Menu com todos os itens desabilitados**
Dado o foco no ⋯ do Marcos Lima (Cancelada),
Quando aperto Enter,
Então o menu abre com as 5 ações desabilitadas, o foco vai para "Confirmar", e as setas, Home e End percorrem os 5 itens.
E quando aperto Enter ou Espaço num item,
Então nada muda: o status continua "Cancelada", o menu continua aberto e nenhuma chamada à API é feita.

**CA-94. Esc fecha e devolve o foco**
Dado o menu da Paula Reis aberto com o foco em "Remarcar",
Quando aperto Esc,
Então o menu fecha, o ⋯ tem `aria-expanded="false"`, o foco volta para o ⋯ da Paula Reis e nada mais na tela muda (busca e filtros continuam iguais).

**CA-95. Clique fora numa área sem foco**
Dado o menu da Paula Reis aberto,
Quando clico no fundo da página (fora do menu e de qualquer controle),
Então o menu fecha e o foco volta para o ⋯ da Paula Reis.

**CA-96. Clique fora num controle**
Dado o menu da Paula Reis aberto,
Quando clico no campo de busca,
Então o menu fecha e o foco fica no campo de busca.

**CA-97. Tab fecha o menu**
Dado o menu da Paula Reis aberto,
Quando aperto Tab,
Então o menu fecha e o foco vai para o próximo elemento da página depois do ⋯ da Paula Reis (o ⋯ do Rui Teixeira).
E com Shift+Tab, o menu fecha e o foco vai para o elemento anterior ao ⋯ da Paula Reis.

### P. Itens desabilitados e regra do menu

**CA-98. O menu segue a tabela da D-07**
Dado o `agora` fixo,
Quando abro o menu de cada consulta de referência,
Então as ações habilitadas são exatamente as da tabela de "Valores fixos", e as outras aparecem desabilitadas (nenhuma ação some do menu).

**CA-99. Item desabilitado mostra o motivo**
Dado o menu da Paula Reis aberto,
Quando vejo "Realizada" e "Não compareceu",
Então os dois aparecem com aparência de desabilitado e com o texto "A consulta ainda não começou" escrito no item, ligado a ele por `aria-describedby`.
E no menu do José Antônio, "Confirmar" mostra "A consulta já começou"; no da Márcia Conceição, "A consulta já está confirmada"; no do João Marcelo, "Realizada" mostra "A falta já foi registrada"; no do Marcos Lima, os 5 mostram "Consultas canceladas não podem ser alteradas".

**CA-100. Item desabilitado não dispara ação**
Dado o menu da Paula Reis aberto,
Quando clico em "Realizada",
Então o status continua "Aguardando confirmação", nenhuma chamada à API é feita, o menu continua aberto e nenhuma mensagem aparece (a região de aviso, sempre presente para o leitor de tela, continua vazia).

**CA-101. Menu não é cortado embaixo**
Dado a janela com 1280×720 e a última consulta de um dia com muitas consultas encostada na borda de baixo,
Quando abro o menu dela,
Então o menu inteiro fica visível dentro da janela (abre para cima, se não couber embaixo), sem barra de rolagem nova e sem ser cortado pelo card.

**CA-102. Menu não é cortado na lateral nem em tela pequena**
Dado a janela com 375×667,
Quando abro o menu de qualquer consulta,
Então o menu inteiro fica dentro da janela na horizontal e na vertical, e o texto do motivo quebra linha em vez de sair do menu.

**CA-103. As ações usam o "agora" de quando o menu abre (D-08)**
Dado a tela aberta às 14:00 e o relógio avançado para 15:00 sem recarregar,
Quando abro o menu da Paula Reis,
Então "Confirmar" está desabilitado com "A consulta já começou", e "Realizada" e "Não compareceu" estão habilitados.

### Q. A ação muda a tela na hora (D-19)

**CA-104. Confirmar**
Dado a sexta selecionada, status "Todos",
Quando escolho "Confirmar" no menu da Paula Reis,
Então a pílula dela vira "Confirmada", o menu fecha, o foco volta para o ⋯ da Paula Reis, aparece "Consulta de Paula Reis confirmada." numa região `role="status"`, e a sexta continua com "1 consulta" na faixa.
E quando abro o menu de novo,
Então "Confirmar" está desabilitado com "A consulta já está confirmada".

**CA-105. Realizada e Não compareceu**
Dado a quarta selecionada,
Quando escolho "Não compareceu" no menu do José Antônio,
Então a pílula dele vira "Não compareceu" e aparece "Consulta de José Antônio marcada como não compareceu.".
E quando escolho "Realizada" no menu da Márcia Conceição,
Então a pílula dela vira "Realizada", aparece "Consulta de Márcia Conceição marcada como realizada." e, ao abrir o menu dela de novo, as 5 ações estão desabilitadas.

**CA-106. A contagem da faixa muda na hora**
Dado a sexta com "1 consulta" na faixa,
Quando cancelo a Paula Reis,
Então a sexta passa a mostrar "Nenhuma" sem recarregar nada (canceladas não contam, D-13).

**CA-107. A consulta sai da lista quando deixa de passar pelo filtro**
Dado a sexta selecionada e o filtro de status "Aguardando confirmação" (a lista mostra só a Paula Reis),
Quando escolho "Confirmar" no menu dela,
Então a Paula Reis sai da lista na hora, a lista mostra "Nenhuma consulta com esses filtros", o filtro continua em "Aguardando confirmação", a mensagem "Consulta de Paula Reis confirmada." aparece e o foco vai para o título do card do dia.
E quando escolho o status "Confirmadas",
Então a Paula Reis aparece com a pílula "Confirmada".

**CA-108. Para onde vai o foco quando a linha some**
Dado a quarta selecionada, status "Todos",
Quando remarco a Márcia Conceição (primeira da lista),
Então ela sai da lista e o foco vai para o ⋯ do José Antônio (a seguinte).
E quando remarco o João Marcelo (último da lista),
Então ele sai da lista e o foco vai para o ⋯ da Ana Júlia Souza (a anterior).

**CA-109. Por quanto tempo o aviso fica**
Dado a mensagem "Consulta de Paula Reis confirmada." na tela,
Quando espero 30 segundos,
Então ela continua na tela.
E quando troco de dia, de semana ou de filtro, ou faço outra ação,
Então ela some ou é substituída pela nova.

**CA-110. Cancelar sem confirmação nesta fase (D-18)**
Dado a sexta selecionada, status "Todos",
Quando escolho "Cancelar" no menu da Paula Reis,
Então nenhum diálogo aparece, a linha dela continua na lista com hora e nome riscados e a pílula "Cancelada" (D-15), aparece "Consulta de Paula Reis cancelada." e, ao abrir o menu de novo, as 5 ações estão desabilitadas.

**CA-111. Remarcar aplica a data sugerida (D-17)**
Dado a sexta selecionada, status "Todos",
Quando escolho "Remarcar" no menu da Paula Reis,
Então ela sai da lista da sexta, a faixa mostra "Nenhuma" na sexta, a tela continua na sexta, e aparece "Consulta de Paula Reis remarcada para sáb, 26 dez, 15:00.".
E quando vou para a semana de `2026-12-21` e seleciono o sábado 26,
Então a Paula Reis aparece às 15:00 com a pílula "Aguardando confirmação" e o sábado mostra "1 consulta".

**CA-112. Remarcar uma consulta "Não compareceu" (D-03, D-02)**
Dado a quarta selecionada,
Quando escolho "Remarcar" no menu do João Marcelo,
Então ele sai da lista da quarta, a quarta passa de "4 consultas" para "3 consultas", e aparece "Consulta de João Marcelo remarcada para qua, 23 dez, 14:00.".
E na semana de `2026-12-21`, a quarta 23 mostra "1 consulta" e o João Marcelo aparece com "Aguardando confirmação".

### R. Salvando e falha (D-20)

**CA-113. Enquanto salva**
Dado a API fake com `latencyMs: 1000`,
Quando escolho "Confirmar" no menu da Paula Reis,
Então, até a resposta chegar, a pílula continua "Aguardando confirmação", a linha mostra "Salvando…", o ⋯ dela tem `aria-disabled="true"` e não abre o menu, e o ⋯ do Rui Teixeira continua funcionando.
E quando a resposta chega,
Então acontece o mesmo que no CA-104, e a API recebeu uma única chamada.

**CA-114. A API falha**
Dado a API fake com `failureRate: 1`,
Quando escolho "Confirmar" no menu da Paula Reis,
Então a pílula continua "Aguardando confirmação", a contagem da faixa não muda, aparece "Não foi possível confirmar a consulta de Paula Reis. Tente de novo." com `role="alert"`, o ⋯ dela volta a funcionar e recebe o foco.
E quando a API volta a responder e escolho "Confirmar" de novo,
Então a ação dá certo como no CA-104.

**CA-115. A regra muda entre abrir o menu e escolher (D-08)**
Dado o relógio às 14:59:59 e o menu da Paula Reis aberto com "Confirmar" habilitado,
Quando o relógio passa das 15:00 e escolho "Confirmar",
Então a pílula continua "Aguardando confirmação" e aparece "A consulta já começou." com `role="alert"`.

**CA-116. Falha não afeta outras consultas**
Dado a quarta selecionada e uma ação no José Antônio que falhou,
Quando escolho "Realizada" no menu da Márcia Conceição com a API respondendo normalmente,
Então a Márcia vira "Realizada", a mensagem de erro do José é substituída por "Consulta de Márcia Conceição marcada como realizada." e o José continua com "Aguardando confirmação".

## Pendências

- As decisões **D-17, D-18, D-19, D-20 e D-21 estão pendentes de aval da Camila**. Dependem delas: CA-86 a CA-97 e CA-100 (D-21), CA-104 a CA-109 (D-19), CA-110 (D-18), CA-111 e CA-112 (D-17), CA-113 a CA-116 (D-20).
- A D-18 aceita, até a #22, que um clique errado cancele uma consulta sem volta. Se a Camila não aceitar esse risco, a #22 sobe para dentro da fase 4.

### Resolvidas

- Método da API para aplicar a ação (D-20): `AgendaApi.applyAppointmentAction(id, action, now)`, em `lib/api.ts`. Confere a regra de novo com o `now` recebido e recusa com `ActionRefusedError` se a ação deixou de valer (CA-115).
- Texto das issues #15 a #21 conferido com estes critérios.
