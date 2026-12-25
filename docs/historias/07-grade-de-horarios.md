# História 07. Grade de horários na semana, com arrastar para dia e horário

- **Data:** 2026-12-25
- **Origem:** issue #118, pedida pela dona do projeto como extra. Leva o "drag n drop, se possível com um calendário" do enunciado (`desafios/agenda-dragndrop.md`) até o horário: na história 06 a consulta muda de dia e mantém a hora; aqui ela muda de dia e de hora num gesto só.
- **Prioridade:** extra, depois de tudo o que já está entregue (histórias 01 a 06). Não pode quebrar nenhum critério delas. O menu ⋯ continua sendo o centro do desafio: a grade usa o mesmo menu, as mesmas regras e o mesmo caminho de remarcar. Se algo desta história atrasar ou mexer no menu da lista, sai de escopo.
- **Decisões usadas:** D-01, D-02, D-04, D-05, D-07, D-08, D-11 a D-16, D-19, D-21, D-23 a D-27, D-30, D-37, D-38, D-40, D-41, D-47, D-49, D-53, D-56, D-57, D-60 a D-67, e as novas **D-68 a D-78 (pendentes de aval)**.
- **Spec visual:** a escrever pelo designer em `docs/design/` (nome do arquivo a cargo dele), a partir das D-69, D-70, D-72, D-75 e D-76, só com tokens que já existem.

## História

**Como** recepcionista da clínica, no balcão com mouse ou no corredor com o celular,
**quero** ver a semana como uma grade de horários e arrastar uma consulta direto para o dia e o horário novos,
**para** enxergar os horários livres e ocupados de todos os profissionais de uma vez e remarcar com um gesto, enquanto falo com o paciente ao telefone, sem abrir o modal.

## O que muda e o que não muda

- Muda: o cabeçalho ganha a visão "Horários" entre "Semana" e "Mês" (D-68). No desktop, a grade troca a faixa de dias e a lista do dia por 7 colunas com linhas de 30 em 30 minutos (D-69), com um bloco por consulta (D-70, D-71, D-72). O bloco inteiro abre o menu ⋯ e pode ser arrastado para qualquer dia e horário da semana, com encaixe de 30 minutos (D-73 a D-75). No celular, um dia por vez, escolhido pela faixa de dias (D-76).
- Não muda: soltar é remarcar pelo caminho da D-60 e da D-61 (mesmo `validateReschedule`, mesma mudança na hora, mesmo "Salvando…", mesma volta atrás com alerta e "Revisar", mesmo aviso de sucesso). O menu, as ações, a tabela da D-07, os modais, as visões da semana e do mês, o arraste para a faixa (história 06) e os atalhos continuam como estão. Nenhum método novo na `AgendaApi`, e a API fake não muda.

## Fora do escopo

- Almoço e expediente por profissional na grade e na marcação de indisponível (D-77). Ficam para a história que liga o front ao backend.
- Soltar em outra semana, inclusive segurar sobre ‹ › durante o arraste (D-74, item 2). Para outra semana, a recepção usa "Remarcar" no menu ⋯.
- Mudar a duração puxando a borda do bloco.
- Criar consulta clicando ou arrastando num horário vazio. "Nova consulta" continua sendo o caminho (D-73, item 6).
- Colunas por profissional dentro do dia, escala de 15 minutos, zoom e horário escolhido pela recepção para a faixa de horas.
- Navegação por setas entre blocos e arraste pelo teclado (D-73, item 3; D-78; o "Remarcar" do menu é o caminho sem arraste, D-66).
- Arrastar para outro dia no celular (D-76, item 3).
- A etiqueta "horário passou" da lista nos blocos.
- Biblioteca de arrastar e soltar e a API HTML5 de drag and drop (D-67).

## Nomes no código

- URL: `AgendaParams.view` ganha o valor da grade (nome a cargo do planejamento), lido e gravado como `visao=horarios` (D-68).
- Layout: uma função pura em `lib/` que devolve, para as consultas de um dia e a faixa de horas, o topo, a altura, a trilha e o número de trilhas de cada bloco (D-70, D-71); outra que devolve a faixa de horas da semana (D-72). Nomes a cargo do planejamento.
- Alvo: funções puras ao lado de `dropTarget` e `dragDayStates` em `lib/drag-target.ts`, para a faixa sob o ponteiro (encaixe e ponto pego) e o estado de cada faixa durante o arraste, chamando `validateReschedule` com o horário da faixa (D-74, D-75).
- Gesto: o mesmo `useAppointmentDrag`, adaptado para a grade, em que o bloco é botão e alvo do gesto ao mesmo tempo (D-73, item 2).
- Remarcação: o mesmo `saveReschedule` em `AgendaScreen` e `applyAppointmentAction` em `hooks/useAppointmentAction.ts` (D-61).
- Textos: os da recusa, da falha e do sucesso já existem em `lib/action-feedback.ts`. Os novos (título do card, vazio da semana, anúncio da semana, nome do bloco, nome da coluna) ficam em `lib/agenda-view.ts`.

## Valores fixos usados nos critérios

- Os mesmos da história 06: `agora` = sexta `2026-12-18T14:00:00-03:00`, semana de `2026-12-14`, profissionais `prof-1` (Dra. Ana Exemplo) e `prof-2` (Dr. Bruno Fictício), e as consultas de referência:

