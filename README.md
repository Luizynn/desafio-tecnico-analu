# Agenda com dropdown (Analu)

Agenda semanal de uma clínica fictícia, com filtros guardados na URL e um menu de ações (⋯) por consulta feito do zero, acessível por teclado e leitor de tela.

## Como rodar

Requer Node 24.

```bash
npm install
npm run dev            # http://localhost:3000
```

Verificações:

```bash
npm test                          # unidade e integração (Vitest)
npx playwright install chromium   # uma vez, antes do primeiro E2E
npm run test:e2e                  # E2E (Playwright; sobe o `npm run dev` sozinho)
npm run lint
npm run format:check
npm run build
```

A CI (`.github/workflows`) roda lint, formatação, testes e E2E em cada PR.

## O que foi feito

- **Fase 2, regras:** quais ações valem para cada consulta, aplicação da ação, semana, feriados e data sugerida para remarcar, tudo como funções puras em `lib/`.
- **Fase 3, tela:** semana com navegação (Anterior, Hoje, Próxima), faixa de 7 dias com contagem, lista do dia, filtros de profissional e status, busca por paciente, estados de carregando, vazio e erro. Semana, dia e filtros ficam na URL.
- **Fase 4, menu:** menu ⋯ no padrão Menu Button do WAI-ARIA, sem biblioteca, com itens desabilitados e motivo visível, posição que não corta na borda da tela e ações que mudam o status de verdade (via API fake).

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

Todas em [`docs/decisoes.md`](docs/decisoes.md), com motivo e impacto em código e testes. "Pendente" = pendente de aval da Camila (vale como padrão até lá).

| #    | Decisão                                                                                           | Situação |
| ---- | ------------------------------------------------------------------------------------------------- | -------- |
| D-01 | "Já passou" usa o início da consulta, comparado como instante absoluto                            | Aprovada |
| D-02 | Remarcar volta o status para Aguardando confirmação                                               | Aprovada |
| D-03 | Não compareceu ainda pode ser remarcada ou cancelada                                              | Aprovada |
| D-04 | Começar exatamente agora conta como "já passou" (`<=`)                                            | Pendente |
| D-05 | Semana de segunda a domingo, no fuso de São Paulo                                                 | Pendente |
| D-06 | Confirmada que já passou pode ser remarcada, sem tratamento especial                              | Pendente |
| D-07 | Tabela de ações por status e passado/futuro (oráculo dos testes)                                  | Derivada |
| D-08 | Status resultante de cada ação e revalidação com o `now` do clique                                | Pendente |
| D-09 | Nova data de remarcação precisa estar no futuro; sugestão de mesma hora 7 dias depois             | Pendente |
| D-10 | O mock só gera consultas futuras Aguardando, Confirmadas ou Canceladas                            | Pendente |
| D-11 | Data inválida nunca derruba a tela: ações desabilitadas, `ok: false` sem exceção                  | Pendente |
| D-12 | Domingos e feriados nacionais fechados; a sugestão de remarcar pula esses dias                    | Aprovada |
| D-13 | Contagem da faixa: filtra por profissional, ignora canceladas, status e busca                     | Pendente |
| D-14 | Estado na URL: padrões, validação silenciosa e histórico                                          | Pendente |
| D-15 | Lista ordenada por início, paciente e id; canceladas aparecem riscadas                            | Pendente |
| D-16 | Busca em qualquer parte do nome, sem diferenciar maiúscula e acento                               | Pendente |
| D-17 | Remarcar aplica a data sugerida direto, sem modal, e avisa a nova data                            | Pendente |
| D-18 | Cancelar não pede confirmação nesta fase                                                          | Pendente |
| D-19 | Depois da ação: lista e contagem na hora, foco previsível, aviso em `role="status"`               | Pendente |
| D-20 | Sem atualização otimista; falha ao salvar mostra `role="alert"` e não muda nada                   | Pendente |
| D-21 | Detalhes de teclado e foco: pular desabilitados, tudo desabilitado ainda navegável, sem typeahead | Pendente |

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

## Estado na URL

A URL é a fonte da verdade da tela (D-14). Parâmetros:

| Parâmetro | Valor                                                                     | Padrão                                      |
| --------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| `semana`  | `YYYY-MM-DD`; qualquer dia vira a segunda dele                            | Semana de hoje em São Paulo                 |
| `dia`     | `YYYY-MM-DD` dentro da semana                                             | Hoje, se estiver na semana; senão a segunda |
| `prof`    | Id de profissional (`prof-1`, `prof-2`, ...)                              | Todos                                       |
| `status`  | `awaiting_confirmation`, `confirmed`, `completed`, `cancelled`, `no_show` | Todos                                       |
| `q`       | Texto da busca por paciente                                               | Vazio                                       |

