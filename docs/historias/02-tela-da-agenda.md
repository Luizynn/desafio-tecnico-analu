# História 02. Tela da agenda: semana, dias, filtros, busca e URL

- **Data:** 2026-12-19
- **Issues:** #10 a #14 (filtros e busca, estado na URL, API fake e consulta da semana, tela da agenda sem o menu)
- **Prioridade:** obrigatória (navegação, faixa de dias, filtros, busca). O estado na URL é o primeiro bônus da lista e entra nesta fase porque o custo é baixo quando a tela já nasce lendo a URL.
- **Decisões usadas:** D-05 (semana de segunda a domingo), D-11 (data inválida), D-12 (feriados e domingos), D-13 (contagem da faixa), D-14 (padrões e validação da URL), D-15 (ordem da lista e canceladas), D-16 (como a busca compara nomes).
- **Spec visual:** `docs/design/agenda.md`.

## História

**Como** recepcionista da clínica,
**quero** navegar pela semana, ver quantas consultas cada dia tem e abrir a lista de um dia filtrando por profissional, por status e pelo nome do paciente,
**para** achar rápido a consulta que preciso tratar.

**Como** recepcionista da clínica,
**quero** que a tela fique igual quando eu recarrego a página, uso o Voltar do navegador ou mando o link para uma colega,
**para** não perder o que eu estava olhando.

## Fora do escopo desta história

- Menu de ações ⋯ (fase 4). Nesta fase a linha só reserva o espaço do botão.
- Modal de remarcar, confirmação de cancelamento, atualização otimista e simulação de falha nas ações (fases seguintes).
- Busca em outros dias além do selecionado e busca por telefone ou por profissional.

## Nomes no código

- Semana e dias: os mesmos da história 01 (`lib/week.ts`): `todayKey(now)`, `startOfWeek(day)`, `weekDays(weekStart)`, `addWeeks(weekStart, n)`, `countByDay(appointments, weekStart)`.
- Status na URL usa os ids de `lib/types.ts` (`awaiting_confirmation`, `confirmed`, `completed`, `cancelled`, `no_show`). O texto em português aparece só na tela.
- Profissional na URL usa o `id` de `Professional` (por exemplo `prof-1`).
- Parâmetros da URL: `semana` (segunda-feira da semana, `YYYY-MM-DD`), `dia` (`YYYY-MM-DD`), `prof` (`all` ou id), `status` (`all` ou id de status) e `q` (texto da busca).

## Valores fixos usados nos critérios

- `agora` = `2026-12-18T14:00:00-03:00` (sexta-feira em São Paulo), igual à história 01. A semana de `agora` vai de segunda `2026-12-14` a domingo `2026-12-20`.
- Profissionais: `prof-1` (Dra. Ana Exemplo) e `prof-2` (Dr. Bruno Fictício).
- Consultas de referência da quarta `2026-12-16`, entregues pela API **fora de ordem** (nesta ordem):

| Entrega | Início | Paciente         | Profissional | Status                 |
| ------- | ------ | ---------------- | ------------ | ---------------------- |
| 1       | 14:00  | João Marcelo     | prof-1       | Não compareceu         |
| 2       | 08:30  | Márcia Conceição | prof-1       | Confirmada             |
| 3       | 10:00  | Marcos Lima      | prof-1       | Cancelada              |
| 4       | 09:00  | José Antônio     | prof-2       | Aguardando confirmação |
| 5       | 11:00  | Ana Júlia Souza  | prof-2       | Realizada              |

- Na sexta `2026-12-18`: 15:00 Paula Reis (prof-1, Aguardando confirmação) e 16:00 Rui Teixeira (prof-2, Cancelada).
- Nenhuma consulta nos outros dias da semana de `2026-12-14`. Na semana de `2026-12-21`, nenhuma consulta.

## Critérios de aceite

### F. Navegação de semana

**CA-39. Abrir a tela sem parâmetros**
Dado `agora` = sexta `2026-12-18T14:00:00-03:00` e a URL sem parâmetros,
Quando abro a agenda,
Então vejo a semana "14 dez – 20 dez" com a sexta `2026-12-18` selecionada e marcada como "HOJE", profissional "Todos", status "Todos" e busca vazia.

**CA-40. Próxima semana**
Dado a semana de `2026-12-14` aberta com a sexta selecionada,
Quando aciono "Próxima semana",
Então vejo a semana "21 dez – 27 dez" com a segunda `2026-12-21` selecionada (D-14), e a URL passa a ter `semana=2026-12-21&dia=2026-12-21`.

