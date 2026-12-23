# História 06. Arrastar e soltar (enunciado atualizado)

- **Data:** 2026-12-22
- **Origem:** o enunciado mudou de nome ("Agenda com drag n drop", `desafios/agenda-dragndrop.md`) e ganhou um entregável novo: "drag n drop se possivel com um calendario". O resto do enunciado é igual ao antigo.
- **Prioridade:** entregável novo, mas com "se possível" no texto. Entra depois de tudo o que já está entregue (histórias 01 a 05) e não pode quebrar nenhum critério delas. O menu ⋯ continua sendo o centro do desafio: se algo desta história atrasar ou mexer no menu, sai de escopo.
- **Decisões usadas:** D-01, D-02, D-04, D-05, D-07, D-08, D-13, D-15, D-19, D-21, D-23 a D-27, D-30, D-37, D-38, D-46, D-60, e as novas D-61 a D-67 (aprovadas em 2026-12-23).
- **Spec visual:** a escrever em `docs/design/arrastar.md`, a partir da D-65 (fantasma, linha de origem, alvos válidos e inválidos, cursor).

## História

**Como** recepcionista da clínica, usando mouse no balcão ou o celular no corredor,
**quero** pegar uma consulta da lista do dia e soltar em outro dia da faixa da semana,
**para** remarcar no mesmo horário com um gesto só, enquanto falo com o paciente ao telefone, sem abrir o menu ⋯ e o modal.

## O que muda e o que não muda

- Muda: as linhas da lista do dia cuja ação Remarcar está habilitada podem ser arrastadas com mouse, caneta ou toque e soltas num dia da faixa da semana (D-61, D-62). Soltar é remarcar para aquele dia, no mesmo horário (D-63).
- Não muda: soltar usa exatamente o caminho do remarcar otimista da D-60 (mesma validação de `validateReschedule`, mesma mudança na hora, mesmo "Salvando…", mesma volta atrás com alerta e "Revisar", mesmo aviso de sucesso). O menu ⋯, o modal de remarcar, a faixa, a visão do mês, os atalhos e a ordem do Tab ficam como estão. Nenhum método novo na `AgendaApi`.

## Fora do escopo

- Soltar em outra semana, inclusive segurar sobre ‹ › para trocar de semana (D-62, item 3). Para outra semana, a recepção usa "Remarcar" no menu ⋯.
- Arrastar na visão do mês. Lá não há lista de consultas para pegar, e a grade não recebe soltar (D-62, item 4).
- Escolher o horário ao soltar (por exemplo, uma grade de horários por dia). O horário é o mesmo de antes (D-63).
- Arrastar dentro da lista para mudar o horário no mesmo dia.
- Arrastar com o teclado (o "Remarcar" do menu é o caminho do teclado, D-66).
- Arrastar várias consultas de uma vez, trocar o profissional arrastando, encaixe por cima de outra consulta (D-26).
- Biblioteca de arrastar e soltar e a API HTML5 de drag and drop (D-67).

## Nomes no código

- Regra do alvo: o estado de cada dia da faixa durante o arraste (origem, válido, inválido com motivo) é uma função pura em `lib/`, que chama `validateReschedule` (D-23 a D-26) com o mesmo horário de parede no dia do alvo e as consultas da semana em cache. Nome a cargo do planejamento.
- Caminho da remarcação: o mesmo de `saveReschedule` em `AgendaScreen` e `applyAppointmentAction` em `hooks/useAppointmentAction.ts` (D-60).
- Textos: a recusa antes de mudar é texto novo em `lib/action-feedback.ts` (D-63, item 4). Falha, recusa da API e sucesso são os de hoje (`rescheduleFailureMessage`, `rescheduleRefusedMessage`, `actionSuccessMessage`).

## Valores fixos usados nos critérios

- Os mesmos da história 05: `agora` = sexta `2026-12-18T14:00:00-03:00`, semana de `2026-12-14`, profissionais `prof-1` (Dra. Ana Exemplo) e `prof-2` (Dr. Bruno Fictício), e as consultas de referência:

