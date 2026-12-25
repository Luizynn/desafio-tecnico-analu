# Agenda com dropdown (Analu)

**Versão publicada:** https://desafio-tecnico-analu.vercel.app

![Gravação da agenda usada só com o teclado: Tab até o botão ⋯ de uma consulta, Enter abre o menu de ações, as setas passam pelas ações habilitadas e a escolha muda o status da consulta na lista.](docs/gifs/menu-teclado.gif)

Agenda semanal de uma clínica fictícia, com filtros guardados na URL e um menu de ações (⋯) por consulta feito do zero, acessível por teclado e leitor de tela.

## Análise rápida

Um resumo para quem tem poucos minutos. O resto do README e o [`apps/api/README.md`](apps/api/README.md) têm os detalhes.

### Front (`apps/web/`)

- **O que é:** a agenda da semana de uma clínica, com faixa de dias, filtros, busca e o menu ⋯ de cada consulta (Confirmar, Remarcar, Cancelar, Realizada e Não compareceu). Cada item fica habilitado ou desabilitado com o motivo visível, conforme o status e a hora da consulta.
- **Stack:** Next.js 16, React 19, Tailwind v4 e TanStack Query. O menu é feito do zero, no padrão Menu Button do WAI-ARIA, sem biblioteca de componentes.
- **Como está organizado:** as regras ficam em funções puras em `lib/`, que recebem o `now`. Os componentes só desenham o resultado. Datas sempre no fuso da clínica (`America/Sao_Paulo`), com `Intl`, sem biblioteca de datas.
- **Além do pedido:** atualização otimista com volta atrás, modal de remarcar, desfazer cancelamento, nova consulta, atalhos de teclado, visão do mês, arrastar e soltar, grade de horários (`visao=horarios`) e layout de celular a partir de 320 px.
- **Dados:** na [versão publicada](https://desafio-tecnico-analu.vercel.app), uma API fake em memória. Na máquina, com `NEXT_PUBLIC_API_URL`, o mesmo front lê e grava no backend abaixo, pela mesma interface (`lib/api.ts` e `lib/http-api.ts`).
- **Testes:** 1660 de unidade e integração (Vitest), que passam também em Tóquio e Nova York, e 194 de ponta a ponta (Playwright), com fluxo só com teclado e axe sem violações sérias.

### Backend (`apps/api/`)

- **O que é:** um motor de disponibilidade de agenda. Diz quais horários de um profissional estão livres, marca, remarca, muda status, cancela e desfaz cancelamentos, e explica cada recusa em português.
- **Stack:** Bun, Hono, Drizzle e PostgreSQL 16 (Docker Compose), com Zod para validar a entrada e gerar o OpenAPI.
- **Como está organizado:** portas e adaptadores. O domínio (`src/domain`) só tem funções puras, os casos de uso (`src/application`) falam com portas, e o HTTP e o Postgres ficam em `src/adapters`. Um teste de arquitetura impede que as camadas se misturem.
- **Garantias:** uma exclusion constraint no Postgres impede duas consultas no mesmo horário, mesmo com pedidos simultâneos. As mudanças de status e as remarcações só gravam se a consulta ainda estiver como foi lida. O fuso é de verdade, incluindo horário de verão e Manaus.
- **Documentação:** Swagger em http://localhost:3001/docs e o OpenAPI em `/openapi.json`, com a API rodando.
- **Testes:** 1452 com `bun test`, contra um Postgres de verdade, também com `TZ=Asia/Tokyo`.

Para rodar os dois juntos, veja [Ligar o front à API](#ligar-o-front-à-api).

## Estrutura do repositório

Monorepo com npm workspaces: o front e o backend ficam juntos, cada um no seu app.

```
apps/web/   front: a agenda (Next.js 16, React 19, Tailwind v4, TanStack Query). Desafio "Agenda com dropdown"
apps/api/   backend: motor de disponibilidade de agenda (Bun, Hono, Drizzle, PostgreSQL). Desafio de backend completo, com encaixe e horário de verão (ver `apps/api/README.md`)
docs/       histórias, decisões, specs de design e screenshots
.claude/    agentes do time (PM, designer, testes, engenheiro, QA, planejador)
```

Os caminhos das seções sobre o front (`lib/`, `components/`, `__tests__/`, `e2e/`…) são relativos a `apps/web/`. Os comandos `npm run …` rodam na raiz.

## Como rodar

Requer Node 24. O backend também requer [Bun](https://bun.sh) e, para os testes de banco, Docker (Postgres pelo `docker-compose.yml`; detalhes em [`apps/api/README.md`](apps/api/README.md)).

```bash
npm install            # na raiz: instala o front e o backend
npm run dev            # front em http://localhost:3000
npm run dev:api        # backend em http://localhost:3001 (disponibilidade, marcar e cancelar)
```

Assim, o front usa a API fake, em memória. Para a agenda ler e gravar no backend, com Postgres, veja [Ligar o front à API](#ligar-o-front-à-api).

Verificações:

```bash
npm test                          # unidade e integração (Vitest)
npx playwright install chromium   # uma vez, antes do primeiro E2E
npm run test:e2e                  # E2E (Playwright; sobe o `npm run dev` sozinho)
npm run lint
npm run format:check
npm run typecheck                 # tipos do front (gera os tipos de rota do Next) e do backend
npm run build
npm run db:up                     # backend: sobe o Postgres (Docker)
npm run db:migrate                # backend: aplica as migrações
npm run test:api                  # testes do backend (bun test)
npm run test:api:tz               # os mesmos com TZ=Asia/Tokyo
```

A CI (`.github/workflows/ci.yml`) roda lint, formatação, tipos, testes (em 3 fusos), build e E2E do front, e, no backend, tipos, migrações num Postgres de serviço e testes em UTC e Asia/Tokyo, em cada PR e na `main`.

Ao editar qualquer arquivo, rode `npm run format` antes do commit. Edições feitas pelo site do GitHub não passam pelo Prettier, e a CI reprova a formatação (por exemplo, duas linhas em branco seguidas no Markdown).

## Checklist do enunciado

Itens do enunciado (`desafios/agenda-dragndrop.md`, "Agenda com drag n drop", no repositório do desafio; antes `desafios/agenda-dropdown.md`). Todos estão feitos, inclusive o entregável novo de arrastar e soltar ([história 06](docs/historias/06-arrastar.md)). Testes em `__tests__/` (Vitest) e `e2e/` (Playwright).

| Item do enunciado                                        | Onde está                                                                                                                                                                                                                                                        | Testes                                                                                                                                                                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Entregáveis**                                          |                                                                                                                                                                                                                                                                  |                                                                                                                                                                                                |
| Semana com Anterior, Próxima e "Hoje"                    | `components/agenda/WeekNav.tsx`, `lib/week.ts`                                                                                                                                                                                                                   | `week.test.ts`, `agenda-screen.test.tsx`, `e2e/home.spec.ts`                                                                                                                                   |
| Faixa de 7 dias com contagem; clicar num dia lista o dia | `components/agenda/DayStrip.tsx`, `lib/agenda-view.ts`                                                                                                                                                                                                           | `week.test.ts`, `agenda-screen.test.tsx`                                                                                                                                                       |
| Dropdown de profissional                                 | `components/agenda/Filters.tsx` (`<select>` nativo), `lib/filters.ts`                                                                                                                                                                                            | `filters.test.ts`, `agenda-screen.test.tsx`                                                                                                                                                    |
| Dropdown de status (Todos e os 5 status)                 | `components/agenda/Filters.tsx`, `lib/filters.ts`                                                                                                                                                                                                                | `filters.test.ts`, `agenda-screen.test.tsx`                                                                                                                                                    |
| Busca de paciente no dia selecionado                     | `lib/filters.ts` (D-16), `hooks/useDebouncedValue.ts`                                                                                                                                                                                                            | `filters.test.ts`, `agenda-screen.test.tsx`                                                                                                                                                    |
| Menu ⋯ em cada consulta, seguindo as regras              | `lib/appointment-rules.ts`, `components/menu/`                                                                                                                                                                                                                   | `appointment-rules.test.ts`, `action-menu.test.tsx`                                                                                                                                            |
| Dados fictícios: 2+ profissionais e 30+ consultas        | `data/seed.ts`, API fake em `lib/api.ts`                                                                                                                                                                                                                         | `seed.test.ts`, `api.test.ts`                                                                                                                                                                  |
| Testes das regras do menu                                | Tabela D-07 com `it.each`, fronteiras de "já passou", `applyAction`                                                                                                                                                                                              | `appointment-rules.test.ts`                                                                                                                                                                    |
| Ação desabilitada aparece mas não pode ser escolhida     | `components/menu/ActionMenu.tsx` (motivo escrito no item)                                                                                                                                                                                                        | `action-menu.test.tsx`                                                                                                                                                                         |
| Escolher uma ação muda o status na tela                  | `hooks/useAppointmentAction.ts`                                                                                                                                                                                                                                  | `agenda-actions.test.tsx`, `e2e/menu-acoes.spec.ts`                                                                                                                                            |
| Drag n drop, se possível com um calendário               | `hooks/useAppointmentDrag.ts`, `lib/drag-target.ts`, `lib/drag-gesture.ts` (D-61 a D-67); na [grade de horários](#grade-de-horários), `components/agenda/ScheduleGrid.tsx` e `lib/schedule-layout.ts` (D-68 a D-78); ver [Arrastar e soltar](#arrastar-e-soltar) | `drag-target.test.ts`, `drag-gesture.test.ts`, `agenda-arrastar.test.tsx`, `agenda-time-grid-drag.test.tsx`, `e2e/arrastar.spec.ts`, `e2e/grade-arrastar.spec.ts`, `e2e/grade-celular.spec.ts` |
| **Regra principal**                                      |                                                                                                                                                                                                                                                                  |                                                                                                                                                                                                |
| Menu feito do zero, sem biblioteca de dropdown           | `components/menu/useMenuButton.ts` (nenhuma lib de UI em `package.json`)                                                                                                                                                                                         | `action-menu.test.tsx`                                                                                                                                                                         |
| Abre e fecha com clique, Enter, Espaço e Esc             | `components/menu/useMenuButton.ts`                                                                                                                                                                                                                               | `action-menu.test.tsx`, `e2e/menu-acoes.spec.ts`                                                                                                                                               |
| Setas navegam pulando os desabilitados                   | `components/menu/menu-navigation.ts` (função pura)                                                                                                                                                                                                               | `action-menu.test.tsx`                                                                                                                                                                         |
| Clique fora fecha e devolve o foco ao ⋯                  | `components/menu/useMenuButton.ts` (D-21)                                                                                                                                                                                                                        | `action-menu.test.tsx`                                                                                                                                                                         |
| Padrão Menu Button do WAI-ARIA                           | Ver [Menu de ações](#menu-de-ações) e [Acessibilidade](#acessibilidade)                                                                                                                                                                                          | `action-menu.test.tsx`, `e2e/acessibilidade.spec.ts`                                                                                                                                           |
| Não é cortado no fim da lista nem na borda da tela       | `components/menu/usePosition.ts` (portal e `computeMenuPosition`)                                                                                                                                                                                                | `menu-position.test.ts`, `e2e/menu-acoes.spec.ts`, `e2e/bonus.spec.ts`                                                                                                                         |
| **Bônus**                                                |                                                                                                                                                                                                                                                                  |                                                                                                                                                                                                |
| Filtros e dia na URL                                     | `lib/url-state.ts`, `app/agenda-route.tsx` (D-14)                                                                                                                                                                                                                | `url-state.test.ts`, `agenda-screen.test.tsx`, `e2e/home.spec.ts`                                                                                                                              |
| Remarcar abre modal de data e horário                    | `components/agenda/RescheduleDialog.tsx`, `lib/reschedule.ts`, `lib/clinic-hours.ts` (D-23 a D-26)                                                                                                                                                               | `reschedule.test.ts`, `clinic-hours.test.ts`, `agenda-dialogs.test.tsx`                                                                                                                        |
| Cancelar pede confirmação                                | `components/agenda/CancelDialog.tsx`, `components/agenda/ModalDialog.tsx` (D-22)                                                                                                                                                                                 | `dialogs.test.tsx`, `agenda-dialogs.test.tsx`, `e2e/bonus.spec.ts`                                                                                                                             |
| Layout de celular                                        | Estilos da tela abaixo de 760 px (D-30), screenshots em `docs/screenshots/`                                                                                                                                                                                      | `e2e/celular.spec.ts`, `e2e/bonus.spec.ts`                                                                                                                                                     |
| Atualização otimista com API fake que às vezes falha     | `hooks/useAppointmentAction.ts`, `lib/api.ts`, `?falhas=1` (D-27 a D-29)                                                                                                                                                                                         | `agenda-optimistic.test.tsx`, `failure-simulation.test.tsx`, `e2e/simulacao-falhas.spec.ts`                                                                                                    |
| **Hard core**                                            |                                                                                                                                                                                                                                                                  |                                                                                                                                                                                                |
| Fuso `America/Sao_Paulo` com navegador em outro fuso     | `lib/clinic-time.ts`, `lib/clock.ts` (ver [Fuso horário](#fuso-horário))                                                                                                                                                                                         | `npm run test:tz`, CI em 3 fusos                                                                                                                                                               |
| E2E (Playwright) usando só o teclado                     | Ver [Acessibilidade](#acessibilidade)                                                                                                                                                                                                                            | `e2e/teclado.spec.ts`                                                                                                                                                                          |

## O que foi feito

- **Fase 2, regras:** quais ações valem para cada consulta, aplicação da ação, semana, feriados e data sugerida para remarcar, tudo como funções puras em `lib/`.
- **Fase 3, tela:** semana com navegação (Anterior, Hoje, Próxima), faixa de 7 dias com contagem, lista do dia, filtros de profissional e status, busca por paciente, estados de carregando, vazio e erro. Semana, dia e filtros ficam na URL.
- **Fase 4, menu:** menu ⋯ no padrão Menu Button do WAI-ARIA, sem biblioteca, com itens desabilitados e motivo visível, posição que não corta na borda da tela e ações que mudam o status de verdade (via API fake).
- **Fase 5, bônus:**
  - **Confirmação ao cancelar (#22):** "Cancelar" abre um diálogo ("Cancelar a consulta?") com o foco em "Manter consulta"; Esc, "Manter consulta" e clique no fundo não mudam nada e devolvem o foco ao ⋯.
  - **Modal de remarcar (#23):** "Nova data" e "Horário" já vêm com a sugestão (mesma hora 7 dias depois, pulando domingo e feriado). Recusa passado, domingo, feriado (com o nome), horário fora do atendimento (08:00 às 18:00, de 30 em 30 min, conforme a duração), o mesmo horário de agora e conflito com outra consulta do mesmo profissional. A mensagem aparece abaixo do campo, com `aria-invalid` e o foco nele. Remarcar é otimista (D-60): o modal fecha e a consulta muda de lugar na hora; se a API falhar ou recusar, ela volta e o alerta oferece "Revisar", que reabre o modal com a data escolhida.
  - **Atualização otimista (#25):** Confirmar, Cancelar, Realizada e Não compareceu mudam a pílula, a lista e a contagem na hora, com "Salvando…" na linha. Se a API falhar, só aquela consulta volta e aparece "Não foi possível confirmar. A consulta voltou para Aguardando." (o texto muda com a ação). A simulação de falha liga com [`?falhas=1`](http://localhost:3000/?falhas=1): cerca de 1 em 5 alterações falha de propósito, com um aviso no topo e o link "Desligar simulação".
  - **Celular (#24):** de 320 px a 759 px a página não rola na horizontal (só a faixa de dias), todo controle tem 44×44 px, e menu, diálogo e modal cabem na tela com 8 px de margem, rolando por dentro se preciso. Screenshots em [`docs/screenshots/`](docs/screenshots/) (320, 375 e 414 px): `*-agenda.png` é o calendário do mês (D-57) e `*-menu-aberto.png`, a semana com o menu ⋯ aberto, as duas com o cabeçalho compacto (D-58).
- **Extras (história 05):**
  - **Remarcar depois de "Não compareceu" (#44 a #46):** quando a API confirma o "Não compareceu", o aviso de sucesso ganha o botão "Remarcar" (nome acessível "Remarcar consulta de {paciente}"), que abre o mesmo modal de remarcar com a data sugerida. Funciona mesmo se a consulta saiu da lista pelo filtro. O botão não rouba o foco, fica entre a busca e o card do dia na ordem do Tab, e fechar o modal sem salvar devolve o foco a ele. Com outra ação salvando na mesma consulta, ele fica com `aria-disabled` e não abre nada. O aviso continua sem sumir por tempo (D-19, D-31 a D-33). O componente do aviso (`components/agenda/ActionNotice.tsx`) aceita até duas ações e é reaproveitado pelo "Desfazer".
  - **Desfazer depois de cancelar (#38 a #40):** quando a API confirma o cancelamento, o aviso "Consulta de {paciente} cancelada." ganha o botão "Desfazer" (nome acessível "Desfazer cancelamento de {paciente}"). Sem prazo próprio: o botão vive o tempo do aviso e some ao trocar de dia, semana, filtro ou busca, ou quando outra mensagem substitui o aviso (D-34). O desfazer não é ação do menu nem otimista: a API fake guarda o status de antes de cada cancelamento e devolve a consulta a ele; enquanto isso, o botão mostra "Desfazendo…" e a linha "Salvando…". Deu certo: "Cancelamento desfeito. A consulta de {paciente} voltou para {status}." e o foco vai ao ⋯ da consulta (ou ao título do card). Falha simulada: alerta com o mesmo botão, para tentar de novo, e o foco nele. Recusa da API: o motivo, sem botão (D-35, D-36).
  - **Atalhos de teclado (#41 a #43):** ← e → trocam de semana, T vai para hoje, / leva à busca e ? abre a ajuda, que também abre pelo botão "?" do cabeçalho e tem a caixa para desligar os atalhos. Detalhes em [Atalhos de teclado](#atalhos-de-teclado) (D-37 a D-41).
  - **Nova consulta (#31 a #34):** o botão "Nova consulta" do cabeçalho abre um modal com Paciente, Profissional, Data e Horário; a consulta aparece na lista na hora (otimista) e, se a API falhar, sai da lista e o alerta oferece "Revisar". Detalhes em [Nova consulta](#nova-consulta) (D-42 a D-48).
  - **Visão do mês (#50):** o controle "Semana | Mês" do cabeçalho troca a tela por um quadro do mês com quantas consultas cada dia tem (a mesma contagem da faixa); clicar num dia abre a semana com ele. A grade segue o padrão de grade do WAI-ARIA (uma parada de Tab, setas, Home, End, PageUp e PageDown) e, abaixo de 760 px, vira um calendário compacto de 7 colunas ("S T Q Q S S D") em que todo dia abre. Detalhes em [Visão do mês](#visão-do-mês) (D-49 a D-57).
  - **Ajustes do celular (#60):** o cabeçalho ficou mais baixo (sem o sobretítulo e com o intervalo ao lado de "Nova consulta", D-58), e o seed não gera mais consulta em domingo nem em feriado (D-59).
- **Arrastar e soltar (história 06, #107 a #116):** arrastar uma consulta para outro dia da faixa da semana remarca para o mesmo horário, com mouse ou toque (segurar 400 ms), mostrando antes de soltar quais dias aceitam. Detalhes em [Arrastar e soltar](#arrastar-e-soltar) (D-61 a D-67).
- **Grade de horários (história 07, #118):** a visão "Horários" (`visao=horarios`) mostra a semana como uma grade de 7 colunas com faixas de 30 minutos e um bloco por consulta, na altura da hora e da duração. O bloco abre o mesmo menu ⋯ e pode ser arrastado para qualquer dia e horário da semana, com encaixe de 30 minutos. No celular, um dia por vez, escolhido na faixa de dias, e o arraste muda só o horário. Detalhes em [Grade de horários](#grade-de-horários) (D-68 a D-78).
- **Front ligado à API (história 08):** com `NEXT_PUBLIC_API_URL`, a agenda lê e grava as consultas no backend de `apps/api/`, e as mudanças continuam lá depois de recarregar. Sem a variável, e na Vercel, continua a API fake. Detalhes em [Ligar o front à API](#ligar-o-front-à-api) (D-80 a D-90).

## Regras do menu

"Passou" significa que o início da consulta é anterior ou igual a agora (`isPast`, `start <= now`). Tabela da D-07, implementada em `ACTION_REQUIREMENTS` (`lib/appointment-rules.ts`):

| Status                 | Passou? | Confirmar | Remarcar | Cancelar | Realizada | Não compareceu |
| ---------------------- | ------- | --------- | -------- | -------- | --------- | -------------- |
| Aguardando confirmação | Não     | Sim       | Sim      | Sim      | Não       | Não            |
| Confirmada             | Não     | Não       | Sim      | Sim      | Não       | Não            |
| Realizada              | Não     | Não       | Não      | Não      | Não       | Não            |
| Cancelada              | Não     | Não       | Não      | Não      | Não       | Não            |
| Não compareceu         | Não     | Não       | Sim      | Sim      | Não       | Não            |
| Aguardando confirmação | Sim     | Não       | Sim      | Sim      | Sim       | Sim            |
| Confirmada             | Sim     | Não       | Sim      | Sim      | Sim       | Sim            |
| Realizada              | Sim     | Não       | Não      | Não      | Não       | Não            |
| Cancelada              | Sim     | Não       | Não      | Não      | Não       | Não            |
| Não compareceu         | Sim     | Não       | Sim      | Sim      | Não       | Não            |

- O menu sempre mostra as 5 ações; as desabilitadas aparecem com o motivo escrito abaixo do nome.
- Status resultante: Confirmar vira Confirmada, Cancelar vira Cancelada, Realizada vira Realizada, Não compareceu vira Não compareceu, Remarcar volta para Aguardando confirmação com a nova data (D-02, D-08).
- `applyAction` confere a regra de novo com o `now` do clique: se o horário chegou com o menu aberto, a ação é recusada com o motivo.

## Decisões de borda

Todas em [`docs/decisoes.md`](docs/decisoes.md), com motivo e impacto em código e testes. Todas as decisões em vigor foram revistas e aprovadas: as D-61 a D-67, do arrastar e soltar, em 2026-12-23, e as D-68 a D-78 (grade de horários, história 07) e D-80 a D-90 (front ligado à API, história 08) em 2026-12-25. Não existe D-79.

| #    | Decisão                                                                                             | Situação                      |
| ---- | --------------------------------------------------------------------------------------------------- | ----------------------------- |
| D-01 | "Já passou" usa o início da consulta, comparado como instante absoluto                              | Aprovada                      |
| D-02 | Remarcar volta o status para Aguardando confirmação                                                 | Aprovada                      |
| D-03 | Não compareceu ainda pode ser remarcada ou cancelada                                                | Aprovada                      |
| D-04 | Começar exatamente agora conta como "já passou" (`<=`)                                              | Aprovada                      |
| D-05 | Semana de segunda a domingo, no fuso de São Paulo                                                   | Aprovada                      |
| D-06 | Confirmada que já passou pode ser remarcada, sem tratamento especial                                | Aprovada                      |
| D-07 | Tabela de ações por status e passado/futuro (oráculo dos testes)                                    | Derivada                      |
| D-08 | Status resultante de cada ação e revalidação com o `now` do clique                                  | Aprovada                      |
| D-09 | Nova data de remarcação precisa estar no futuro; sugestão de mesma hora 7 dias depois               | Aprovada                      |
| D-10 | O mock só gera consultas futuras Aguardando, Confirmadas ou Canceladas                              | Aprovada                      |
| D-11 | Data inválida nunca derruba a tela: ações desabilitadas, `ok: false` sem exceção                    | Aprovada                      |
| D-12 | Domingos e feriados nacionais fechados; a sugestão de remarcar pula esses dias                      | Aprovada                      |
| D-13 | Contagem da faixa: filtra por profissional, ignora canceladas, status e busca                       | Aprovada                      |
| D-14 | Estado na URL: padrões, validação silenciosa e histórico                                            | Aprovada                      |
| D-15 | Lista ordenada por início, paciente e id; canceladas aparecem riscadas                              | Aprovada                      |
| D-16 | Busca em qualquer parte do nome, sem diferenciar maiúscula e acento                                 | Aprovada                      |
| D-17 | Remarcar aplica a data sugerida direto, sem modal, e avisa a nova data                              | Substituída pela D-23         |
| D-18 | Cancelar não pede confirmação nesta fase                                                            | Substituída pela D-22         |
| D-19 | Depois da ação: lista e contagem na hora, foco previsível, aviso em `role="status"`                 | Aprovada                      |
| D-20 | Sem atualização otimista; falha ao salvar mostra `role="alert"` e não muda nada                     | Substituída pelas D-27 a D-29 |
| D-21 | Detalhes de teclado e foco: pular desabilitados, tudo desabilitado ainda navegável, sem typeahead   | Aprovada                      |
| D-22 | Cancelar pede confirmação num diálogo, com o foco inicial no botão que não cancela                  | Aprovada                      |
| D-23 | Modal de remarcar com data e horário e validação por campo                                          | Aprovada; item 5 pela D-60    |
| D-24 | Horários de 08:00 às 18:00, de 30 em 30 min, conforme a duração; fonte única em `lib/clinic-hours`  | Aprovada                      |
| D-25 | Remarcar para domingo ou feriado é bloqueado, com o nome do feriado                                 | Aprovada                      |
| D-26 | Conflito com o mesmo profissional bloqueia a remarcação; encostar não conflita                      | Aprovada                      |
| D-27 | Atualização otimista nas ações sem data; a falha desfaz só aquela consulta e não move o foco        | Aprovada                      |
| D-28 | Textos de volta atrás: "Não foi possível {verbo}. A consulta voltou para {status}."                 | Aprovada                      |
| D-29 | Simulação de falha só com `?falhas=1` (20% das alterações), com aviso no topo                       | Aprovada                      |
| D-30 | Layout de celular abaixo de 760 px, mínimo de 320 px e alvos de toque de 44 px                      | Aprovada                      |
| D-31 | Botão "Remarcar" só no aviso de sucesso de "Não compareceu", com a vida útil do aviso               | Aprovada                      |
| D-32 | O botão do aviso não rouba o foco, fica fora de `role="status"` e recebe o foco de volta do modal   | Aprovada                      |
| D-33 | O atalho funciona com a consulta fora da lista pelo filtro, sem mudar os filtros                    | Aprovada                      |
| D-34 | "Desfazer" só depois de Cancelar, sem prazo próprio (vive o tempo do aviso)                         | Aprovada                      |
| D-35 | O desfazer volta ao status anterior guardado pela API; não é otimista e a falha mantém o botão      | Aprovada                      |
| D-36 | O "Desfazer" não rouba o foco; depois da resposta o foco vai ao ⋯ da consulta, sem atalho de tecla  | Aprovada                      |
| D-37 | Os cinco atalhos (←, →, T, / e ?) fazem o mesmo que os botões e o campo de busca                    | Aprovada                      |
| D-38 | Onde os atalhos não valem: campos, menu ⋯ ou diálogo aberto, Ctrl/Alt/Cmd, setas na faixa de dias   | Aprovada                      |
| D-39 | WCAG 2.1.4: caixa para desligar os atalhos, lembrada no `localStorage`                              | Aprovada                      |
| D-40 | Foco e anúncio depois de cada atalho, iguais aos dos botões                                         | Aprovada                      |
| D-41 | Painel de ajuda (?) sobre o `ModalDialog` e botão "?" no cabeçalho                                  | Aprovada                      |
| D-42 | Nova consulta: quatro campos, 30 minutos, nasce Aguardando, id gerado pela API; o que fica de fora  | Aprovada                      |
| D-43 | Paciente em texto livre, normalizado, até 80 caracteres, sem cadastro nem sugestões                 | Aprovada                      |
| D-44 | Profissional vem do filtro; data parte do dia selecionado e pula passado e dia fechado              | Aprovada                      |
| D-45 | Validação em ordem, um erro por vez no campo; conflito conferido na tela com a semana em cache      | Aprovada                      |
| D-46 | Criação otimista; falha e recusa tiram a linha e o alerta oferece "Revisar"                         | Aprovada                      |
| D-47 | Depois de criar: filtros e tela não mudam, aviso com "Ver consulta" se ela não está na lista        | Aprovada                      |
| D-48 | Botão "Nova consulta" no fim do cabeçalho, depois do "?"; no celular ao lado do intervalo (D-58)    | Aprovada                      |
| D-49 | Visão do mês na URL com `visao=mes`; o mês vem do `dia`; trocar de mês vai ao dia 1 ou a hoje       | Aprovada                      |
| D-50 | Cada dia da grade mostra a contagem da faixa (D-13), hoje, domingo e feriado; total do mês          | Aprovada                      |
| D-51 | No mês saem faixa, lista, status e busca; fica o profissional; "Nova consulta" continua             | Aprovada                      |
| D-52 | Grade no padrão WAI-ARIA (tabindex móvel, setas, PageUp/PageDown); ← e → são da grade com foco nela | Aprovada                      |
| D-53 | Controle "Semana \| Mês" com dois botões `aria-pressed`, antes de ‹ Hoje ›                          | Aprovada                      |
| D-54 | O mês busca cada semana com a chave de cache da semana, sem método novo na API                      | Aprovada                      |
| D-55 | Abaixo de 760 px, lista dos dias com consultas no lugar da grade                                    | Substituída pela D-57         |
| D-56 | Carregando ("…"), erro numa semana ("—" e "Tentar de novo"), mês vazio e anúncio do total           | Aprovada                      |
| D-57 | Celular: a mesma grade, em 7 colunas "S T Q Q S S D" sem vão; todo dia abre; feriados na legenda    | Aprovada                      |
| D-58 | Cabeçalho compacto no celular: sem sobretítulo, intervalo e "Nova consulta" na mesma linha          | Aprovada                      |
| D-59 | Seed sem consultas em domingo e feriado; dia útil com 3 ou 4 consultas                              | Aprovada                      |
| D-60 | Remarcar otimista: o modal fecha na hora; falha e recusa voltam atrás com "Revisar"                 | Aprovada                      |
| D-61 | Arrastar é remarcar, pelo caminho otimista da D-60; só arrasta quem tem "Remarcar" habilitado       | Aprovada                      |
| D-62 | Solta-se nos 7 dias da faixa da semana; origem não faz nada; sem outra semana nem visão do mês      | Aprovada                      |
| D-63 | Mesmo horário de parede e duração; dia inválido recusa com o motivo e "Revisar"                     | Aprovada                      |
| D-64 | Gesto: 5 px no mouse, segurar 400 ms no toque; Esc e outros cancelam; rolagem automática a 48 px    | Aprovada                      |
| D-65 | Fantasma "{hora} · {paciente}", origem com contorno tracejado, "Soltar aqui" e "Indisponível"       | Aprovada                      |
| D-66 | WCAG 2.5.7 pelo "Remarcar" do menu; sem arraste por teclado; foco pela D-19 sem rolar               | Aprovada                      |
| D-67 | Pointer Events com captura, sem biblioteca e sem a API HTML5 de drag and drop                       | Aprovada                      |
| D-68 | Visão "Horários" com `visao=horarios` e o controle "Semana \| Horários \| Mês"                      | Aprovada                      |
| D-69 | Grade no desktop: 7 colunas, faixas de 30 min das 08:00 às 18:00, filtros e busca na semana         | Aprovada                      |
| D-70 | Bloco da consulta: topo e altura pela hora e duração exatas, duas linhas de texto e cor do status   | Aprovada                      |
| D-71 | Consultas sobrepostas no mesmo dia ficam lado a lado, em trilhas de mesma largura                   | Aprovada                      |
| D-72 | Consulta antes das 08:00 ou depois das 18:00 estica a grade da semana, com faixas listradas         | Aprovada                      |
| D-73 | O bloco inteiro é o botão do menu ⋯; clicar abre o menu, mover 5 px ou segurar 400 ms arrasta       | Aprovada                      |
| D-74 | Arrastar na grade: qualquer faixa da semana, encaixe na meia hora e a validação do remarcar         | Aprovada                      |
| D-75 | Arraste na grade: prévia no lugar do encaixe e faixas indisponíveis listradas desde o começo        | Aprovada                      |
| D-76 | Grade no celular: um dia por vez, com a faixa de dias no alto; arrastar muda só o horário           | Aprovada                      |
| D-77 | Almoço e expediente por profissional fora da grade; a recusa da API volta com "Revisar"             | Aprovada                      |
| D-78 | Grade sem `role="grid"`: uma seção por dia, blocos em lista e anúncio do total da semana            | Aprovada                      |
| D-80 | `NEXT_PUBLIC_API_URL` válida liga a API real; sem ela, a fake; endereço inválido mostra aviso       | Aprovada                      |
| D-81 | Aviso no topo no modo API, com endereço, fuso e relógio; sem região viva e fora do Tab              | Aprovada                      |
| D-82 | O adaptador converte status, início e profissionais; clínica fora de São Paulo é erro de carga      | Aprovada                      |
| D-83 | A tela fica com o relógio do navegador e a API decide com o dela; aviso acima de 5 min              | Aprovada                      |
| D-84 | Recusa da API volta atrás com "Revisar" no campo certo; rede, 5xx e 10 s sem resposta são falha     | Aprovada                      |
| D-85 | Nova consulta no modo API manda o serviço de 30 min; sem ele, recusa sem pedido                     | Aprovada                      |
| D-86 | Cancelar pela API manda o motivo fixo "Cancelada pela recepção na agenda."                          | Aprovada                      |
| D-87 | Desfazer pela rota da API; o banco confere o horário e pode recusar com "Horário já ocupado."       | Aprovada                      |
| D-88 | `?falhas=1` no modo API falha antes de enviar, só nas alterações, sem espera artificial             | Aprovada                      |
| D-89 | A Vercel continua com a fake e o backend não é publicado; os dois rodam juntos só na máquina        | Aprovada                      |
| D-90 | Testes com `fetch` injetado; ponta a ponta só com `E2E_API_URL`; os testes atuais não mudam         | Aprovada                      |

Decisões tomadas na implementação da fase 5, fora das D-xx:

- **Diálogos com `<dialog>` nativo** (`components/agenda/ModalDialog.tsx`, casco comum): `showModal()` deixa o resto da página inerte e trata Esc. O Chrome manda o foco para a barra do navegador depois do último botão, então o Tab dá a volta por código (CA-118). Fechar = desmontar; o foco volta ao ⋯ depois que o diálogo sai da tela (enquanto ele está aberto, a página não aceita foco).
- **Horários de hoje que já passaram** aparecem na lista e são recusados ao salvar (D-24, item 3), em vez de desabilitados como sugeria o spec do designer. Os textos e rótulos seguem a história 04 ("Horário", não "Novo horário").
- **Recusa da API sem campo ao remarcar** (por exemplo, o status mudou com o modal aberto) devolve a consulta e mostra só o motivo da regra no alerta, sem "Revisar" (D-60, item 5).
- **`?falhas=` com outro valor** é mantido na URL como veio (não é reescrito nem apagado) e deixa a simulação desligada. "Desligar simulação" é um link comum, que recarrega a página, porque a simulação é lida ao carregar (D-29).
- **Faixa entre 760 e 1000 px:** a sugestão do designer (manter a faixa rolável até 1000 px) não foi aplicada, porque o CA-150 pede os 7 dias sem rolagem a partir de 760 px. Nessa faixa o rótulo "SEG · HOJE" pode quebrar em duas linhas.
- **Página parada atrás do diálogo:** com um `<dialog>` aberto, `html` fica com `overflow: hidden` (e `scrollbar-gutter: stable`, para nada pular no desktop).

## Menu de ações

Implementação: `components/menu/useMenuButton.ts` (comportamento), `menu-navigation.ts` (qual item recebe foco, função pura), `usePosition.ts` (posição) e `ActionMenu.tsx` (desenho).

Teclado:

| Tecla           | No botão ⋯                             | No menu aberto                                                          |
| --------------- | -------------------------------------- | ----------------------------------------------------------------------- |
| Enter / Espaço  | Abre e foca o primeiro item habilitado | Escolhe o item; em item desabilitado não faz nada                       |
| Seta para baixo | Abre e foca o primeiro item habilitado | Próximo item habilitado, voltando ao primeiro                           |
| Seta para cima  | Abre e foca o último item habilitado   | Item habilitado anterior, voltando ao último                            |
| Home / End      |                                        | Primeiro / último item habilitado                                       |
| Esc             |                                        | Fecha e devolve o foco ao ⋯                                             |
| Tab / Shift+Tab |                                        | Fecha e segue a ordem da página a partir do ⋯                           |
| Clique fora     |                                        | Fecha; o foco vai para o controle clicado ou, se não houver, volta ao ⋯ |

Se todos os itens estão desabilitados (Cancelada, Realizada, data inválida), o menu abre mesmo assim e as setas percorrem os itens, para o leitor de tela ler os motivos (D-21). Só um menu fica aberto por vez.

ARIA: o botão tem `aria-haspopup="menu"`, `aria-expanded` e `aria-controls`; o painel tem `role="menu"` e `aria-labelledby` apontando para o botão; cada item é `<button role="menuitem" tabindex="-1">`, com `aria-disabled="true"` e `aria-describedby` ligado ao motivo quando desabilitado. Enquanto a ação salva, o ⋯ fica com `aria-disabled`. Avisos de sucesso usam `role="status"` e erros, `role="alert"`.

Por que do zero: o desafio proíbe bibliotecas de dropdown (Radix, shadcn, Headless UI, Downshift) e avalia justamente esse comportamento. O hook é comentado tecla a tecla e testado sem depender de detalhes internos de terceiros.

Sem corte na borda: o painel é renderizado num portal em `<body>` com `position: fixed`, então não é cortado pelo card nem por áreas com rolagem. `computeMenuPosition` (função pura, testada) abre embaixo do botão e vira para cima se não couber; alinha à esquerda do botão e vira para a direita se passar da borda; mantém 8 px de margem da janela e, se nada couber, rola por dentro. Redimensionar a janela recalcula a posição; rolar a página fecha o menu.

## Atalhos de teclado

Valem em qualquer lugar da tela da agenda, fora das exceções abaixo (D-37):

| Tecla | O que faz                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------- |
| ←     | Semana anterior, igual ao botão ‹ (mesma URL, mesma entrada no histórico, o aviso da ação some)   |
| →     | Próxima semana, igual ao botão ›                                                                  |
| T     | Vai para hoje (em São Paulo), igual ao botão "Hoje"; vale minúsculo e maiúsculo                   |
| /     | Leva o foco ao campo "Buscar paciente" sem escrever a barra, com o cursor no fim do texto         |
| ?     | Abre o painel "Atalhos de teclado" com a lista e a caixa de desligar (também abre pelo botão "?") |

As teclas são reconhecidas pelo caractere (`event.key`), então funcionam igual em ABNT2 e US (inclusive / com AltGr) e nos layouts em que a barra pede Shift (alemão, francês, espanhol, PT-PT): / foca a busca com ou sem Shift, e só ? abre a ajuda. Quando um atalho vale, a página chama `preventDefault` (a seta não rola, a barra não é escrita, a Busca rápida do Firefox não abre). O foco não se move, como no clique dos botões; se o elemento com foco sumiu com a troca (o ⋯ de uma consulta, o botão do aviso), ele vai para o título do card. O resultado é anunciado pela mesma região `aria-live` dos botões (D-40).

**Onde não valem** (a tecla faz o que faria sem eles, D-38):

- com o foco num campo de texto ou de escolha (busca, seletores, campos do modal, `contenteditable`, papéis `textbox`, `combobox` etc.);
- com o menu ⋯ aberto ou qualquer diálogo aberto, inclusive a própria ajuda;
- com Ctrl, Alt ou Cmd apertados (Alt+← e Cmd+← continuam voltando a página); Shift vale em T, / e ?, mas não nas setas;
- ← e → com o foco na faixa de dias (T, / e ? valem);
- tecla segurada (segurar → troca uma semana só), composição de texto (IME, tecla morta) e tecla já tratada por outro componente.

**Como desligar:** no painel (? ou botão "?"), desmarque "Usar atalhos de teclado". Desliga os cinco na hora, sem recarregar, e a escolha fica no navegador (`localStorage['agenda:atalhos'] = 'desligados'`; ligado = sem a chave). Se o `localStorage` não estiver disponível, os atalhos começam ligados e a escolha vale até recarregar. O botão "?" continua abrindo o painel com os atalhos desligados, para religar (D-39, D-41).

**Por quê:** a WCAG 2.1.4 (Character Key Shortcuts) pede que atalhos de uma tecla de caractere (T, / e ?) possam ser desligados. Não valer em campos protege quem digita, mas não quem usa comando de voz (uma palavra ditada fora de um campo vira teclas soltas) nem leitor de tela em modo de foco. Desligar também as setas deixa um controle só.

Implementação: a tradução de tecla, modificadores e contexto em atalho é a função pura `shortcutFor` (`lib/keyboard-shortcuts.ts`, com a leitura e a gravação da preferência); `hooks/useKeyboardShortcuts.ts` tem o único ouvinte de `keydown` no documento, que resolve o contexto pelo DOM; a tela chama as mesmas funções dos botões; o painel é `components/agenda/ShortcutsHelpDialog.tsx`, sobre o `ModalDialog`.

## Acessibilidade

- **Padrão:** o menu segue o [Menu Button do WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) (teclado e ARIA na seção anterior). Os diálogos de cancelar e remarcar usam `<dialog>` nativo com foco preso e foco inicial no botão que não destrói (D-22).
- **axe nos E2E:** `e2e/acessibilidade.spec.ts` roda o axe (`@axe-core/playwright`, regras WCAG 2.0, 2.1 e 2.2 A e AA) na tela inicial, com o menu aberto, no diálogo de cancelar, no modal de remarcar (com e sem erro) com o aviso de `?falhas=1`, com o painel de atalhos aberto (`e2e/atalhos.spec.ts`) e no modal "Nova consulta", com e sem erro de campo (`e2e/nova-consulta.spec.ts`) e na visão do mês (`e2e/visao-mes.spec.ts`), no desktop e em 375 px; e na grade de horários do desktop, com o menu aberto, durante e depois do arraste (`e2e/grade-arrastar.spec.ts`). O teste exige zero violações sérias ou críticas.
- **Só com teclado:** `e2e/teclado.spec.ts` faz o caminho inteiro sem mouse (nenhum click, hover ou tap): carrega a página, escolhe o dia com Tab e Enter, abre o ⋯ com Enter e confirma uma consulta; no segundo teste, cancela passando pelo diálogo. O GIF do topo mostra esse uso. `e2e/atalhos.spec.ts` faz o mesmo com os atalhos: troca de semana, hoje, busca, ajuda e desligar, sem mouse.
- **Rótulo no nome (WCAG 2.5.3, Label in Name):** o nome acessível de cada item do menu é o próprio texto visível da ação, e o motivo de um item desabilitado entra como descrição (`aria-describedby`), não no nome. Cada dia da faixa tem nome que começa pelo texto visível, completado por trechos `sr-only` ("Sex, hoje, 18 de dezembro, 1 consulta, feriado: Natal"). Assim quem usa comando de voz pode dizer o que vê.
- **Avisos:** sucesso em `role="status"`, erro e volta atrás em `role="alert"`, sem sumir por tempo (D-19, D-27).
- **Celular:** alvos de toque de 44×44 px e nenhuma rolagem horizontal a partir de 320 px (D-30).

## Estado na URL

A URL é a fonte da verdade da tela (D-14). Parâmetros:

| Parâmetro | Valor                                                                                                             | Padrão                                      |
| --------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `semana`  | `YYYY-MM-DD`; qualquer dia vira a segunda dele                                                                    | Semana de hoje em São Paulo                 |
| `dia`     | `YYYY-MM-DD` dentro da semana                                                                                     | Hoje, se estiver na semana; senão a segunda |
| `prof`    | Id de profissional (`prof-1`, `prof-2`, ...; no modo API, o UUID dela)                                            | Todos                                       |
| `status`  | `awaiting_confirmation`, `confirmed`, `completed`, `cancelled`, `no_show`                                         | Todos                                       |
| `q`       | Texto da busca por paciente                                                                                       | Vazio                                       |
| `visao`   | `mes` mostra a visão do mês (D-49); `horarios`, a grade de horários (D-68); outro valor é corrigido para a semana | Semana (nunca gravado)                      |
| `falhas`  | `1` liga a simulação de falha (D-29); outro valor deixa desligada                                                 | Desligada                                   |

Exemplo: `/?semana=2026-12-14&dia=2026-12-16&prof=prof-1&status=confirmed&q=ana`

Valor inválido cai no padrão sem erro. `prof`, `status` e `q` só aparecem quando diferentes do padrão. `falhas` é mantido como veio ao trocar semana, dia ou filtro, então recarregar mantém a simulação. Trocar semana, dia ou filtro cria entrada no histórico (Voltar desfaz um passo); digitar na busca substitui a entrada atual. Na visão do mês, o mês mostrado é o do `dia`, e `visao=mes` vai logo depois de `dia` (`/?semana=2026-12-14&dia=2026-12-18&visao=mes`). A grade de horários grava `visao=horarios` no mesmo lugar (`/?semana=2026-12-14&dia=2026-12-18&visao=horarios`); nela o `dia` é o dia mostrado no celular e, no desktop, só é guardado para a volta à semana. Os três botões "Semana", "Horários" e "Mês" só mexem em `visao`. Leitura e escrita são funções puras em `lib/url-state.ts` (`parseAgendaParams`, `toAgendaSearch`, `changeWeek`, `changeMonth`, `changeView`, `openDayFromMonth`); `app/agenda-route.tsx` liga essas funções ao router do Next.

## Fuso horário

A clínica fica em `America/Sao_Paulo` e o navegador pode estar em qualquer fuso.

- **Datas guardadas em UTC:** cada consulta tem o início como instante ISO 8601 em UTC (`2026-12-18T17:00:00.000Z` é 14:00 em São Paulo).
- **Tudo que aparece na tela usa São Paulo:** horários, dia da consulta, semana (segunda a domingo, D-05), "Hoje", feriados e o modal de remarcar. A conversão fica em `lib/clinic-time.ts` (`toClinicWallClock`, `fromClinicWallClock`), com `Intl.DateTimeFormat` nativo e `timeZone: "America/Sao_Paulo"`, sem biblioteca de datas (D-01).
- **"Já passou" compara instantes absolutos** (`start <= now`, D-01 e D-04), então o fuso do navegador não muda o resultado.
- **Relógio injetado:** `lib/clock.ts` é o único lugar com `new Date()` sem argumento. Regras e telas recebem o `now`, e os testes passam um `now` fixo. Nos E2E, o relógio do navegador é fixado com `page.clock.install` em `e2e/fixtures.ts`.
- **Ações do aviso** (extras): a lista de ações do aviso de sucesso sai de `successNoticeActions` e a do alerta de falha do desfazer de `undoFailureNotice` (`lib/action-feedback.ts`); a tela só liga cada ação ao clique. A regra do desfazer é `undoCancellation` (`lib/appointment-rules.ts`), à parte da tabela da D-07: ela não confere `now`, então um desfazer depois do horário volta assim mesmo (D-35, item 4). Depois de salvar pelo atalho com a consulta fora da lista, `focusTargetAfterAction` manda o foco ao título do card (D-32, item 8).
- **Testes em 3 fusos:** `npm run test:tz` roda a suíte inteira com `TZ=Asia/Tokyo` e depois com `TZ=America/New_York`. A CI roda `npm test` (fuso do runner, UTC) e `npm run test:tz`, então toda mudança é testada em 3 fusos.

## Nova consulta

Extra, não pedido no enunciado (issues #31 a #34; história 05, seção 4; D-42 a D-48).

**Onde:** o botão "Nova consulta" é o último do cabeçalho, depois do "?" (no Tab: "Semana", "Horários", "Mês", ‹, Hoje, ›, "?", "Nova consulta" e a faixa de dias). No celular fica na linha do intervalo de datas, encostado na borda direita (D-58). Enquanto a lista de profissionais não chega, ele fica com `aria-disabled` e não abre (D-48).

**Campos:** Paciente (texto livre), Profissional (lista da API, que já vem com o profissional do filtro), Data (parte do dia selecionado, pulando passado, domingo e feriado) e Horário (de 08:00 a 17:30, de 30 em 30 min, sem escolha inicial). Não há campo de duração, de telefone nem de status: toda consulta criada dura 30 minutos e nasce "Aguardando confirmação" (D-42 a D-44).

**Regras** (ao clicar em "Criar consulta", um erro por vez, abaixo do campo, com `aria-invalid` e o foco nele, D-45):

- nome obrigatório, sem espaços nas pontas e com até 80 caracteres (colar um nome longo não corta o texto, a mensagem diz o limite);
- profissional e horário escolhidos e data válida;
- nada no passado (hoje, só depois de agora);
- nada em domingo nem feriado, com o nome do feriado na mensagem;
- dentro do horário de atendimento da clínica (08:00 às 18:00);
- sem conflito com outra consulta do mesmo profissional (canceladas e outros profissionais não contam; intervalos que só encostam não conflitam).

São as mesmas regras e mensagens do remarcar: a parte de "horário válido" virou uma função comum (`lib/appointment-slot.ts`), usada por `validateReschedule` e por `validateNewAppointment` (`lib/new-appointment.ts`). O modal confere o conflito com a semana que a tela tem em cache, para pegar o caso comum antes de fechar; a API confere sempre, com todas as consultas.

**Depois de criar** (D-46, D-47): o modal fecha, a linha entra na lista na hora com "Salvando…" e o foco vai para o ⋯ dela (ou para "Nova consulta", se ela não aparece na lista). Os filtros e a tela não mudam sozinhos. Quando a API confirma, aparece "Consulta de {paciente} criada para {dia}, {hora}."; se a consulta não está na lista que está na tela (outro dia, outra semana ou escondida por filtro), o aviso ganha "Ver consulta", que leva até ela e limpa só os filtros que a escondem. Se a API falhar ou recusar, a linha sai, o alerta diz o nome do paciente e o botão "Revisar" reabre o modal com o que foi enviado (na recusa, com o erro da API no campo). Várias criações podem salvar ao mesmo tempo. A consulta criada segue as mesmas regras do menu ⋯ de qualquer outra.

**Backend:** por padrão, e na Vercel, a API é fake e em memória (`lib/api.ts`), como no resto do projeto: o enunciado aceita API fake, e a consulta criada some ao recarregar a página, como qualquer outra mudança. `AgendaApi.createAppointment(input, now)` é o ponto para ligar um servidor: a tela só conhece essa interface, e o servidor precisa conferir as mesmas regras (a fake chama `validateNewAppointment` com todas as consultas) e responder a recusa com `ActionRefusedError` indicando o campo. O id vem da API (`nova-001`, `nova-002`...); enquanto ela não responde, a tela usa um id provisório só dela. Com o front ligado ao backend ([Ligar o front à API](#ligar-o-front-à-api)), o adaptador HTTP implementa o mesmo método: manda o serviço de 30 minutos, o id é o UUID da API, a consulta fica no banco e a API confere também o expediente de cada profissional, a antecedência e os bloqueios (D-84, D-85).

## Visão do mês

Extra, não pedido no enunciado (issues #50 e #59; história 05, seção 5; D-49 a D-57; spec em `docs/design/visao-do-mes.md`).

**Trocar de visão:** o grupo "Visão da agenda", com "Semana | Horários | Mês", é o primeiro do cabeçalho, antes de ‹ Hoje › (no Tab: "Semana", "Horários", "Mês", ‹, "Hoje", ›, "?", "Nova consulta"). São três botões com `aria-pressed`, e não rádios nem abas, para nenhuma seta trocar de visão sem querer (D-53, D-68); no celular dividem a largura em partes iguais, com 44 px de altura. Trocar de visão só põe, troca ou tira `visao=mes` ou `visao=horarios` da URL: ir e voltar leva à mesma semana, ao mesmo dia e aos mesmos filtros, com uma entrada nova no histórico. No mês, ‹ e › viram "Mês anterior" e "Próximo mês" e levam ao dia 1 do mês novo (ou a hoje, se ele estiver no mês); "Hoje" vai ao mês atual (D-49).

**O que cada dia mostra** (D-50): a mesma contagem da faixa de dias (D-13), ou seja, as consultas do profissional escolhido sem as canceladas; status e busca não mudam o número. Zero não mostra texto (o leitor de tela ouve "nenhuma consulta"). Na célula estreita (de 760 a uns 880 px de janela) só o número aparece, e "consultas" continua no nome acessível. Hoje tem o rótulo "HOJE" e `aria-current="date"`; domingo e feriado aparecem com borda tracejada, e o feriado mostra o nome. Os dias das pontas (de outro mês) ficam esmaecidos, mas contam e abrem. O cabeçalho do card mostra o total do mês ("5 consultas no mês") quando todas as semanas chegaram, ou "Nenhuma consulta em janeiro de 2027." (com o nome do profissional, se filtrado). Clicar num dia (ou Enter e Espaço) abre a semana dele com o dia selecionado e o foco no título do card do dia. As células não mostram nomes, horários nem status.

**O que fica e o que sai** (D-51): saem a faixa e a lista do dia. Dos filtros fica só "Profissional"; "Status", "Buscar paciente" e "Limpar filtros" não aparecem no mês, porque não mudam a contagem, e os valores ficam guardados na URL para quando a recepção voltar à semana. "Nova consulta" funciona igual: a consulta entra na contagem na hora e o aviso sempre traz "Ver consulta", que leva à semana dela. Trocar de visão, de mês ou de profissional tira o aviso.

**Teclado da grade** (D-52): a grade segue o padrão de grade do WAI-ARIA (`role="grid"`, uma parada de Tab com tabindex móvel). Tab entra no dia da URL; → e ← andam um dia, ↓ e ↑ uma semana, Home e End vão à segunda e ao domingo da linha, e na borda o foco não sai. PageUp e PageDown trocam de mês com o foco no mesmo número de dia (31 jan dá 28 fev). Com Ctrl, Alt ou Meta a grade não trata a tecla. A regra de cada tecla é a função pura `monthGridTarget` (`lib/month-view.ts`).

**Atalhos no mês** (D-52): fora da grade, ← e → trocam de mês e T vai ao mês atual; / não faz nada (não há busca na tela); ? abre a ajuda, com os textos do mês. Com o foco na grade, ← e → são dela, como na faixa de dias; T leva o foco ao dia de hoje. Desligar os atalhos não desliga as teclas da grade.

**Celular** (D-57, que substitui a lista da D-55): abaixo de 760 px a grade é a mesma do desktop (mesmos papéis, nomes, tabindex móvel e teclas), desenhada como um calendário: cabeçalho "S T Q Q S S D" (de segunda a domingo, D-05; o leitor de tela ouve "Segunda" a "Domingo"), sem vão entre as células e com linhas finas, como uma tabela. Cada célula mostra o número do dia e, embaixo, a contagem só em algarismo num selo; hoje é o número num círculo preenchido; domingo e feriado têm fundo cinza, e o feriado tem o número sublinhado e aparece numa legenda abaixo da grade ("25 · Natal"). O nome acessível da célula não muda. Todo dia abre, com ou sem consulta, inclusive os fechados e os de outro mês. As células têm 52 px de altura; a 320 px cada coluna tem uns 41 px de largura (exceção à D-30, acima do mínimo de 24 px da WCAG 2.5.8) e, a partir de 338 px, 44 px ou mais. Carregando, vazio e erro são os do desktop. O cabeçalho da página fica compacto (D-58): título; "Semana | Mês" na largura toda; ‹ Hoje › à esquerda e "?" à direita; o intervalo à esquerda e "Nova consulta" à direita. Sem o sobretítulo "Painel · Agenda", o `header` passa de uns 218 px para uns 184 px a 375 px. A ordem do Tab não muda e nada rola na horizontal a 320 px.

**Carregando, erro e anúncio** (D-56): cada dia de uma semana que ainda não chegou mostra "…" e a grade fica com `aria-busy`. Se uma semana falhar, os dias dela mostram "—", aparece "Não foi possível carregar todas as consultas do mês" com "Tentar de novo" (que busca só as semanas que falharam) e o total não aparece. A região `aria-live` que já existe anuncia "5 consultas em dezembro de 2026" quando o mês fica pronto.

**Dados sem método novo na API** (D-54): o mês reaproveita as consultas por semana. A grade busca cada semana que mostra (4 a 6) com `listAppointments(semana)`, em paralelo (`useQueries`), com a mesma chave de cache da visão da semana. Assim tudo o que já atualiza o cache da semana (otimista e volta atrás, remarcar, desfazer, criar) aparece no mês sem código a mais, e abrir um dia já encontra a semana no cache. Uma semana com alteração salvando não é buscada de novo ao abrir o mês, para a resposta antiga não apagar a versão otimista.

## Grade de horários

Extra, pedido depois do enunciado (issue #118; [história 07](docs/historias/07-grade-de-horarios.md); D-68 a D-78; spec em [`docs/design/grade-de-horarios.md`](docs/design/grade-de-horarios.md); tarefas em [`docs/tasks/07-grade-de-horarios.md`](docs/tasks/07-grade-de-horarios.md)). Leva o "drag n drop, se possível com um calendário" até o horário: a consulta muda de dia e de hora num gesto só.

**O que é:** o botão "Horários", entre "Semana" e "Mês", grava `visao=horarios` na URL (`/?semana=2026-12-14&dia=2026-12-18&visao=horarios`) e troca a faixa de dias e a lista do dia por um card "Horários · 14 dez – 20 dez" com a grade da semana (D-68, D-69). A visão padrão continua sendo a da semana. ‹, "Hoje", › e os atalhos ←, → e T trocam de semana, como na visão da semana; ir e voltar entre as três visões leva ao mesmo lugar.

**Desktop (760 px ou mais):** 7 colunas, de segunda a domingo, e faixas de 30 minutos das 08:00 às 18:00, com 48 px cada (D-69). O topo de cada coluna tem o dia, a contagem da faixa de dias (D-13), "HOJE" e, no domingo e no feriado, "Sem atendimento" ou o nome do feriado, com a coluna em cinza. Uma linha marca agora na coluna de hoje e anda a cada minuto pelo relógio da tela. Cada consulta é um bloco no minuto exato do início e com a altura da duração, com "{hora} · {paciente}" e, embaixo, o status curto e o profissional; canceladas aparecem riscadas (D-70). Consultas que se cruzam no mesmo dia ficam lado a lado, em trilhas de mesma largura (D-71). Uma consulta antes das 08:00 ou depois das 18:00 estica a grade daquela semana, com as faixas fora do atendimento listradas (D-72). Profissional, status e busca valem para a semana inteira (D-69, item 6), e a semana sem blocos mostra "Nenhuma consulta nesta semana." (ou o texto do filtro, com "Limpar filtros").

**Menu:** o bloco inteiro é o botão do menu ⋯, com o mesmo menu, as mesmas ações e as mesmas regras da lista (D-73). Clique, Enter, Espaço ou ↓ abrem; Esc fecha e devolve o foco ao bloco. Cada bloco é uma parada de Tab, por coluna e, dentro dela, por horário.

**Arrastar para dia e horário** (D-74, D-75): com o mouse, mover 5 px com o botão apertado; no toque, segurar 400 ms. Solta-se em qualquer faixa de 30 minutos de qualquer coluna da semana. O novo horário é o topo do bloco arredondado para a meia hora mais próxima (o bloco não pula quando é pego pela metade de baixo). Durante o arraste, as faixas onde a consulta não pode começar (passado, domingo, feriado, fora da lista de horários da duração, conflito com o mesmo profissional) ficam listradas desde o começo, e uma prévia no lugar do encaixe mostra "{novo horário} · {paciente}" ou "Indisponível". Soltar é remarcar pelo mesmo caminho otimista do modal (D-60, D-61), com "Salvando…", aviso, volta atrás e "Revisar". Soltar na origem, fora das colunas ou com Esc não muda nada.

**Celular, um dia por vez** (abaixo de 760 px, D-76): a faixa de dias continua no alto, com o dia da URL selecionado, e a grade mostra só esse dia, com o título "Horários · sex, 18 dez". Só a coluna e os blocos do dia mostrado vão para o DOM (`hooks/useIsDesktop.ts`, por `matchMedia`, sem desenhar as duas versões e esconder uma por CSS). Trocar de dia na faixa muda o `dia` da URL, cria uma entrada no histórico (Voltar volta ao dia anterior) e a região viva fala a frase da lista ("5 consultas em quarta, 16 de dezembro"). A busca e o vazio são os da lista do dia ("Nenhuma consulta para “paula”", com "Limpar filtros"; "A clínica não atende neste dia." no domingo). O arraste muda só o horário do dia mostrado: a faixa de dias não é alvo nem rola durante ele, e só a página rola, na vertical. Para outro dia, a recepção usa "Remarcar" no menu ou a visão da semana. Faixas e blocos de 30 minutos têm 48 px e nada rola na horizontal a 320 px. Passar de 760 px, inclusive redimensionando a janela, volta às 7 colunas.

**Acessibilidade** (D-78): a grade não é `role="grid"`, porque não tem navegação por setas. Cada dia é uma `section` com um `h3` ("Sexta, 18 de dezembro, 1 consulta, hoje"), e os blocos ficam numa lista, na ordem da D-15; o dia sem blocos não tem lista. O nome do bloco começa pelo texto visível ("15:00 · Paula Reis, Aguardando confirmação, Dra. Ana Exemplo, sexta, 18 de dezembro, das 15:00 às 15:30"). Horas, linhas, linha de agora, prévia e "Indisponível" são `aria-hidden`, e nenhuma região viva nova foi criada: no desktop a região de sempre fala o total da semana ("7 consultas na semana de 14 a 20 de dezembro"). Não há arraste pelo teclado: o "Remarcar" do menu é o caminho sem arrastar (WCAG 2.5.7). O axe roda com o menu aberto, durante e depois do arraste (`e2e/grade-arrastar.spec.ts`).

**O que ficou de fora:** almoço e expediente por profissional (D-77). A grade usa só o horário da clínica (08:00 às 18:00, de segunda a sábado) e não desenha almoço nem marca indisponível por causa dele; no modo API, soltar a consulta da Dra. Ana às 12:30 parece válido, muda de lugar e volta com o alerta e "Revisar" quando a API recusa. Também ficaram de fora soltar em outra semana, mudar a duração puxando a borda, criar consulta clicando num horário vazio, colunas por profissional, escala de 15 minutos, arraste para outro dia no celular e arraste pelo teclado.

**Código:** a URL em `lib/url-state.ts`; posição, altura, trilhas, faixa de horas e linha de agora em `lib/schedule-layout.ts`; filtro da semana em `lib/filters.ts` (`filterWeekAppointments`); textos, dias mostrados e frases da região viva em `lib/agenda-view.ts`; faixa sob o ponteiro e estado de cada faixa em `lib/drag-target.ts` (`slotAtPoint`, `dragSlotStates`, com `validateReschedule`). Os componentes são `components/agenda/ScheduleGrid.tsx` e `ScheduleBlock.tsx`; o gesto é o mesmo `hooks/useAppointmentDrag.ts` da faixa. A `AgendaApi` não ganhou método e a API fake não mudou.

## Arrastar e soltar

Pedido no enunciado atualizado ("Agenda com drag n drop": "drag n drop se possível com um calendário"; issues #107 a #116; história 06; D-61 a D-67; spec em `docs/design/arrastar.md`).

**O que é:** arrastar uma consulta da lista para outro dia da faixa da semana é remarcar, pelo mesmo caminho otimista do modal (D-60, D-61). A consulta vai para o mesmo horário de parede em São Paulo, com a mesma duração (D-63). Só arrastam as consultas em que "Remarcar" está habilitado no menu (D-07) e que não estão salvando. A API não ganhou método novo.

**Onde soltar** (D-62): nos 7 dias da faixa. Durante o arraste cada dia mostra se aceita: borda laranja quando é válido, "Soltar aqui" no dia sob o ponteiro e "Indisponível" (com fundo cinza) em domingo, feriado, horário que já passou ou conflito com outra consulta do mesmo profissional. Soltar no dia de origem, fora da faixa ou num dia indisponível não muda nada; o dia indisponível mostra o motivo num alerta com "Revisar", que abre o modal de remarcar já com aquele dia e o erro no campo certo. Outra semana e a visão do mês ficam fora: para isso existe "Remarcar" no menu ⋯.

**Gesto** (D-64, D-67): com mouse ou caneta, apertar a linha (fora do ⋯) e mover 5 px; no toque, segurar 400 ms (mexer 8 px antes disso é rolagem). Esc, `pointercancel`, a janela perder o foco, mudar a largura ou a linha sumir da lista cancelam. Durante o arraste os atalhos de teclado não valem, um menu ⋯ aberto fecha e, perto da borda da janela (48 px), a página rola; no celular a faixa também rola na horizontal. Tudo com Pointer Events, sem biblioteca e sem a API HTML5 de drag and drop.

**Aparência** (D-65): um cartão "{hora} · {paciente}" segue o ponteiro (no toque, acima do dedo) e a linha de origem fica com fundo cinza e contorno tracejado, sem esmaecer o texto, para manter o contraste. Sem animação.

**Na visão "Horários"** (D-74, D-76): a consulta vai para qualquer dia e horário da semana, com encaixe de 30 minutos, e não só para outro dia com o mesmo horário. No celular, a grade mostra um dia por vez e o arraste muda só o horário daquele dia. Almoço e expediente por profissional não aparecem na grade (D-77): um horário que só a API recusa volta com "Revisar". Detalhes em [Grade de horários](#grade-de-horários).

**Acessibilidade** (D-66): arrastar é um atalho para o mouse e o toque; o mesmo resultado sai do item "Remarcar" do menu ⋯, que funciona por teclado e leitor de tela (WCAG 2.5.7), na lista e na grade de horários. Os textos "Soltar aqui" e "Indisponível" são `aria-hidden`, então o nome dos dias não muda. Depois de soltar, o foco segue a D-19 sem rolar a página; numa recusa ou cancelamento ele não se move.

**Código:** a regra (quem arrasta, estado de cada dia, alvo ao soltar) é pura em `lib/drag-target.ts`, reaproveitando `validateReschedule`; a geometria (limiares, dia sob o ponteiro, rolagem automática, posição do fantasma) em `lib/drag-gesture.ts`. O gesto fica em `hooks/useAppointmentDrag.ts` e o fantasma em `components/agenda/DragGhost.tsx`. O modal e o soltar usam a mesma função de remarcar otimista no `AgendaScreen.tsx`.

## Ligar o front à API

Extra, pedido depois do enunciado (história 08, [`docs/historias/08-api-real.md`](docs/historias/08-api-real.md); D-80 a D-90; tarefas em [`docs/tasks/08-api-real.md`](docs/tasks/08-api-real.md)). Na máquina, a agenda pode ler e gravar as consultas no backend de `apps/api/` em vez da API fake. Sem configuração, nada muda: a API fake continua sendo o padrão.

### Variáveis

| Variável                | Valor                                                                                                                        | Sem ela                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `NEXT_PUBLIC_API_URL`   | Endereço da API, com `http://` ou `https://`, como `http://localhost:3001`. A barra final é ignorada.                        | API fake, como sempre. Vazia ou só com espaços, também.            |
| `NEXT_PUBLIC_CLINIC_ID` | Id da clínica na API. A tela não confere o formato: um id errado dá 404 na API e aparece o bloco de erro de carga de sempre. | A Clínica Exemplo do seed, `11111111-1111-4111-8111-111111111111`. |

- Um endereço sem protocolo ou com outro protocolo (`localhost:3001`, `ftp://exemplo.test`) mantém a API fake e mostra no topo "Endereço da API inválido (localhost:3001). A agenda usa os dados de exemplo.". Nunca cai na fake em silêncio (D-80).
- As duas entram no código na hora do `next dev` ou do `next build`. Trocar o valor pede reiniciar o `dev` ou fazer outro build.
- O [`apps/web/.env.example`](apps/web/.env.example) mostra as duas, comentadas. Copie para `apps/web/.env.local` para não passar a variável na linha de comando. O `.env.local` fica fora do git.
- As variáveis são lidas num lugar só, `lib/api-config.ts`.

### Rodar os dois juntos

Requer Node 24, [Bun](https://bun.sh) e Docker. Todos os comandos rodam na raiz.

Uma vez só, prepare o banco com o seed de demonstração, para a semana de hoje ter consultas:

```bash
npm install
cp apps/api/.env.example apps/api/.env   # DATABASE_URL na porta 5433, PORT=3001, API_NOW comentado
npm run db:up                            # sobe o Postgres (Docker) e espera o healthcheck
npm run db:migrate
npm run db:seed:demo                     # consultas fictícias na semana anterior, na atual e na seguinte
```

Terminal 1, a API em `http://localhost:3001`:

```bash
npm run dev:api
```

Terminal 2, a agenda em `http://localhost:3000`, apontando para a API:

```bash
NEXT_PUBLIC_API_URL=http://localhost:3001 npm run dev
```

- **Sem `API_NOW`:** rode a API com o relógio real (D-83). Deixe `API_NOW` comentado no `apps/api/.env`, como vem do exemplo, e não o passe na linha de comando. A tela usa o relógio do navegador e a API decide com o dela. Com o relógio fixo, a API recusaria ações que a tela oferece.
- **CORS:** sem `CORS_ORIGINS`, a API aceita só `http://localhost:3000`, a porta do `next dev` (API-D-30). Se abrir a agenda por outro endereço, como `http://127.0.0.1:3000`, ponha a origem em `CORS_ORIGINS` no `apps/api/.env` e reinicie a API.
- **O seed apaga:** o `db:seed:demo` apaga todas as consultas da Dra. Ana e do Dr. Bruno, inclusive as criadas ou mudadas pela agenda, e recria as de demonstração. Elas saem em volta da data de hoje: em outro dia, rode de novo para ter a semana atual cheia.
- **Dois profissionais:** a Clínica Exemplo da API tem só a Dra. Ana Exemplo e o Dr. Bruno Fictício, com ids UUID. Um link antigo com `prof=prof-1` volta para "Todos" (D-14, D-82).
- **Para parar:** Ctrl+C nos dois terminais e `docker compose down`. Mais detalhes da API em [`apps/api/README.md`](apps/api/README.md#rodando-com-o-front).

### O que muda na tela

- **Aviso de modo (D-81):** no topo da agenda aparece "Dados da API em http://localhost:3001. As mudanças ficam salvas no banco.". Ele fica no lugar e no estilo do aviso da simulação de falhas, antes dele. Não é região viva, não tem link e não entra na ordem do Tab.
- **Fuso (D-82):** a agenda só funciona no fuso de São Paulo. Se a clínica da API estiver em outro fuso, a carga falha com o bloco de erro de sempre, nenhuma consulta é pedida e o aviso ganha "A clínica da API está no fuso America/Manaus. A agenda só funciona no fuso de São Paulo." (com o fuso que veio).
- **Relógio (D-83):** a tela continua com o relógio do navegador (`lib/clock.ts`) e não manda o `now` para a API. Se o relógio da API estiver a mais de 5 minutos do navegador, por exemplo com `API_NOW` ligado, o aviso ganha "O relógio da API está em sex, 26 fev, 09:00, diferente do seu. Algumas ações podem ser recusadas.". A tela nunca troca o próprio relógio pelo da API.
- **Persistência:** confirmar, remarcar, cancelar, desfazer e criar ficam gravados no Postgres e continuam lá depois de recarregar.
- **Cancelar (D-86):** o diálogo de cancelar não muda. A API exige um motivo, então o adaptador sempre manda o texto fixo "Cancelada pela recepção na agenda.". O banco não guarda o motivo real.
- **Desfazer (D-87):** o "Desfazer" chama a rota de desfazer da API, que guarda o status de antes no banco. A API pode recusar com "Este cancelamento não pode mais ser desfeito." ou com "Horário já ocupado.", quando outra consulta ocupou o horário. As duas recusas aparecem sem botão. Na fake, o desfazer não confere o horário.
- **Nova consulta (D-85):** o adaptador manda o serviço de 30 minutos da clínica, para a consulta durar 30 minutos com qualquer profissional (o Dr. Bruno tem 45 de padrão). O id é o UUID da API, e não `nova-001`. Sem serviço de 30 minutos, a criação é recusada sem pedido.
- **`?falhas=1` (D-88):** vale também no modo API. Cerca de 1 em 5 alterações falha antes de enviar o pedido, então nada é gravado e a volta atrás mostra a verdade. As leituras nunca falham de propósito, e não há a espera de 400 ms da fake. Os dois avisos aparecem, primeiro o de modo.
- **Recusas que levam a "Revisar" (D-84):** a tela confere antes as regras dela: horários de 08:00 às 18:00, domingo, feriado e conflito com a semana em cache. A API confere o que a tela não conhece: a Dra. Ana não atende das 12:00 às 14:00 nem no sábado, o Dr. Bruno atende de terça a sábado das 09:00 às 15:00, a antecedência mínima é de 120 minutos, o horizonte é de 90 dias e há bloqueios. Escolher um desses horários muda a tela na hora, a API recusa, a consulta volta e o alerta oferece "Revisar", com a mensagem da API no campo certo (Data, Horário, Paciente ou Profissional). Uma recusa sem campo, como "A consulta já começou.", aparece só no alerta.
- **Falhas (D-84):** rede fora, erro 5xx, resposta que não é JSON ou fora do formato e resposta que não chega em 10 segundos contam como falha. Nas alterações, a tela faz a volta atrás de sempre. Nas leituras, mostra o bloco de erro de carga.

**Código:** o adaptador é `createHttpApi` em `lib/http-api.ts`, com as conversões e a tradução de erros como funções puras e o motivo fixo como constante. A escolha da API fica em `app/agenda-route.tsx`, a configuração e os textos do aviso em `lib/api-config.ts`, o invólucro do `?falhas=1` em `lib/failure-simulation.ts` e o aviso em `components/agenda/ApiModeNotice.tsx`. A interface `AgendaApi`, a API fake e o `AgendaScreen` não mudaram. Os testes usam um `fetch` falso, sem rede e sem servidor: `__tests__/http-api-read.test.ts`, `__tests__/http-api-changes.test.ts`, `__tests__/http-api-errors.test.ts`, `__tests__/api-config.test.ts` e `__tests__/agenda-api-mode.test.tsx`, que também rodam no `npm run test:tz`.

### Vercel

A versão publicada continua com a API fake (D-89). O projeto da Vercel não tem `NEXT_PUBLIC_API_URL`, e o backend e o banco não são publicados. Publicar pediria hospedar a API e o Postgres. Sem login, a agenda publicada ficaria aberta para qualquer um gravar e apagar dados.

### O que ficou de fora da integração

- **Publicar o backend** e o banco (D-89).
- **Teste de ponta a ponta** com front, API e banco no Playwright (R-T12, CA-421) e o **job de CI** que o rodaria (R-T13): cortados por prioridade, os primeiros da ordem de corte. A integração fica coberta pelos testes com `fetch` falso, e o backend testa as rotas dele com banco (`npm run test:api`).
- **Disponibilidade da API nos modais**, para oferecer só os horários livres de cada profissional (D-84). Por enquanto, um horário que só a API recusa volta com "Revisar".
- **Campo de motivo** no diálogo de cancelar (D-86).
- **"Tentar de novo" para os profissionais:** o botão busca só as consultas. Se a carga dos profissionais falhar, o filtro fica vazio e "Nova consulta" fica desligado até recarregar (ponto em aberto das tarefas).
- Encaixe pela tela (`override`), serviços além da Consulta de 30 minutos, escolher a duração, telefone do paciente, login, cadastro pela tela, mais de uma clínica e atualização em tempo real entre abas.

## Arquitetura

Front, dentro de `apps/web/`:

```
app/              página, providers (TanStack Query) e ligação com a URL
components/agenda tela: semana, faixa de dias, filtros, lista, linha da consulta
components/menu   menu ⋯: hook, navegação, posição e componente
hooks/            consultas e ações com TanStack Query, debounce da busca, atalhos
lib/              regras e utilitários puros, sem React
data/             gerador de consultas fictícias (seed)
__tests__/, e2e/  testes
```

- **Regras em `lib/`:** funções puras que recebem `now` como parâmetro (`appointment-rules`, `week`, `holidays`, `filters`, `url-state`, `agenda-view`, `appointment-slot`, `reschedule`, `new-appointment`, `clinic-hours`, `action-feedback`, `keyboard-shortcuts`, `month-view`, `drag-target`, `drag-gesture`, `schedule-layout`). Componentes só leem o resultado.
- **Relógio injetado:** `lib/clock.ts` é o único lugar com `new Date()` sem argumento; o resto recebe o relógio ou o `now`. A página lê o `now` ao abrir, e o menu recalcula as ações com o `now` de quando abre.
- **Fuso:** datas mostradas, dias e semanas usam sempre `America/Sao_Paulo`, via `Intl.DateTimeFormat` nativo (`lib/clinic-time.ts`), sem biblioteca de datas. Comparações de "já passou" usam instantes absolutos, então o fuso do navegador não interfere.
- **API fake:** a interface `AgendaApi` (`lib/api.ts`) tem `listProfessionals`, `listAppointments(semana)`, `applyAppointmentAction` (remarcar recebe `{ start }`), `undoCancellation(id, now)` e `createAppointment(input, now)`, os dois opcionais na interface (sem eles, a tela não oferece o "Desfazer" nem o botão "Nova consulta"); a fake anota o status de antes de cada cancelamento que aplica e recusa desfazer sem anotação. A implementação fake simula latência (400 ms na página), falha configurável (`failOnlyOnChanges` faz só as alterações falharem) e revalida a regra, inclusive o horário e o conflito da remarcação com `validateReschedule` (`lib/reschedule.ts`) e da nova consulta com `validateNewAppointment` (`lib/new-appointment.ts`), mesmo em semanas que a tela nunca abriu. A página usa `createDefaultApi(0)` ou `createDefaultApi(0.2)` com `?falhas=1`.
- **Atualização otimista:** `hooks/useAppointmentAction.ts` confere a regra com o `now` do clique, grava a versão nova no cache da semana antes da resposta e, se a API falhar, devolve só aquela consulta à versão de antes. Remarcar faz o mesmo nas duas semanas, a de origem e a de destino (D-60). A nova consulta entra no cache com um id provisório e sai dele se a API falhar. Só o desfazer espera a resposta. A tela consome tudo via TanStack Query, com uma chave de cache por semana. O adaptador HTTP (`lib/http-api.ts`) implementa a mesma interface sobre o backend de `apps/api/`, e a página escolhe um ou outro em `app/agenda-route.tsx` (D-80, ver [Ligar o front à API](#ligar-o-front-à-api)).
- **Dados:** só fictícios, gerados em volta de hoje (semana anterior, atual e seguinte).

## Testes

- **Unidade (Vitest):** tabela D-07 completa com `it.each`, fronteiras de "já passou", `applyAction`, sugestão de remarcar, semana e virada de ano, feriados, filtros e busca, contagem da faixa, leitura e escrita da URL, posição do menu, seed e API fake. Nenhum teste depende do fuso do processo: a suíte passa igual com `TZ=Asia/Tokyo` e `TZ=America/New_York`.
- **Integração (Vitest + Testing Library):** a tela com API fake e `now` fixo (carregando, vazio, erro, filtros, URL), o menu (ARIA, teclado, foco, itens desabilitados), as ações aplicadas (lista, contagem, foco e avisos), os diálogos de cancelar e remarcar, a atualização otimista com volta atrás, a nova consulta (modal, validação, criação otimista, "Ver consulta" e "Revisar"), a visão do mês (grade, contagens, teclado, atalhos, carregando, erro numa semana e mudanças da semana refletidas no mês), a grade de horários (colunas, blocos, trilhas, estados, menu no bloco, foco e arraste para dia e horário) e o aviso de simulação de falha. O `<dialog>` do jsdom é um stub (`__tests__/helpers/dialog-stub.ts`); a API dos testes segura cada resposta até o teste liberar ou derrubar, sem depender de relógio nem de sorte.
- **E2E (Playwright, Chromium):** abertura da página, fluxo do menu, fluxo inteiro só com teclado (`e2e/teclado.spec.ts`), cancelar e remarcar só com teclado (foco preso no diálogo), axe sem violações sérias ou críticas (`e2e/acessibilidade.spec.ts`), simulação de falha pela URL, o layout no celular (rolagem horizontal, faixa de dias, alvos de 44 px, corte de 760 px), a visão do mês (só teclado, histórico, URL, calendário e cabeçalho compacto no celular e axe, `e2e/visao-mes.spec.ts`) o arrastar e soltar (mouse, toque, rolagem automática e axe durante o arraste, `e2e/arrastar.spec.ts`) e a grade de horários (arraste com o mouse, estrutura, anúncio e axe em `e2e/grade-arrastar.spec.ts`; no celular, um dia por vez a 320 e 375 px, busca e vazio do dia, Voltar, corte de 760 px e arraste por toque e mouse só dentro do dia em `e2e/grade-celular.spec.ts`). O relógio do navegador é fixado em `e2e/fixtures.ts` (segunda 14/12/2026, 07:00 em São Paulo) com `page.clock.install`, para o resultado não depender do dia em que o teste roda.

No total são 1660 testes de unidade e integração (Vitest) e 194 testes E2E em 15 arquivos (Playwright). Os extras têm os seus em `__tests__/agenda-remarcar-nao-compareceu.test.tsx`, `__tests__/agenda-desfazer.test.tsx`, `__tests__/undo-cancellation.test.ts`, `__tests__/keyboard-shortcuts.test.ts`, `__tests__/agenda-atalhos.test.tsx`, `__tests__/new-appointment.test.ts`, `__tests__/new-appointment-api.test.ts`, `__tests__/agenda-nova-consulta.test.tsx`, `__tests__/month-view.test.ts`, `__tests__/month-url.test.ts`, `__tests__/agenda-visao-mes.test.tsx`, `e2e/extras.spec.ts`, `e2e/atalhos.spec.ts`, `e2e/nova-consulta.spec.ts`, `e2e/visao-mes.spec.ts`, e o arrastar e soltar em `__tests__/drag-target.test.ts`, `__tests__/drag-gesture.test.ts`, `__tests__/agenda-arrastar.test.tsx` e `e2e/arrastar.spec.ts` (mouse, toque e rolagem automática). O front ligado à API tem os seus em `__tests__/http-api-read.test.ts`, `__tests__/http-api-changes.test.ts`, `__tests__/http-api-errors.test.ts`, `__tests__/api-config.test.ts` e `__tests__/agenda-api-mode.test.tsx`, todos com `fetch` falso. Não há E2E com a API no ar (R-T12 cortada). A grade de horários tem os seus em `__tests__/time-grid-url.test.ts`, `__tests__/time-grid-layout.test.ts`, `__tests__/time-grid-texts.test.ts`, `__tests__/time-grid-target.test.ts`, `__tests__/time-grid-use-is-desktop.test.ts`, `__tests__/agenda-time-grid.test.tsx`, `__tests__/agenda-time-grid-menu.test.tsx`, `__tests__/agenda-time-grid-drag.test.tsx`, `e2e/grade-arrastar.spec.ts` e `e2e/grade-celular.spec.ts`.

## Design

O protótipo foi feito no Figma Make e serviu de referência para a tela, o menu, os diálogos e o celular.

Protótipo no Figma Make: [Analu · Agenda com dropdown](https://www.figma.com/make/hNctbujaYZG6prNgVtYLQ6/Analu-%C2%B7-Agenda-com-dropdown--Desafio-T%C3%A9cnico-)

![Protótipo de desktop: barra lateral à esquerda, título "Agenda da semana" com os botões de semana anterior, Hoje e próxima, faixa de 7 dias com a quantidade de consultas, filtros de profissional, status e busca, e a lista de consultas do dia com pílula de status e botão ⋯ em cada linha.](docs/design/prototipo/preview-desktop.png)

- Imagens do protótipo em [`docs/design/prototipo/`](docs/design/prototipo/) (desktop e celular).
- Specs escritas a partir dele, usadas na implementação: [`docs/design/`](docs/design/) (`identidade.md`, `agenda.md`, `menu-acoes.md`, `dialogos.md`, `celular.md` e, para os extras, `aviso-com-acao.md`, `visao-do-mes.md`, `arrastar.md` e `grade-de-horarios.md`). Onde a tela final diverge do protótipo, a decisão está em `docs/decisoes.md` ou na lista "Decisões tomadas na implementação da fase 5".

## Dados fictícios

Todos os nomes de pacientes, profissionais e da clínica, e todos os demais dados do seed (`data/seed.ts`), são inventados. Não há dado de nenhuma pessoa ou clínica real. As consultas são geradas em volta de hoje (semana anterior, atual e seguinte), nunca em domingo nem em feriado (D-59), com pelo menos 2 profissionais e 30 consultas (`__tests__/seed.test.ts`, que confere cada dia de 2026 e 2027 como data de referência).

## O que ficou de fora e por quê

O foco foi o que o desafio avalia: o menu, as regras e os testes. Ficaram de fora:

- **Backend na versão publicada:** na Vercel, e sempre que `NEXT_PUBLIC_API_URL` não está definida, a API é fake, em memória (`lib/api.ts`), e as mudanças (inclusive as consultas criadas) se perdem ao recarregar. O enunciado aceita API fake. Na máquina, a agenda já pode usar o backend de `apps/api/`, com Postgres, pela mesma interface `AgendaApi` (ver [Ligar o front à API](#ligar-o-front-à-api)). O backend não é publicado (D-89).
- **Integração com a API:** o teste de ponta a ponta com front, API e banco e o job de CI dele foram cortados por prioridade, e o que mais ficou de fora está em [O que ficou de fora da integração](#o-que-ficou-de-fora-da-integração).
- **Grade de horários:** almoço e expediente por profissional não aparecem na grade (D-77); o resto que ficou de fora está em [Grade de horários](#grade-de-horários).
- **Login:** não há usuários nem permissões; qualquer um que abre a página age como a recepção.
- **Cadastro de paciente:** não há cadastro nem tela para editar pacientes. Na nova consulta o nome do paciente é digitado (texto livre, sem lista nem sugestões, D-43); os demais vêm do seed.

## Uso de IA

O projeto foi feito com apoio do Claude Code, organizado como um time de subagentes definidos em `.claude/agents/` e explicados em [`docs/agentes.md`](docs/agentes.md): product-manager, planejador-tasks, designer, testes, engenheiro e qa-pr. Fluxo de cada funcionalidade:

```
PM (história e decisões) → planejador (tarefas) → designer (spec, se visual)
  → testes (teste falhando) → engenheiro (teste passa) → QA (revisão da branch)
```

Histórias em `docs/historias/`, specs visuais em `docs/design/`, decisões em `docs/decisoes.md`. Nenhum agente faz push; a decisão final é humana. As decisões de produto passam por revisão humana: D-01 a D-03 e D-12 estão aprovadas, a D-07 sai direto da regra do enunciado, as D-04 a D-60 foram revistas e aprovadas em 2026-12-22 as D-61 a D-67 (arrastar e soltar) em 2026-12-23 e as D-68 a D-78 e D-80 a D-90 (grade de horários e front ligado à API) em 2026-12-25, como está em [`docs/decisoes.md`](docs/decisoes.md).

## Próximos passos

- **Faixa de dias entre 760 e 1000 px:** decidir se vale mudar o CA-150 para manter a faixa rolável nessa largura.
- **Ponta a ponta com a API no ar** (R-T12 e R-T13): teste no Playwright com Postgres, API e front, e um job de CI para ele.

## Checklist de envio

Para conferir antes de enviar:

- [ ] CI verde na `main` (lint, formatação, tipos, testes em 3 fusos, build e E2E).
- [ ] Repositório público ou compartilhado com o avaliador.
- [x] Versão publicada na Vercel, com o link no começo deste README.
- [x] Link do protótipo no Figma Make na seção [Design](#design), aberto para qualquer pessoa com o link.
- [x] Decisões D-01 a D-90 em `docs/decisoes.md` revistas e aprovadas (não existe D-79).