| Dia        | Início | Duração | Paciente         | Profissional | Status                 |
| ---------- | ------ | ------- | ---------------- | ------------ | ---------------------- |
| qua 16 dez | 08:30  | 30 min  | Márcia Conceição | prof-1       | Confirmada             |
| qua 16 dez | 09:00  | 30 min  | José Antônio     | prof-2       | Aguardando confirmação |
| qua 16 dez | 10:00  | 30 min  | Marcos Lima      | prof-1       | Cancelada              |
| qua 16 dez | 11:00  | 30 min  | Ana Júlia Souza  | prof-2       | Realizada              |
| qua 16 dez | 14:00  | 60 min  | João Marcelo     | prof-1       | Não compareceu         |
| sex 18 dez | 15:00  | 30 min  | Paula Reis       | prof-1       | Aguardando confirmação |
| sex 18 dez | 16:00  | 30 min  | Rui Teixeira     | prof-2       | Cancelada              |

- Com esses dados, na semana de `2026-12-14`: a quarta mostra "4 consultas", a sexta "1 consulta" e os outros dias "Nenhuma" (D-13). Nenhum dia da semana é feriado. Na semana de `2026-12-21` não há consultas, e a sexta 25 é feriado (Natal).
- "Consulta de teste" é uma consulta a mais, só no critério que a cita, com os pacientes fictícios Lia Exemplo e Caio Exemplo.
- "A grade" = a URL `semana=2026-12-14&dia=2026-12-18&visao=horarios`, a 1280 px, salvo quando o critério diz outra coisa.
- "Faixa {dia} {hora}" = a faixa de 30 minutos que começa em {hora} na coluna de {dia}.
- "Arrasto X para {dia} {hora}" = com o mouse, aperto o botão principal no meio da primeira meia hora do bloco de X, movo mais de 5 px, levo o ponteiro até o meio da faixa {dia} {hora} e solto. Com esse ponto pego, o topo do bloco cai exatamente em {hora} (D-74, item 3).
- "A API segurando a resposta" = latência controlada pelo teste. "API falhando" = `failureRate: 1`. A API fake usa `latencyMs: 0` e `failureRate: 0`, salvo quando o critério diz outra coisa.
- Testes de integração (Testing Library) simulam o ponteiro com `pointerdown`, `pointermove` e `pointerup` (com `pointerId`, `pointerType`, `clientX` e `clientY`) e fixam a posição das colunas e das faixas, porque o jsdom não calcula layout (o jeito de fixar fica com o planejamento). O relógio da tela é falso.
- Os CA-336, CA-337 e CA-341 rodam no navegador (Playwright). O CA-344 é teste de unidade. O CA-343 é conferido na revisão. Os outros rodam com Testing Library na largura de desktop.

## Critérios de aceite

### Visão e URL

**CA-300. Controle com três visões (D-68)**
Dado a tela carregada na visão da semana,
Quando ando com Tab pelo cabeçalho,
Então os focos seguem nesta ordem: "Semana", "Horários", "Mês", "Semana anterior", "Hoje", "Próxima semana", "Atalhos de teclado", "Nova consulta".
E os três botões ficam no grupo "Visão da agenda", têm texto visível igual ao nome acessível, e só "Semana" tem `aria-pressed="true"`.

**CA-301. Trocar para Horários e voltar (D-68)**
Dado a semana de `2026-12-14` com a sexta selecionada, profissional `prof-1`, status "Aguardando confirmação" e busca "paula",
Quando clico em "Horários" (e, em outros testes, aperto Enter ou Espaço com o foco nele),
Então a URL é `semana=2026-12-14&dia=2026-12-18&visao=horarios&prof=prof-1&status=awaiting_confirmation&q=paula`, "Horários" tem `aria-pressed="true"`, o foco continua em "Horários", não existe o grupo "Dias da semana" nem o card "Consultas · sex, 18 dez", e existe o card "Horários · 14 dez – 20 dez".
E os filtros "Profissional", "Status" e "Buscar paciente" aparecem com os mesmos valores.
E quando clico em "Semana", volto à URL de antes, com a sexta selecionada e os mesmos filtros, e Voltar do navegador leva de novo à grade.
E clicar em "Horários" com a grade na tela não muda nada nem cria entrada no histórico.

**CA-302. Recarregar, link direto e valor inválido (D-68)**
Dado a URL da grade,
Quando recarrego a página,
Então vejo a mesma grade.
E quando abro `?visao=horarios`, vejo a grade da semana de `2026-12-14` e a URL passa a ser `semana=2026-12-14&dia=2026-12-18&visao=horarios`, sem entrada nova no histórico.
E quando abro `?visao=Horarios` (e, em outros testes, `visao=horários` e `visao=abc`), vejo a visão da semana e a URL fica sem `visao`, substituindo a entrada atual.

**CA-303. Navegar de semana na grade (D-68, D-37)**
Dado a grade,
Quando clico em "Próxima semana" (e, em outro teste, aperto →),
Então vejo a grade "Horários · 21 dez – 27 dez", a URL é `semana=2026-12-21&dia=2026-12-21&visao=horarios` e a troca criou uma entrada no histórico.
E quando aperto T, volto para a grade da semana de `2026-12-14` com `dia=2026-12-18`.
E com `?falhas=1`, as trocas mantêm `falhas=1` (D-29).
E quando aperto ?, a ajuda mostra ← "Semana anterior" e → "Próxima semana" (CA-192).