| Dia        | Início | Duração | Paciente         | Profissional | Status                 |
| ---------- | ------ | ------- | ---------------- | ------------ | ---------------------- |
| qua 16 dez | 08:30  | 30 min  | Márcia Conceição | prof-1       | Confirmada             |
| qua 16 dez | 09:00  | 30 min  | José Antônio     | prof-2       | Aguardando confirmação |
| qua 16 dez | 10:00  | 30 min  | Marcos Lima      | prof-1       | Cancelada              |
| qua 16 dez | 11:00  | 30 min  | Ana Júlia Souza  | prof-2       | Realizada              |
| qua 16 dez | 14:00  | 60 min  | João Marcelo     | prof-1       | Não compareceu         |
| sex 18 dez | 15:00  | 30 min  | Paula Reis       | prof-1       | Aguardando confirmação |
| sex 18 dez | 16:00  | 30 min  | Rui Teixeira     | prof-2       | Cancelada              |

- Com esses dados, na semana de `2026-12-14`: a sexta mostra "1 consulta", o sábado 19 e o domingo 20 mostram "Nenhuma". Nenhum dia da semana é feriado.
- "Consulta de teste" é uma consulta a mais, só no critério que a cita, com o paciente fictício Lia Exemplo.
- "Arrasto X para Y" = com o mouse: aperto o botão principal na linha de X, fora do ⋯, movo mais de 5 px, levo o ponteiro até o botão do dia Y na faixa e solto (D-64). "A API segurando a resposta" = latência controlada pelo teste. "API falhando" = `failureRate: 1`.
- A API fake usa `latencyMs: 0` e `failureRate: 0`, salvo quando o critério diz outra coisa.
- Testes de integração (Testing Library) simulam o ponteiro com `pointerdown`, `pointermove` e `pointerup` (com `pointerId`, `pointerType`, `clientX` e `clientY`) e fixam a posição dos dias da faixa (o jsdom não calcula layout; o jeito de fixar fica com o planejamento). O toque com segurar usa relógio falso.
- Os CA-278 a CA-280 rodam no navegador (Playwright): mouse em 1280 px e toque em 375 px com `hasTouch`. O CA-277 é teste de unidade. O CA-281 é conferido na revisão. Os outros rodam com Testing Library na largura de desktop.

## Critérios de aceite

### Caminho feliz

**CA-261. Soltar em outro dia remarca na hora (D-61, D-63, D-66)**
Dado a sexta 18 selecionada, status "Todos", e a API segurando a resposta,
Quando arrasto a Paula Reis para o sábado 19,
Então a Paula Reis sai da lista da sexta na hora, a sexta mostra "Nenhuma", o sábado mostra "1 consulta", a tela continua na sexta, a URL não muda, o foco vai para o ⋯ do Rui Teixeira (D-19) e a API recebeu uma única chamada `reschedule` com início `2026-12-19T15:00:00-03:00`, mas ainda não aparece aviso de sucesso.
E quando a resposta chega,
Então aparece "Consulta de Paula Reis remarcada para sáb, 19 dez, 15:00." na região `role="status"`, e ao abrir o sábado ela aparece às 15:00 com "Aguardando confirmação" (D-02).

**CA-262. Enquanto salva (D-61, D-60 item 3, D-27 item 9)**
Dado o CA-261 com a API ainda segurando a resposta,
Quando clico no sábado 19,
Então a Paula Reis aparece às 15:00 com "Aguardando confirmação" e "Salvando…", e o ⋯ dela tem `aria-disabled="true"`.
E quando tento arrastar a linha dela para a sexta, nenhum fantasma aparece, nada muda e nenhuma chamada nova é feita.
E uma linha provisória de "Nova consulta" que está salvando (D-46) também não arrasta.