**CA-41. Semana anterior**
Dado a semana de `2026-12-14` aberta,
Quando aciono "Semana anterior",
Então vejo a semana "7 dez – 13 dez" com a segunda `2026-12-07` selecionada.

**CA-42. Voltar para a semana atual com as setas seleciona hoje**
Dado a semana de `2026-12-21` aberta,
Quando aciono "Semana anterior" e chego na semana de `agora`,
Então o dia selecionado é a sexta `2026-12-18` (hoje), não a segunda (D-14).

**CA-43. Botão "Hoje"**
Dado a semana de `2026-12-21` aberta com a quarta `2026-12-23` selecionada,
Quando aciono "Hoje",
Então vejo a semana de `2026-12-14` com a sexta `2026-12-18` selecionada.
E dado a semana atual já aberta com a quarta selecionada,
Quando aciono "Hoje",
Então a semana não muda e a sexta passa a ser o dia selecionado.

**CA-44. Trocar de semana mantém os filtros**
Dado profissional `prof-1`, status "Confirmadas" e busca "marc",
Quando troco de semana (anterior, próxima ou "Hoje"),
Então profissional, status e busca continuam os mesmos.

### G. Faixa de dias e contagem (D-13)

**CA-45. Sete dias com contagem**
Dado a semana de `2026-12-14`, profissional "Todos" e status "Todos",
Quando a faixa aparece,
Então mostra os 7 dias de SEG 14 a DOM 20, com quarta "4 consultas", sexta "1 consulta" e os outros dias "Nenhuma".

**CA-46. Canceladas não entram na contagem**
Dado as consultas de referência,
Quando a faixa mostra a quarta e a sexta,
Então a quarta mostra 4 (Marcos Lima, cancelada, fica fora) e a sexta mostra 1 (Rui Teixeira, cancelado, fica fora).

**CA-47. O filtro de profissional muda a contagem**
Dado profissional `prof-1`,
Quando a faixa aparece,
Então a quarta mostra "2 consultas" (Márcia Conceição e João Marcelo) e a sexta mostra "1 consulta" (Paula Reis).
E com `prof-2`, a quarta mostra "2 consultas" (José Antônio e Ana Júlia Souza) e a sexta mostra "Nenhuma".

**CA-48. O filtro de status e a busca não mudam a contagem**
Dado profissional "Todos",
Quando escolho o status "Confirmadas", depois "Canceladas", e depois digito "jose" na busca,
Então a quarta continua mostrando "4 consultas" e a sexta "1 consulta" em todos os casos.

**CA-49. Contagem conta pelo dia em São Paulo**
Dado uma consulta não cancelada com início `2026-12-20T23:30:00-03:00` e o navegador em `TZ=UTC`,
Quando a faixa aparece,
Então ela conta no domingo 20 (regra da CA-33, agora na tela).

### H. Seleção de dia e lista

**CA-50. Clicar num dia lista as consultas dele**
Dado a semana de `2026-12-14` aberta com a sexta selecionada,
Quando clico na quarta 16,
Então a quarta fica selecionada (`aria-pressed="true"`), o título do card vira "Consultas · qua, 16 dez", a URL passa a ter `dia=2026-12-16`, e a lista mostra as 5 consultas da quarta.

**CA-51. Lista ordenada por horário (D-15)**
Dado as consultas da quarta entregues fora de ordem,
Quando a lista da quarta aparece com os filtros em "Todos",
Então a ordem é 08:30 Márcia Conceição, 09:00 José Antônio, 10:00 Marcos Lima, 11:00 Ana Júlia Souza, 14:00 João Marcelo.

**CA-52. Cancelada aparece riscada (D-15)**
Dado a lista da quarta com status "Todos",
Quando vejo a linha de Marcos Lima,
Então ela aparece na lista com hora e nome riscados e a pílula "Cancelada".

**CA-53. Empate de horário**
Dado duas consultas no mesmo dia e no mesmo início, de "Bruna Dias" e "Ana Costa",
Quando a lista aparece,
Então "Ana Costa" vem antes de "Bruna Dias" (desempate pelo nome do paciente, D-15).

### I. Filtros de profissional e de status

**CA-54. Filtro de profissional**
Dado a quarta selecionada,
Quando escolho `prof-2` (Dr. Bruno Fictício),
Então a lista mostra só José Antônio e Ana Júlia Souza, e a URL passa a ter `prof=prof-2`.