**CA-304. Grade, mês e "Ver consulta" (D-68, D-49)**
Dado a grade,
Quando clico em "Mês",
Então a URL é `semana=2026-12-14&dia=2026-12-18&visao=mes`.
E quando clico em "Horários", volto à grade da semana de `2026-12-14`.
E quando, na visão do mês, abro a quarta 16, vou para a visão da semana (`semana=2026-12-14&dia=2026-12-16`, sem `visao`), como no CA-232.
E dado a grade da semana de `2026-12-21`, quando crio uma consulta para Lia Exemplo em `2026-12-19` às 16:30 com `prof-2` e uso "Ver consulta" no aviso, a URL é `semana=2026-12-14&dia=2026-12-19&visao=horarios` e o foco vai para o bloco "16:30 · Lia Exemplo".

### A grade

**CA-305. Colunas, linhas e topo das colunas (D-69)**
Dado a grade,
Quando leio o card,
Então há 7 colunas, de segunda 14 a domingo 20, com os topos "Seg 14" a "Dom 20".
E a quarta mostra "4 consultas", a sexta "1 consulta" e "HOJE", e os outros dias "Nenhuma".
E a coluna de horas mostra 20 rótulos, de "08:00" a "17:30", de 30 em 30 minutos, e todas as faixas têm a mesma altura.
E quando escolho o status "Confirmadas", os números do topo não mudam.

**CA-306. Domingo e feriado (D-69, D-12)**
Dado a grade,
Quando olho o domingo 20,
Então a coluna inteira tem o fundo de dia fechado e o topo mostra "Sem atendimento".
E dado a grade da semana de `2026-12-21`,
Então a sexta 25 tem o fundo de dia fechado e o topo mostra "Natal", e o domingo 27 mostra "Sem atendimento".
E dado uma consulta de teste vinda da API no domingo 20 às 10:00 (30 min, `prof-2`, Confirmada, Lia Exemplo), o bloco dela aparece na coluna do domingo, às 10:00.

**CA-307. Linha de "agora" (D-69)**
Dado a grade, com `agora` = sexta 14:00,
Quando olho a sexta 18,
Então há uma linha de "agora" só na coluna da sexta, no topo da faixa de 14:00, e ela é `aria-hidden`.
E quando avanço o relógio falso para 14:15, a linha passa para o meio da faixa de 14:00.
E na grade da semana de `2026-12-21` não há linha de "agora".
E com `agora` = sexta 07:30 ou sexta 18:00, não há linha de "agora" na grade da semana de `2026-12-14`.

**CA-308. Bloco: posição, altura e texto (D-70)**
Dado a grade,
Quando olho os blocos,
Então o bloco da Paula Reis começa no topo da faixa sex 18 15:00, tem a altura de uma faixa e mostra "15:00 · Paula Reis" e, na linha de baixo, "Aguardando · Dra. Ana Exemplo".
E o bloco do João Marcelo começa no topo da faixa qua 16 14:00, tem a altura de duas faixas e mostra "14:00 · João Marcelo" e "Não compareceu · Dra. Ana Exemplo".
E o bloco do Marcos Lima mostra "10:00 · Marcos Lima" e "Cancelada · Dra. Ana Exemplo", com o texto riscado.
E cada bloco tem a cor do status dele e o ⋯ no canto, `aria-hidden`.

**CA-309. Duração que não é múltiplo de 30 e início fora do passo (D-70)**
Dado a grade com três consultas de teste no sábado 19: Lia Exemplo às 09:00 com 45 min (`prof-2`, Aguardando confirmação), Caio Exemplo às 11:00 com 15 min (`prof-1`, Confirmada) e Lia Exemplo às 08:15 com 30 min (`prof-2`, Aguardando confirmação),
Quando olho a coluna do sábado,
Então o bloco das 09:00 tem a altura de uma faixa e meia, termina na metade da faixa de 09:30 e mostra "09:00 · Lia Exemplo" e "Aguardando · Dr. Bruno Fictício".
E o bloco das 11:00 tem a altura de meia faixa e mostra só "11:00 · Caio Exemplo".
E o bloco das 08:15 começa no meio da faixa de 08:00, termina no meio da faixa de 08:30 e mostra "08:15 · Lia Exemplo".

**CA-310. Nome acessível do bloco (D-70)**
Dado a grade,
Quando leio a árvore de acessibilidade,
Então o bloco da Paula Reis é um botão com `aria-haspopup="menu"` e nome "15:00 · Paula Reis, Aguardando confirmação, Dra. Ana Exemplo, sexta, 18 de dezembro, das 15:00 às 15:30".
E o do João Marcelo se chama "14:00 · João Marcelo, Não compareceu, Dra. Ana Exemplo, quarta, 16 de dezembro, das 14:00 às 15:00".
E com o processo em `TZ=UTC` e `TZ=Asia/Tokyo`, os nomes e as posições são os mesmos.
E uma consulta com `start` inválido (D-11) não aparece na grade.

**CA-311. Dois blocos no mesmo horário (D-71)**
Dado a grade com uma consulta de teste na quarta 16 às 08:30 (30 min, `prof-2`, Aguardando confirmação, Lia Exemplo),
Quando olho a quarta,
Então os blocos da Lia Exemplo e da Márcia Conceição ficam lado a lado, cada um com metade da largura da coluna, a Lia Exemplo à esquerda (D-15: mesmo início, "Lia" antes de "Márcia").
E o bloco do José Antônio (09:00) tem a largura toda, porque só encosta no fim da Márcia Conceição.
E dado, em outro teste, uma consulta de teste na sexta 18 às 16:00 (30 min, `prof-1`, Aguardando confirmação, Lia Exemplo), os blocos da Lia Exemplo e do Rui Teixeira (Cancelada) ficam lado a lado, com a Lia Exemplo à esquerda.
E quando escolho o status "Aguardando confirmação", o Rui Teixeira some e a Lia Exemplo passa a ter a largura toda.