Exemplo: `/?semana=2026-12-14&dia=2026-12-16&prof=prof-1&status=confirmed&q=ana`

Valor inválido cai no padrão sem erro. `prof`, `status` e `q` só aparecem quando diferentes do padrão. Trocar semana, dia ou filtro cria entrada no histórico (Voltar desfaz um passo); digitar na busca substitui a entrada atual. Leitura e escrita são funções puras em `lib/url-state.ts` (`parseAgendaParams`, `toAgendaSearch`, `changeWeek`); `app/agenda-route.tsx` liga essas funções ao router do Next.

## Arquitetura

```
app/              página, providers (TanStack Query) e ligação com a URL
components/agenda tela: semana, faixa de dias, filtros, lista, linha da consulta
components/menu   menu ⋯: hook, navegação, posição e componente
hooks/            consultas e ações com TanStack Query, debounce da busca
lib/              regras e utilitários puros, sem React
data/             gerador de consultas fictícias (seed)
docs/             histórias, decisões, specs de design, time de agentes
__tests__/, e2e/  testes
```

- **Regras em `lib/`:** funções puras que recebem `now` como parâmetro (`appointment-rules`, `week`, `holidays`, `filters`, `url-state`, `agenda-view`). Componentes só leem o resultado.
- **Relógio injetado:** `lib/clock.ts` é o único lugar com `new Date()` sem argumento; o resto recebe o relógio ou o `now`. A página lê o `now` ao abrir, e o menu recalcula as ações com o `now` de quando abre.
- **Fuso:** datas mostradas, dias e semanas usam sempre `America/Sao_Paulo`, via `Intl.DateTimeFormat` nativo (`lib/clinic-time.ts`), sem biblioteca de datas. Comparações de "já passou" usam instantes absolutos, então o fuso do navegador não interfere.
- **API fake:** a interface `AgendaApi` (`lib/api.ts`) tem `listProfessionals`, `listAppointments(semana)` e `applyAppointmentAction`. A implementação fake simula latência (400 ms na página), falha configurável e revalida a regra. A tela consome tudo via TanStack Query, com uma chave de cache por semana. Trocar por um backend real é implementar a mesma interface.
- **Dados:** só fictícios, gerados em volta de hoje (semana anterior, atual e seguinte).

## Testes

- **Unidade (Vitest):** tabela D-07 completa com `it.each`, fronteiras de "já passou", `applyAction`, sugestão de remarcar, semana e virada de ano, feriados, filtros e busca, contagem da faixa, leitura e escrita da URL, posição do menu, seed e API fake. Nenhum teste depende do fuso do processo: a suíte passa igual com `TZ=Asia/Tokyo` e `TZ=America/New_York`.
- **Integração (Vitest + Testing Library):** a tela com API fake e `now` fixo (carregando, vazio, erro, filtros, URL), o menu (ARIA, teclado, foco, itens desabilitados) e as ações aplicadas (lista, contagem, foco e avisos depois da ação; falha ao salvar).
- **E2E (Playwright, Chromium):** abertura da página e fluxo do menu no navegador real. O relógio do navegador é fixado em `e2e/fixtures.ts` (segunda 14/12/2026, 07:00 em São Paulo) com `page.clock.install`, para o resultado não depender do dia em que o teste roda.

## Como foi feito

O trabalho foi feito com um time de subagentes do Claude Code, definidos em `.claude/agents/` e explicados em [`docs/agentes.md`](docs/agentes.md): product-manager, planejador-tasks, designer, testes, engenheiro e qa-pr. Fluxo de cada funcionalidade:

```
PM (história e decisões) → planejador (tarefas) → designer (spec, se visual)
  → testes (teste falhando) → engenheiro (teste passa) → QA (revisão da branch)
```

Histórias em `docs/historias/`, specs visuais em `docs/design/`, decisões em `docs/decisoes.md`. Nenhum agente faz commit ou push; a decisão final é humana.

## Próximos passos

- **Bônus da Fase 5:** confirmação ao cancelar (#22), modal de remarcar com a data sugerida como valor inicial (#23), ajustes para celular (#24), atualização otimista com volta atrás em caso de falha (#25).
- **Extra:** botão "Nova consulta" (#31 a #34).
- **Backend real:** implementar `AgendaApi` sobre um servidor com persistência, mantendo a revalidação da regra no servidor.