**CA-263. Mesmo dia, fora dos dias, ‹ › e Esc não fazem nada (D-62, D-64)**
Dado a sexta 18 selecionada,
Quando arrasto a Paula Reis e (a) solto sobre a sexta, (b) solto sobre a lista, (c) seguro 2 segundos sobre "Próxima semana" e solto ali, ou (d) aperto Esc com o botão ainda apertado e depois solto sobre o sábado,
Então nada muda: a Paula Reis continua na sexta às 15:00 com "Aguardando confirmação", as contagens da faixa são as mesmas, a semana e a URL não mudam, nenhuma chamada à API é feita, nenhum aviso nem alerta aparece, e o foco fica onde estava.
E o fantasma e as marcações dos dias (CA-274) somem na hora em que solto ou aperto Esc.

**CA-264. Clique, movimento curto e o ⋯ não arrastam (D-64)**
Dado a sexta 18 selecionada,
Quando aperto e solto o mouse na linha da Paula Reis sem mover, ou movendo 4 px,
Então nenhum fantasma aparece e nada muda.
E quando aperto o mouse no ⋯ da Paula Reis, movo até o sábado e solto, nada é arrastado nem remarcado, e o menu não abre.
E um clique normal no ⋯ abre o menu, como antes (CA-86).
E apertar com o botão direito ou o do meio e mover não arrasta.

**CA-265. Só arrasta quem pode ser remarcado (D-61, D-07)**
Dado a quarta 16 selecionada, status "Todos",
Quando passo o mouse sobre cada linha,
Então Márcia Conceição (Confirmada, já passou), José Antônio (Aguardando, já passou) e João Marcelo (Não compareceu) mostram o cursor de pegar (`grab`), e Marcos Lima (Cancelada) e Ana Júlia Souza (Realizada) mostram o cursor normal.
E quando arrasto cada uma para o sábado 19, Márcia Conceição, José Antônio e João Marcelo são remarcados para o sábado no mesmo horário, com "Aguardando confirmação" (D-02, D-03, D-06); Marcos Lima e Ana Júlia Souza não mostram fantasma, nada muda e nenhuma chamada é feita.

**CA-266. Mesmo horário de parede e mesma duração (D-63, D-01)**
Dado a quarta 16 selecionada,
Quando arrasto o João Marcelo (14:00, 60 min) para o sábado 19,
Então a API recebe início `2026-12-19T14:00:00-03:00`, a consulta continua com 60 minutos e o aviso é "Consulta de João Marcelo remarcada para sáb, 19 dez, 14:00.".
E com o processo em outro fuso (`TZ=UTC` e `TZ=Asia/Tokyo`), o início enviado e o aviso são os mesmos.

### Recusa antes de mudar a tela

**CA-267. Dia que já passou (D-63, D-23 item 4)**
Dado a sexta 18 selecionada,
Quando arrasto a Paula Reis para a quinta 17,
Então a Paula Reis continua na sexta às 15:00, sem piscar, nenhuma chamada à API é feita e aparece, com `role="alert"`, "A consulta de Paula Reis não foi remarcada para qui, 17 dez, 15:00. Escolha uma data e um horário no futuro.".
E na mesma caixa, fora da região `role="alert"`, aparece o botão "Revisar", com nome acessível "Revisar remarcação de Paula Reis".
E o foco não se move (D-27, item 7).
E quando clico em "Revisar", abre o modal "Remarcar consulta" com "Nova data" `2026-12-17` e "Horário" 15:00, a mensagem "Escolha uma data e um horário no futuro." abaixo de "Nova data", com `aria-invalid="true"`, e o foco em "Nova data".
E "Voltar" fecha o modal, devolve o foco ao "Revisar" e o alerta continua (D-60, item 6).