**CA-312. Sobreposição em cadeia e filtro (D-71)**
Dado a grade com duas consultas de teste na quarta 16: Lia Exemplo às 14:30 com 60 min (`prof-2`, Confirmada) e Caio Exemplo às 15:00 com 30 min (`prof-1`, Confirmada),
Quando olho a quarta,
Então João Marcelo (14:00 a 15:00), Lia Exemplo (14:30 a 15:30) e Caio Exemplo (15:00 a 15:30) formam um grupo com duas trilhas: João Marcelo e Caio Exemplo na trilha da esquerda, Lia Exemplo na da direita, os três com metade da largura.
E quando escolho o profissional `prof-1`, a Lia Exemplo some e João Marcelo e Caio Exemplo ficam com a largura toda, um embaixo do outro.

**CA-313. Consulta fora das 08:00 às 18:00 (D-72)**
Dado a grade com duas consultas de teste vindas da API: na quinta 17 às 07:15 (30 min, `prof-2`, Realizada, Lia Exemplo) e no sábado 19 às 17:45 (30 min, `prof-2`, Aguardando confirmação, Caio Exemplo),
Quando olho a grade,
Então a coluna de horas vai de "07:00" a "18:00" (23 faixas); as faixas de 07:00, 07:30 e 18:00 aparecem listradas em todas as colunas.
E o bloco da Lia Exemplo começa no meio da faixa de 07:00, e o do Caio Exemplo começa no meio da faixa de 17:30 e termina no meio da de 18:00.
E quando escolho o profissional `prof-1`, os dois blocos somem e a coluna de horas continua de "07:00" a "18:00".
E quando arrasto a Paula Reis para sáb 07:30 (e, em outro teste, para sáb 18:00), nada muda, nenhuma chamada é feita e aparece "A consulta de Paula Reis não foi remarcada para sáb, 19 dez, 07:30. Horário fora do atendimento da clínica." com "Revisar".
E na grade da semana de `2026-12-21` a coluna de horas volta a ir de "08:00" a "17:30".

**CA-314. Filtros valem na grade (D-69)**
Dado a grade,
Quando escolho o profissional `prof-1`,
Então só aparecem os blocos da Márcia Conceição, do Marcos Lima, do João Marcelo e da Paula Reis.
E quando, em outro teste, escolho o status "Confirmadas", só aparece o da Márcia Conceição.
E quando, em outro teste, busco "jo", aparecem só os do José Antônio e do João Marcelo, na quarta.
E dado a URL da grade com `dia=2026-12-16`, quando busco "paula", o bloco da Paula Reis aparece na sexta (a busca vale para a semana inteira).
E em todos esses casos, os números do topo das colunas continuam "4 consultas" na quarta e "1 consulta" na sexta, salvo com `prof-1`, em que a quarta mostra "2 consultas" (Marcos Lima está cancelado) e a sexta "1 consulta" (D-13).

**CA-315. Semana sem blocos (D-69)**
Dado a grade,
Quando busco "zz",
Então a grade continua desenhada, sem blocos, e acima dela aparece "Nenhuma consulta para “zz” nesta semana." com o botão "Limpar filtros", que limpa a busca e traz os 7 blocos de volta.
E quando, em outro teste, escolho o status "Não compareceu" com o profissional `prof-2`, aparece "Nenhuma consulta com esses filtros nesta semana." com "Limpar filtros".
E na grade da semana de `2026-12-21`, sem filtros, aparece "Nenhuma consulta nesta semana." sem botão.

**CA-316. Carregando e erro (D-69, D-56)**
Dado a API segurando a resposta da semana,
Quando abro a grade,
Então ela aparece sem blocos, com `aria-busy="true"` e "…" no número de cada coluna.
E dado a API falhando ao buscar a semana,
Quando abro a grade,
Então aparece, acima da grade, o bloco "Não foi possível carregar a agenda" com "Tentar de novo", e os números das colunas mostram "—".
E quando a API volta e clico em "Tentar de novo", os blocos aparecem e o foco vai para o título "Horários · 14 dez – 20 dez".

### Bloco e menu

**CA-317. O bloco abre o menu ⋯ (D-73, D-21)**
Dado a grade,
Quando clico no bloco da Paula Reis (e, em outros testes, aperto Enter, Espaço ou seta para baixo com o foco nele),
Então abre o mesmo menu da lista, com Confirmar, Remarcar e Cancelar habilitadas e Realizada e Não compareceu desabilitadas (D-07, linha 1), e o foco no primeiro item habilitado.
E com seta para cima, o foco vai para o último item habilitado.
E Esc fecha o menu e devolve o foco ao bloco.
E o bloco do Marcos Lima abre o menu com as 5 ações desabilitadas e os motivos escritos (D-07, linha 9; D-21, item 2).

**CA-318. Ordem do Tab (D-73)**
Dado a grade sem aviso na tela,
Quando ando com Tab a partir do último controle dos filtros,
Então os focos seguem nesta ordem: Márcia Conceição, José Antônio, Marcos Lima, Ana Júlia Souza, João Marcelo (quarta) e Paula Reis, Rui Teixeira (sexta), e o Tab seguinte sai da grade.
E com o foco num bloco, → troca de semana (o menu está fechado, D-38) e o foco vai para o título "Horários · 21 dez – 27 dez" (D-40, item 1).
E cada bloco tem o anel de foco visível.