**CA-55. Filtro de status**
Dado a quarta selecionada e profissional "Todos",
Quando escolho o status "Confirmadas",
Então a lista mostra só Márcia Conceição, e a URL passa a ter `status=confirmed`.

**CA-56. Filtro de status "Canceladas"**
Dado a quarta selecionada,
Quando escolho o status "Canceladas",
Então a lista mostra só Marcos Lima, riscado.

**CA-57. Opções dos filtros**
Dado a tela aberta,
Quando abro os dropdowns,
Então o de profissional tem "Todos" seguido dos profissionais pelo nome, e o de status tem, nesta ordem: Todos, Aguardando confirmação, Confirmadas, Realizadas, Canceladas, Não compareceu.

### J. Busca por nome (D-16)

**CA-58. Sem acento e sem maiúsculas**
Dado a quarta selecionada,
Quando digito "JOSE" ou "jose" ou "José" na busca,
Então a lista mostra José Antônio.
E quando digito "conceicao",
Então a lista mostra Márcia Conceição.

**CA-59. Busca por parte do nome**
Dado a quarta selecionada,
Quando digito "marc",
Então a lista mostra Márcia Conceição, Marcos Lima e João Marcelo, nessa ordem.

**CA-60. Espaços nas pontas são ignorados**
Dado a quarta selecionada,
Quando digito " antonio ",
Então a lista mostra José Antônio.
E quando a busca tem só espaços,
Então a lista mostra todas as consultas do dia, como se a busca estivesse vazia.

**CA-61. A busca é só no dia selecionado**
Dado a sexta selecionada,
Quando digito "jose",
Então a lista fica vazia com "Nenhuma consulta para “jose”", mesmo que José Antônio exista na quarta.

**CA-62. Trocar de dia mantém a busca**
Dado a busca "marc" com a quarta selecionada,
Quando clico na sexta,
Então a busca continua "marc" e a lista da sexta é filtrada por ela (fica vazia).

### K. Combinação dos filtros

**CA-63. Os três filtros juntos**
Dado a quarta selecionada,
Quando escolho `prof-1`, status "Todos" e busca "marc",
Então a lista mostra Márcia Conceição, Marcos Lima (riscado) e João Marcelo.
E quando mudo o status para "Confirmadas",
Então a lista mostra só Márcia Conceição.

**CA-64. Combinação sem resultado**
Dado a quarta selecionada,
Quando escolho `prof-2` e status "Canceladas",
Então a lista fica vazia com "Nenhuma consulta com esses filtros" e o botão "Limpar filtros".

**CA-65. Limpar filtros**
Dado `prof-2`, status "Canceladas", busca "marc" e a quarta selecionada,
Quando aciono "Limpar filtros",
Então profissional e status voltam para "Todos", a busca fica vazia, a quarta continua selecionada, a semana não muda e a URL perde `prof`, `status` e `q`.

### L. Estados vazio, carregando e erro

**CA-66. Dia sem consultas**
Dado a terça `2026-12-15` selecionada (sem consultas) e nenhum filtro ativo,
Quando a lista aparece,
Então vejo "Nenhuma consulta neste dia" sem o botão "Limpar filtros".

**CA-67. Domingo e feriado sem consultas (D-12)**
Dado o domingo `2026-12-20` selecionado sem consultas,
Quando a lista aparece,
Então vejo "Domingo" e "A clínica não atende neste dia."
E dado a sexta `2026-12-25` selecionada sem consultas,
Então vejo "Feriado: Natal" e "A clínica não atende neste dia."

**CA-68. Vazio por causa de filtro ou busca**
Dado a quarta selecionada,
Quando os filtros deixam a lista vazia,
Então vejo "Nenhuma consulta com esses filtros" (filtro de profissional ou status ativo, sem busca) ou "Nenhuma consulta para “{termo}”" (busca preenchida), sempre com "Limpar filtros".

**CA-69. Carregando**
Dado que a API fake ainda não respondeu a consulta da semana,
Quando a tela aparece,
Então o card mostra o título do dia, as linhas-esqueleto e `aria-busy="true"`, a faixa mostra "…" no lugar das contagens, e os botões de semana e os filtros continuam usáveis.

**CA-70. Erro e tentar de novo**
Dado que a API fake falha ao carregar a semana,
Quando a tela aparece,
Então vejo "Não foi possível carregar a agenda" com `role="alert"` e o botão "Tentar de novo", e a semana, o dia e os filtros da URL continuam os mesmos.
E quando aciono "Tentar de novo" e a API responde,
Então a lista do dia aparece normalmente.