**CA-268. Hoje, num horário que já começou (D-63, D-04)**
Dado a quarta 16 selecionada e `agora` = sexta 14:00 em ponto,
Quando arrasto o João Marcelo (14:00) para a sexta 18,
Então nada muda, nenhuma chamada é feita e aparece "A consulta de João Marcelo não foi remarcada para sex, 18 dez, 14:00. Escolha uma data e um horário no futuro." com o botão "Revisar".
E "Revisar" abre o modal com `2026-12-18` e 14:00, a mensagem abaixo de "Horário" e o foco nele.

**CA-269. Domingo e feriado (D-63, D-25)**
Dado a sexta 18 selecionada,
Quando arrasto a Paula Reis para o domingo 20,
Então nada muda e aparece "A consulta de Paula Reis não foi remarcada para dom, 20 dez, 15:00. A clínica não atende aos domingos. Escolha outro dia." com "Revisar", que abre o modal com `2026-12-20`, 15:00 e a mensagem abaixo de "Nova data".
E dado a semana de `2026-12-21` com uma consulta de teste na quarta 23 às 10:00 (30 min, `prof-2`, Aguardando confirmação) e a quarta selecionada,
Quando arrasto a Lia Exemplo para a sexta 25,
Então aparece "A consulta de Lia Exemplo não foi remarcada para sex, 25 dez, 10:00. 25/12 é feriado (Natal). Escolha outro dia.".

**CA-270. Conflito com o mesmo profissional, na semana em cache (D-63, D-26, D-60 item 1)**
Dado a quarta 16 selecionada e uma consulta de teste no sábado 19 às 08:30 (30 min, `prof-1`, Confirmada),
Quando arrasto a Márcia Conceição (`prof-1`, 08:30) para o sábado 19,
Então nada muda, nenhuma chamada é feita e aparece "A consulta de Márcia Conceição não foi remarcada para sáb, 19 dez, 08:30. Dra. Ana Exemplo já tem uma consulta das 08:30 às 09:00 neste dia. Escolha outro horário." com "Revisar".
E "Revisar" abre o modal com `2026-12-19` e 08:30, a mensagem de conflito abaixo de "Horário" e o foco nele.
E quando arrasto o José Antônio (`prof-2`, 09:00) para o sábado 19, ele é remarcado (outro profissional não conflita).

**CA-271. Horário fora da lista da clínica (D-63, D-24)**
Dado a sexta 18 selecionada e uma consulta de teste vinda da API na sexta às 16:15 (30 min, `prof-2`, Aguardando confirmação),
Quando arrasto a Lia Exemplo para o sábado 19,
Então nada muda e aparece "A consulta de Lia Exemplo não foi remarcada para sáb, 19 dez, 16:15. Horário fora do atendimento da clínica." com "Revisar".
E "Revisar" abre o modal com `2026-12-19`, "Horário" sem escolha e a mensagem abaixo de "Horário", com o foco nele.

### Falha e recusa da API

**CA-272. Falha ao salvar (D-61, D-60 item 4)**
Dado a sexta 18 selecionada e a API falhando,
Quando arrasto a Paula Reis para o sábado 19,
Então ela sai da sexta na hora e, com a resposta, volta para a sexta às 15:00 com "Aguardando confirmação" (a sexta volta a "1 consulta" e o sábado a "Nenhuma") e aparece, com `role="alert"`, "Não foi possível remarcar. A consulta voltou para sex, 18 dez, 15:00." com o botão "Revisar".
E o foco continua no ⋯ do Rui Teixeira, onde a D-19 o deixou (D-27, item 7).
E "Revisar" abre o modal com `2026-12-19` e 15:00, sem erro, com o foco em "Salvar nova data". Salvar de novo segue o CA-257.

**CA-273. Recusa da API com campo (D-61, D-60 item 5)**
Dado a sexta 18 selecionada e uma API montada à mão que recusa a remarcação da Paula Reis com conflito no campo Horário (uma consulta que a semana em cache não tem),
Quando arrasto a Paula Reis para o sábado 19,
Então ela muda de lugar, volta para a sexta às 15:00 e aparece, com `role="alert"`, "A consulta de Paula Reis não foi remarcada. Revise a data e o horário." com "Revisar".
E "Revisar" abre o modal com `2026-12-19` e 15:00, a mensagem da API abaixo de "Horário" e o foco nele.