**CA-319. Ação pelo menu e foco (D-73, D-19, D-27)**
Dado a grade,
Quando confirmo a Paula Reis pelo menu,
Então o bloco continua no lugar, mostra "Confirmada · Dra. Ana Exemplo" na hora e "Salvando…" até a resposta, e o foco volta para o bloco da Paula Reis.
E dado, em outro teste, o status "Aguardando confirmação" (blocos do José Antônio e da Paula Reis),
Quando confirmo a Paula Reis,
Então o bloco dela some na hora e o foco vai para o bloco do José Antônio (o anterior, porque ela era a última).
E quando, em outro teste, marco "Não compareceu" no José Antônio com o mesmo filtro, o bloco dele some e o foco vai para o bloco da Paula Reis (o seguinte).

**CA-320. Bloco salvando (D-73, D-27)**
Dado a grade e a API segurando a resposta,
Quando confirmo a Paula Reis,
Então o bloco dela tem `aria-disabled="true"`, continua focável, e clicar nele, apertar Enter nele ou tentar arrastá-lo não abre o menu, não mostra prévia e não faz nenhuma chamada nova.
E o nome acessível dele termina em ", salvando".

**CA-321. Remarcar pelo modal, na grade (D-73, D-60)**
Dado a grade e a API segurando a resposta,
Quando remarco a Paula Reis pelo menu para `2026-12-19` às 10:00,
Então o modal fecha, o bloco dela sai da sexta e aparece na hora no sábado, no topo da faixa de 10:00, com "Salvando…"; a sexta passa a "Nenhuma" e o sábado a "1 consulta"; o foco vai para o bloco dela.
E quando a resposta chega, aparece "Consulta de Paula Reis remarcada para sáb, 19 dez, 10:00." e o bloco mostra "Aguardando · Dra. Ana Exemplo".
E quando, em outro teste, remarco a Paula Reis para `2026-12-22` às 11:00, o bloco sai da grade e o foco vai para o bloco do Rui Teixeira.

### Arrastar

**CA-322. Arrastar para outro dia e horário (D-74, D-61)**
Dado a grade e a API segurando a resposta,
Quando arrasto a Paula Reis para sáb 10:00,
Então o bloco dela sai da sexta e aparece no sábado, no topo da faixa de 10:00, com "Salvando…"; a sexta passa de "1 consulta" para "Nenhuma" e o sábado de "Nenhuma" para "1 consulta"; a URL não muda; o foco vai para o bloco dela sem rolar a página; e a API recebeu uma única chamada `reschedule` com início `2026-12-19T10:00:00-03:00`, sem aviso de sucesso ainda.
E quando a resposta chega, aparece "Consulta de Paula Reis remarcada para sáb, 19 dez, 10:00." na região `role="status"`, e o bloco mostra "Aguardando · Dra. Ana Exemplo" (D-02).
E com o processo em `TZ=UTC` e `TZ=Asia/Tokyo`, o início enviado e o aviso são os mesmos.

**CA-323. Mesmo dia, outro horário (D-74, item 7)**
Dado a grade,
Quando arrasto a Paula Reis para sex 16:30,
Então o bloco dela vai na hora para o topo da faixa de 16:30 da sexta, com "Salvando…", a sexta continua com "1 consulta", e a API recebe início `2026-12-18T16:30:00-03:00`.
E quando, em outro teste, arrasto a Paula Reis para sex 16:00, ela é remarcada (o Rui Teixeira está cancelado e não conflita, D-26) e os dois blocos ficam lado a lado, com a Paula Reis à esquerda (D-71).

**CA-324. Encaixe de 30 minutos e ponto pego (D-74, item 3)**
Dado a grade,
Quando aperto o bloco do João Marcelo no meio da segunda meia hora dele (45 minutos abaixo do topo), levo o ponteiro até o meio da faixa sáb 11:00 e solto,
Então a API recebe início `2026-12-19T10:30:00-03:00` (o topo caiu em 10:30) e o aviso é "Consulta de João Marcelo remarcada para sáb, 19 dez, 10:30.".
E com a Paula Reis pega 15 minutos abaixo do topo e o ponteiro solto no sábado na altura de 10:24, de 10:30 e de 10:31 (cada um em outro teste), o início é 10:00, 10:30 e 10:30.
E com o João Marcelo pego 45 minutos abaixo do topo e o ponteiro solto no sábado na altura de 08:10, o início é 08:00 (o topo ficaria acima da primeira faixa).

**CA-325. Origem, fora da grade e Esc não fazem nada (D-74, D-64)**
Dado a grade,
Quando arrasto a Paula Reis e (a) solto com o topo de novo em sex 15:00, (b) solto sobre o topo da coluna do sábado, (c) solto sobre a coluna de horas, (d) solto sobre os filtros, (e) seguro 2 segundos sobre "Próxima semana" e solto ali, ou (f) aperto Esc com o botão ainda apertado e depois solto em sáb 10:00,
Então nada muda: a Paula Reis continua na sexta às 15:00, os números das colunas são os mesmos, a semana e a URL não mudam, nenhuma chamada é feita, nenhum aviso nem alerta aparece, o menu não abre e o foco fica onde estava.
E a prévia e as marcas de indisponível somem na hora em que solto ou aperto Esc.