**CA-71. Resposta atrasada de outra semana não sobrescreve a tela**
Dado que pedi a semana de `2026-12-14` e, antes da resposta, troquei para a de `2026-12-21`,
Quando a resposta da semana de `2026-12-14` chega depois da de `2026-12-21`,
Então a tela continua mostrando a semana de `2026-12-21` e os dados dela.

**CA-72. Consulta com data inválida não derruba a tela (D-11)**
Dado que a API devolve, junto com as outras, uma consulta com `start` inválido,
Quando a semana carrega,
Então a tela aparece normalmente, essa consulta não aparece em nenhuma lista nem em nenhuma contagem, e nenhum erro é mostrado.

### M. URL como fonte da verdade (D-14)

**CA-73. Abrir por um link**
Dado a URL `?semana=2026-12-14&dia=2026-12-16&prof=prof-1&status=confirmed&q=marc`,
Quando abro a agenda,
Então vejo a semana de `2026-12-14`, a quarta selecionada, profissional Dra. Ana Exemplo, status "Confirmadas", busca "marc" e só Márcia Conceição na lista.

**CA-74. Recarregar mantém a tela**
Dado que naveguei até a semana de `2026-12-21`, selecionei a quarta `2026-12-23`, escolhi `prof-2` e digitei "ana",
Quando recarrego a página,
Então vejo exatamente a mesma semana, dia, filtros e busca.

**CA-75. Voltar e Avançar do navegador**
Dado a semana de `2026-12-14` com a quarta selecionada,
Quando clico na sexta, depois aciono "Próxima semana", depois escolho `prof-2`,
E aciono Voltar três vezes,
Então vejo, nessa ordem: a semana de `2026-12-21` com "Todos"; a semana de `2026-12-14` com a sexta; a semana de `2026-12-14` com a quarta.
E quando aciono Avançar,
Então volto para a semana de `2026-12-14` com a sexta.

**CA-76. Digitar na busca não enche o histórico**
Dado a busca vazia,
Quando digito "marc" letra por letra e depois aciono Voltar uma vez,
Então saio do estado com a busca (não volto para "mar", "ma", "m").

**CA-77. Valores padrão não poluem a URL**
Dado profissional "Todos", status "Todos" e busca vazia,
Quando vejo a URL,
Então ela não tem `prof`, `status` nem `q`.

**CA-78. Semana inválida cai para o padrão**
Dado a URL `?semana=banana` ou `?semana=2026-02-30`,
Quando abro a agenda,
Então vejo a semana de `agora` (`2026-12-14`) com a sexta selecionada, sem erro na tela, e a URL é corrigida sem criar uma entrada nova no histórico.

**CA-79. Semana que não começa na segunda é ajustada**
Dado a URL `?semana=2026-12-16` (uma quarta),
Quando abro a agenda,
Então vejo a semana de `2026-12-14` e a URL passa a ter `semana=2026-12-14`.

**CA-80. Dia fora da semana ou inválido**
Dado a URL `?semana=2026-12-21&dia=2026-12-16` (dia de outra semana) ou `?semana=2026-12-21&dia=ontem`,
Quando abro a agenda,
Então vejo a semana de `2026-12-21` com a segunda `2026-12-21` selecionada.
E dado `?semana=2026-12-14&dia=xyz`,
Então a sexta `2026-12-18` (hoje) fica selecionada.

**CA-81. Só o dia na URL**
Dado a URL `?dia=2026-12-23`,
Quando abro a agenda,
Então vejo a semana de `2026-12-21` com a quarta `2026-12-23` selecionada.

**CA-82. Profissional e status inválidos**
Dado a URL `?prof=prof-999&status=pago`,
Quando abro a agenda,
Então profissional e status ficam em "Todos", a lista do dia aparece normalmente e a URL perde `prof` e `status`.

**CA-83. Busca vinda da URL**
Dado a URL `?dia=2026-12-16&q=Jos%C3%A9`,
Quando abro a agenda,
Então o campo de busca mostra "José" e a lista mostra José Antônio.

## Pendências

- As decisões D-13, D-14, D-15 e D-16 estão **pendentes de aval da Camila**. Os critérios CA-40, CA-42, CA-45 a CA-49, CA-51 a CA-53 e CA-58 a CA-62 e CA-73 a CA-83 dependem delas.
- A spec de design (`docs/design/agenda.md`, seção da faixa) dizia que a contagem seguia profissional **e status**. A D-13 decide que só o profissional entra; a spec foi ajustada para apontar para a D-13.