### Durante o arraste

**CA-274. Fantasma, linha de origem e alvos (D-65)**
Dado a sexta 18 selecionada,
Quando começo a arrastar a Paula Reis e ainda não soltei,
Então um fantasma com "15:00 · Paula Reis" segue o ponteiro, a linha da Paula Reis continua no lugar, com contorno tracejado e o texto com o contraste de sempre, e o cursor é `grabbing`.
E segunda 14 a quinta 17 e o domingo 20 mostram "Indisponível"; o sábado 19 não mostra; a sexta (origem) não ganha texto.
E quando o ponteiro está sobre o sábado, ele mostra "Soltar aqui" e borda de destaque; quando está sobre o domingo, o domingo continua com "Indisponível" e o cursor é `not-allowed`.
E no CA-270, durante o arraste da Márcia Conceição, o sábado mostra "Indisponível".
E os nomes acessíveis dos dias da faixa não mudam durante o arraste ("Indisponível" e "Soltar aqui" ficam fora da leitura).
E ao soltar ou cancelar, o fantasma, os textos e o contorno somem.

**CA-275. Atalhos, menu e recarga durante o arraste (D-64)**
Dado a Paula Reis sendo arrastada,
Quando aperto →, ←, T, / ou ?,
Então nada acontece (a semana, a URL, o foco e a ajuda ficam iguais) e o arraste continua; soltar no sábado ainda remarca.
E dado o menu ⋯ do Rui Teixeira aberto,
Quando começo a arrastar a Paula Reis,
Então o menu fecha (D-21, item 5) e o arraste segue.
E se a linha arrastada some da lista durante o arraste (por exemplo, a semana foi buscada de novo sem ela), o arraste é cancelado sem mensagem e soltar não faz nada.

### Acessibilidade

**CA-276. Nada novo para teclado e leitor de tela (D-66)**
Dado a sexta 18 selecionada,
Quando leio a árvore de acessibilidade e ando com Tab,
Então as linhas da lista não ganham papel, `tabindex`, `aria-roledescription` nem texto novo, a ordem do Tab é a mesma de antes desta história e não existe região viva nova.
E o "Remarcar" do menu ⋯ continua fazendo o mesmo que o arraste, sem arrastar (CA-122 e seguintes, CA-257 a CA-260).
E começar a arrastar, passar sobre os dias e cancelar não mudam nenhuma região viva; só o resultado é anunciado, pelo aviso de sucesso (`role="status"`) ou pelo alerta (`role="alert"`) de sempre.

### Regra do alvo

**CA-277. Estado de cada dia (D-63, D-65, unidade)**
Dado a Paula Reis, `agora` e as consultas da semana de `2026-12-14`,
Quando calculo o estado dos 7 dias para o arraste,
Então a sexta 18 é origem, o sábado 19 é válido, e segunda 14 a quinta 17 e o domingo 20 são inválidos com os motivos de `validateReschedule` (passado e domingo).
E com uma consulta de `prof-1` no sábado 19 às 15:00, o sábado é inválido com o motivo de conflito; com essa consulta cancelada ou de `prof-2`, é válido.
E com `TZ=UTC` e `TZ=Asia/Tokyo` o resultado é o mesmo.

### Navegador

**CA-278. Mouse (D-64, D-67, Playwright, 1280 px)**
Dado a agenda na sexta 18,
Quando arrasto com o mouse a Paula Reis para o sábado 19 (`mouse.down`, `mouse.move` em vários passos, `mouse.up`),
Então acontece o CA-261 e, depois da resposta, ao clicar no sábado ela aparece às 15:00.
E arrastar e apertar Esc antes de soltar não muda nada (CA-263).
E nenhum texto da página fica selecionado depois do arraste.
E o axe não encontra violações sérias nem críticas durante o arraste nem depois.