**CA-326. Recusa: horário que já passou (D-74, D-63, D-04)**
Dado a grade,
Quando arrasto a Paula Reis para sex 13:30 (e, em outro teste, para sex 14:00, que começa exatamente agora),
Então a Paula Reis continua na sexta às 15:00, sem piscar, nenhuma chamada é feita e aparece, com `role="alert"`, "A consulta de Paula Reis não foi remarcada para sex, 18 dez, 13:30. Escolha uma data e um horário no futuro." (no outro teste, com 14:00 no lugar de 13:30), com o botão "Revisar" (nome "Revisar remarcação de Paula Reis") fora da região `role="alert"`.
E o foco não se move.
E "Revisar" abre o modal com "Nova data" `2026-12-18`, "Horário" 13:30, a mensagem abaixo de "Horário" e o foco nele.
E quando, em outro teste, arrasto a Paula Reis para qui 10:00, o alerta diz "qui, 17 dez, 10:00" e o "Revisar" abre com a mensagem abaixo de "Nova data".

**CA-327. Recusa: domingo e feriado (D-74, D-25)**
Dado a grade,
Quando arrasto a Paula Reis para dom 10:00,
Então nada muda e aparece "A consulta de Paula Reis não foi remarcada para dom, 20 dez, 10:00. A clínica não atende aos domingos. Escolha outro dia." com "Revisar".
E dado a grade da semana de `2026-12-21` com uma consulta de teste na quarta 23 às 10:00 (30 min, `prof-2`, Aguardando confirmação, Lia Exemplo),
Quando arrasto a Lia Exemplo para sex 09:00,
Então aparece "A consulta de Lia Exemplo não foi remarcada para sex, 25 dez, 09:00. 25/12 é feriado (Natal). Escolha outro dia.".

**CA-328. Recusa: conflito com o mesmo profissional (D-74, D-26)**
Dado a grade com uma consulta de teste no sábado 19 às 10:00 (30 min, `prof-1`, Confirmada, Lia Exemplo),
Quando arrasto a Paula Reis (`prof-1`) para sáb 10:00,
Então nada muda, nenhuma chamada é feita e aparece "A consulta de Paula Reis não foi remarcada para sáb, 19 dez, 10:00. Dra. Ana Exemplo já tem uma consulta das 10:00 às 10:30 neste dia. Escolha outro horário." com "Revisar", que abre o modal com `2026-12-19`, 10:00 e a mensagem abaixo de "Horário".
E quando, em outros testes, arrasto a Paula Reis para sáb 09:30 ou sáb 10:30, ela é remarcada (só encosta).
E quando arrasto o João Marcelo (`prof-1`, 60 min) para sáb 09:30, aparece a recusa por conflito com "das 10:00 às 10:30"; para sáb 09:00, ele é remarcado.
E quando arrasto o José Antônio (`prof-2`) para sáb 10:00, ele é remarcado (outro profissional não conflita).

**CA-329. Recusa: horário fora da lista da duração (D-74, D-24)**
Dado a grade,
Quando arrasto o João Marcelo (60 min) para sáb 17:30,
Então nada muda e aparece "A consulta de João Marcelo não foi remarcada para sáb, 19 dez, 17:30. Horário fora do atendimento da clínica." com "Revisar".
E "Revisar" abre o modal com `2026-12-19`, "Horário" sem escolha (17:30 não está na lista de 60 minutos) e a mensagem abaixo de "Horário", com o foco nele.
E quando arrasto a Paula Reis (30 min) para sáb 17:30, ela é remarcada.

**CA-330. Falha e recusa da API (D-74, D-60)**
Dado a grade e a API falhando,
Quando arrasto a Paula Reis para sáb 10:00,
Então o bloco vai para o sábado na hora e, com a resposta, volta para sex 15:00 com "Aguardando confirmação" (a sexta volta a "1 consulta" e o sábado a "Nenhuma"), e aparece, com `role="alert"`, "Não foi possível remarcar. A consulta voltou para sex, 18 dez, 15:00." com "Revisar".
E o foco continua no bloco da Paula Reis.
E "Revisar" abre o modal com `2026-12-19` e 10:00, sem erro, com o foco em "Salvar nova data".
E dado, em outro teste, uma API montada à mão que recusa a remarcação com conflito no campo Horário, o bloco vai e volta e aparece "A consulta de Paula Reis não foi remarcada. Revise a data e o horário." com "Revisar", que abre o modal com a mensagem da API abaixo de "Horário".

**CA-331. Só arrasta quem pode ser remarcado (D-74, D-61, D-07)**
Dado a grade,
Quando passo o mouse sobre os blocos da quarta,
Então Márcia Conceição, José Antônio e João Marcelo mostram o cursor `grab`, e Marcos Lima (Cancelada) e Ana Júlia Souza (Realizada) mostram o cursor normal.
E quando aperto o bloco do Marcos Lima, movo até sáb 10:00 e solto ali, nenhuma prévia aparece, nada muda, o menu não abre e nenhuma chamada é feita; o mesmo para a Ana Júlia Souza.
E quando arrasto a Márcia Conceição (Confirmada, já passou) para sáb 08:30, ela é remarcada com "Aguardando confirmação" (D-02, D-06).

**CA-332. Consulta fora do passo (D-74, item 4)**
Dado a grade com uma consulta de teste no sábado 19 às 08:15 (30 min, `prof-2`, Aguardando confirmação, Lia Exemplo),
Quando aperto o bloco dela a 15 minutos do topo, levo o ponteiro até o meio da faixa sáb 09:00 e solto,
Então a API recebe início `2026-12-19T09:00:00-03:00` e o bloco passa a começar no topo da faixa de 09:00.

### Durante o arraste

**CA-333. Prévia, origem e indisponíveis (D-75)**
Dado a grade,
Quando começo a arrastar a Paula Reis e ainda não soltei,
Então o bloco dela continua em sex 15:00, com contorno tracejado e o texto com o contraste de sempre, e o cursor é `grabbing`.
E todas as faixas de segunda 14 a quinta 17, as faixas da sexta de 08:00 a 14:00 e todas as do domingo 20 estão listradas; as faixas da sexta de 14:30 a 17:30 (menos a de 15:00, que é a origem) e todas as do sábado 19 não estão.
E com o ponteiro sobre sáb 10:00, aparece no topo dessa faixa uma prévia com a altura de uma faixa, borda de destaque e o texto "10:00 · Paula Reis".
E com o ponteiro sobre dom 10:00, a prévia mostra "Indisponível" e o cursor é `not-allowed`.
E com o topo de volta em sex 15:00, ou com o ponteiro fora das colunas, não há prévia.
E os nomes acessíveis dos blocos e das colunas não mudam durante o arraste, e "Indisponível" e o texto da prévia são `aria-hidden`.
E ao soltar ou cancelar, a prévia, as listras e o contorno somem.

**CA-334. Indisponível por conflito e por duração (D-75)**
Dado a grade com uma consulta de teste no sábado 19 às 10:00 (30 min, `prof-1`, Confirmada, Lia Exemplo),
Quando começo a arrastar a Paula Reis,
Então, no sábado, só a faixa de 10:00 está listrada.
E quando começo a arrastar o João Marcelo (60 min), no sábado estão listradas as faixas de 09:30, 10:00 e 17:30.
E quando começo a arrastar o José Antônio (`prof-2`), nenhuma faixa do sábado está listrada.

**CA-335. Atalhos, menu e recarga durante o arraste (D-74, item 8; D-64)**
Dado a Paula Reis sendo arrastada,
Quando aperto →, ←, T, / ou ?,
Então nada acontece (a semana, a URL, o foco e a ajuda ficam iguais) e soltar em sáb 10:00 ainda remarca.
E dado o menu do Rui Teixeira aberto, quando começo a arrastar a Paula Reis, o menu fecha e o arraste segue.
E se o bloco arrastado some da grade durante o arraste (a semana foi buscada de novo sem ele), o arraste é cancelado sem mensagem e soltar não faz nada.

### Celular

**CA-336. Um dia por vez (D-76, D-68, Playwright, 320 e 375 px)**
Dado a grade nas larguras 320 e 375 px,
Quando meço a página,
Então ela não rola na horizontal; "Semana", "Horários" e "Mês" dividem a largura em partes iguais, com pelo menos 44 px de altura; a faixa de dias aparece com a sexta selecionada; abaixo dela há uma coluna só, "Horários · sex, 18 dez", com os blocos da Paula Reis e do Rui Teixeira e a linha de "agora".
E o bloco da Paula Reis tem pelo menos 44 px de altura.
E quando toco na quarta 16 da faixa, a URL passa a ter `dia=2026-12-16`, a coluna mostra os 5 blocos da quarta, a região viva diz "5 consultas em quarta, 16 de dezembro" e Voltar do navegador volta para a sexta.

**CA-337. Toque: arrastar muda o horário dentro do dia (D-76, D-73, Playwright, 375 px com `hasTouch`)**
Dado a grade a 375 px com a sexta selecionada,
Quando toco no bloco da Paula Reis, seguro parado 400 ms, deslizo o dedo para baixo até o topo do bloco ficar em 16:30 e solto,
Então a API recebe início `2026-12-18T16:30:00-03:00` e o bloco fica em 16:30 com "Salvando…".
E quando, em outro teste, depois de segurar, deslizo o dedo na horizontal e solto sobre a faixa de dias, nada muda e nenhuma chamada é feita.
E um toque curto no bloco abre o menu, com itens de pelo menos 44 px.
E deslizar o dedo na vertical sem segurar rola a página e não arrasta nada.
E perto da borda de baixo da janela, durante o arraste, a página rola para baixo e para quando o dedo sai da borda.

**CA-338. Busca e vazio no celular (D-76)**
Dado a grade a 375 px com a quarta selecionada,
Quando busco "paula",
Então a coluna da quarta fica sem blocos e acima dela aparece o vazio da lista do dia, "Nenhuma consulta para “paula”", com "Limpar filtros".
E quando toco na sexta 18 da faixa, o bloco da Paula Reis aparece.

### Acessibilidade

**CA-339. Estrutura da grade (D-78)**
Dado a grade,
Quando leio a árvore de acessibilidade,
Então não há `role="grid"`, e há 7 seções com títulos `h3` chamados, por exemplo, "Quarta, 16 de dezembro, 4 consultas", "Sexta, 18 de dezembro, 1 consulta, hoje" e "Domingo, 20 de dezembro, nenhuma consulta, sem atendimento".
E dentro da quarta há uma lista com 5 itens, cada um com um bloco, na ordem da D-15; segunda, terça, quinta, sábado e domingo não têm lista.
E os rótulos de hora, a linha de "agora" e as faixas não aparecem na árvore.
E as linhas da grade não ganham `aria-roledescription`, `aria-grabbed` nem dica escondida sobre arrastar, e começar a arrastar, passar sobre as faixas e cancelar não mudam nenhuma região viva (D-66).