**CA-279. Toque (D-64, D-67, Playwright, 375 px com `hasTouch`)**
Dado a agenda na sexta 18 a 375 px,
Quando toco na linha da Paula Reis, seguro parado 400 ms, deslizo o dedo até o sábado 19 e solto,
Então acontece o CA-261.
E deslizar o dedo na vertical sobre a lista sem segurar rola a página e não arrasta nada.
E deslizar na horizontal sobre a faixa continua rolando a faixa.
E segurar 400 ms e soltar sem mover não muda nada, não seleciona texto e não abre o menu de contexto do sistema.
E durante o arraste a página não rola na horizontal (o fantasma não alarga a página) e, depois de soltar, a página não pula para o ⋯ que recebeu o foco.

**CA-280. Rolagem automática (D-64, Playwright, 375×560 px com `hasTouch`)**
Dado a quarta 16 selecionada e a página rolada até a faixa sair da vista,
Quando arrasto a Márcia Conceição e levo o dedo para perto da borda de cima da janela,
Então a página rola para cima até a faixa aparecer, e para de rolar quando o dedo sai da borda.
E quando seguro perto da borda direita da faixa, ela rola na horizontal até o sábado 19 aparecer, e soltar nele remarca a Márcia Conceição para o sábado às 08:30.
E ao soltar ou cancelar, nenhuma rolagem continua.

### Revisão

**CA-281. README (revisão)**
Dado o README depois desta história,
Quando o leio,
Então o "Checklist do enunciado" cita `desafios/agenda-dragndrop.md` e tem a linha "Drag n drop, se possível com um calendário" apontando para o código e os testes desta história.
E existe uma seção curta "Arrastar e soltar" dizendo: arrastar é um atalho de Remarcar (D-61), solta só nos dias da faixa da semana, mesmo horário (D-63), como começa no mouse e no toque e como cancelar (D-64), que o "Remarcar" do menu é a alternativa sem arrastar (WCAG 2.5.7, D-66) e que não há biblioteca (D-67).
E a tabela de decisões traz as D-61 a D-67.

## Critérios das histórias anteriores que mudam

- Nenhum é substituído. Os CA-257 a CA-260 (remarcar otimista) continuam valendo e são o mesmo caminho que o soltar usa.
- CA-226 e os testes que contam Tabs (`e2e/teclado.spec.ts`): não mudam, porque o arraste não cria parada de Tab (CA-276).
- Os critérios de celular (CA-146 a CA-150, CA-224, CA-254) continuam valendo: a linha não ganha alça nem controle novo (D-64, item 1).

## Pendências

- As decisões **D-61 a D-67 foram aprovadas em 2026-12-23**. Dependem delas: CA-261, CA-262, CA-265, CA-272 e CA-273 (D-61); CA-263 (D-62); CA-261, CA-266 a CA-271 e CA-277 (D-63); CA-263, CA-264, CA-275 e CA-278 a CA-280 (D-64); CA-274 e CA-277 (D-65); CA-261 e CA-276 (D-66); CA-278 e CA-279 (D-67).
- Interpretação do enunciado (D-62, item 1): o "calendário" é a faixa dos 7 dias da semana. A grade do mês não recebe soltar porque, na visão do mês, não existe consulta para pegar. Se a avaliação esperar soltar na grade do mês, isso pede uma lista do dia ao lado da grade, que é mais tela e mais escopo.
- Soltar em outra semana fica fora (D-62, item 3). É o caso de remarcar mais comum (a sugestão é a semana seguinte, D-09), mas segurar sobre ‹ › para trocar de semana no meio do arraste traz temporizador, busca da semana nova durante o arraste e conflito com a D-37. O menu ⋯ resolve.
- Arrastar não tem pista visível além do cursor no desktop (D-65, item 6). No toque, quem não sabe do segurar não descobre o gesto; o README explica, e o menu ⋯ continua sendo o caminho principal.