**CA-340. Anúncios (D-78)**
Dado a visão da semana com a sexta selecionada,
Quando clico em "Horários",
Então a região `aria-live="polite"` diz "7 consultas na semana de 14 a 20 de dezembro" (as canceladas visíveis contam).
E quando escolho o profissional `prof-1`, ela diz "4 consultas na semana de 14 a 20 de dezembro".
E quando vou para a semana de `2026-12-21`, ela diz "Nenhuma consulta na semana de 21 a 27 de dezembro"; na de `2026-12-28`, "… na semana de 28 de dezembro a 3 de janeiro".
E com a busca "zz", ela diz "Nenhuma consulta para “zz” na semana de 14 a 20 de dezembro".
E nenhuma região viva nova é criada.

**CA-341. Mouse e axe (D-74, D-78, Playwright, 1280 px)**
Dado a grade,
Quando arrasto com o mouse a Paula Reis para sáb 10:00 (`mouse.down`, `mouse.move` em vários passos, `mouse.up`),
Então acontece o CA-322 e, depois da resposta, ela aparece no sábado às 10:00 depois de recarregar a semana.
E arrastar e apertar Esc antes de soltar não muda nada.
E nenhum texto da página fica selecionado depois do arraste.
E o axe não encontra violações sérias nem críticas na grade, com um menu aberto, durante o arraste e depois dele.

### Almoço e expediente

**CA-342. A grade não sabe do almoço (D-77)**
Dado a grade,
Quando começo a arrastar a Paula Reis,
Então as faixas do sábado de 12:00 a 13:30 não estão listradas e não há nenhuma faixa de almoço desenhada em nenhuma coluna.
E quando a solto em sáb 12:30, ela é remarcada.
E dado uma API montada à mão que recusa esse horário com o campo Horário e a mensagem "Dra. Ana Exemplo não atende neste horário.",
Então acontece o mesmo que no CA-330, segunda parte: a consulta vai e volta, e "Revisar" abre o modal com essa mensagem abaixo de "Horário".

### Revisão e unidade

**CA-343. README (revisão)**
Dado o README depois desta história,
Quando o leio,
Então a seção "Arrastar e soltar" diz que, na visão "Horários", a consulta vai para qualquer dia e horário da semana com encaixe de 30 minutos, que no celular o arraste muda só o horário do dia, e que o "Remarcar" do menu continua sendo o caminho sem arrastar (WCAG 2.5.7).
E o README diz que almoço e expediente por profissional não aparecem na grade (D-77).
E a tabela de decisões traz as D-68 a D-78 com a situação real do aval.

**CA-344. Regras puras (unidade, D-68, D-70 a D-72, D-74, D-75)**
Dado as funções puras desta história em `lib/` (nomes a cargo do planejamento),
Quando leio e gravo a URL,
Então `visao=horarios` dá a grade, `visao=mes` dá o mês, e ausente, `Horarios`, `abc` e vazio dão a semana; a escrita põe `visao=horarios` logo depois de `dia`, e as URLs da semana e do mês são as mesmas de antes.
E o layout de um dia devolve, para os casos do CA-309, do CA-311 e do CA-312, o topo, a altura, a trilha e o número de trilhas esperados, e o mesmo resultado com as consultas em outra ordem na entrada.
E a faixa de horas da semana é 08:00 a 18:00 sem consultas fora, 07:00 a 18:30 com os dados do CA-313, e ignora consultas com `start` inválido.
E o encaixe devolve os inícios do CA-324, e o estado das faixas devolve as listras do CA-333 e do CA-334.
E com `TZ=UTC` e `TZ=Asia/Tokyo` os resultados são os mesmos.

## Critérios das histórias anteriores que mudam

- CA-226 (história 05): a ordem do Tab ganha "Horários" entre "Semana" e "Mês". O CA-300 o substitui nesse ponto; os testes que contam Tabs desde o topo (`e2e/teclado.spec.ts`) precisam de um Tab a mais.
- CA-247 (história 05): `visao=horarios` passa a ser um valor válido. O resto continua.
- CA-254 (história 05): a linha "Semana | Mês" do celular passa a ter três botões; as medidas continuam as mesmas (CA-336).
- Nenhum outro é substituído. Os critérios da história 06 continuam valendo na visão da semana, que não muda.

## Pendências

- As decisões **D-68 a D-78 estão pendentes de aval** (2026-12-25). Dependem delas: CA-300 a CA-304 (D-68); CA-305 a CA-307 e CA-314 a CA-316 (D-69); CA-308 a CA-310 (D-70); CA-311 e CA-312 (D-71); CA-313 (D-72); CA-317 a CA-321 (D-73); CA-322 a CA-332 e CA-335 (D-74); CA-333 e CA-334 (D-75); CA-336 a CA-338 (D-76); CA-342 (D-77); CA-339 a CA-341 (D-78); CA-344 (D-68, D-70 a D-72, D-74, D-75).
- D-69, item 6: na grade do desktop a busca vale para a semana inteira, e não só para o dia selecionado (D-16). Precisa de aval explícito.
- D-73 muda a D-64, item 1, só na grade: o bloco inteiro abre o menu e também arrasta. Na lista da visão da semana nada muda.
- D-77 deixa almoço e expediente por profissional para a história que liga o front ao backend. Até lá, soltar num horário em que o profissional não atende só é recusado pela API, com volta atrás.
- Numeração: esta história usa os CA-300 a CA-344 para não colidir com a história escrita em paralelo. Os CA-282 a CA-299 ficam livres.
