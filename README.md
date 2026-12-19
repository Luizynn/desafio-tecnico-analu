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
- **Fase 5, bônus:**
  - **Confirmação ao cancelar (#22):** "Cancelar" abre um diálogo ("Cancelar a consulta?") com o foco em "Manter consulta"; Esc, "Manter consulta" e clique no fundo não mudam nada e devolvem o foco ao ⋯.
  - **Modal de remarcar (#23):** "Nova data" e "Horário" já vêm com a sugestão (mesma hora 7 dias depois, pulando domingo e feriado). Recusa passado, domingo, feriado (com o nome), horário fora do atendimento (08:00 às 18:00, de 30 em 30 min, conforme a duração), o mesmo horário de agora e conflito com outra consulta do mesmo profissional. A mensagem aparece abaixo do campo, com `aria-invalid` e o foco nele. Remarcar espera a API ("Salvando…" no modal).
  - **Atualização otimista (#25):** Confirmar, Cancelar, Realizada e Não compareceu mudam a pílula, a lista e a contagem na hora, com "Salvando…" na linha. Se a API falhar, só aquela consulta volta e aparece "Não foi possível confirmar. A consulta voltou para Aguardando." (o texto muda com a ação). A simulação de falha liga com [`?falhas=1`](http://localhost:3000/?falhas=1): cerca de 1 em 5 alterações falha de propósito, com um aviso no topo e o link "Desligar simulação".
  - **Celular (#24):** de 320 px a 759 px a página não rola na horizontal (só a faixa de dias), todo controle tem 44×44 px, e menu, diálogo e modal cabem na tela com 8 px de margem, rolando por dentro se preciso. Screenshots em [`docs/screenshots/`](docs/screenshots/) (320, 375 e 414 px, com e sem o menu aberto).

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

| #    | Decisão                                                                                            | Situação                      |
| ---- | -------------------------------------------------------------------------------------------------- | ----------------------------- |
| D-01 | "Já passou" usa o início da consulta, comparado como instante absoluto                             | Aprovada                      |
| D-02 | Remarcar volta o status para Aguardando confirmação                                                | Aprovada                      |
| D-03 | Não compareceu ainda pode ser remarcada ou cancelada                                               | Aprovada                      |
| D-04 | Começar exatamente agora conta como "já passou" (`<=`)                                             | Pendente                      |
| D-05 | Semana de segunda a domingo, no fuso de São Paulo                                                  | Pendente                      |
| D-06 | Confirmada que já passou pode ser remarcada, sem tratamento especial                               | Pendente                      |
| D-07 | Tabela de ações por status e passado/futuro (oráculo dos testes)                                   | Derivada                      |
| D-08 | Status resultante de cada ação e revalidação com o `now` do clique                                 | Pendente                      |
| D-09 | Nova data de remarcação precisa estar no futuro; sugestão de mesma hora 7 dias depois              | Pendente                      |
| D-10 | O mock só gera consultas futuras Aguardando, Confirmadas ou Canceladas                             | Pendente                      |
| D-11 | Data inválida nunca derruba a tela: ações desabilitadas, `ok: false` sem exceção                   | Pendente                      |
| D-12 | Domingos e feriados nacionais fechados; a sugestão de remarcar pula esses dias                     | Aprovada                      |
| D-13 | Contagem da faixa: filtra por profissional, ignora canceladas, status e busca                      | Pendente                      |
| D-14 | Estado na URL: padrões, validação silenciosa e histórico                                           | Pendente                      |
| D-15 | Lista ordenada por início, paciente e id; canceladas aparecem riscadas                             | Pendente                      |
| D-16 | Busca em qualquer parte do nome, sem diferenciar maiúscula e acento                                | Pendente                      |
| D-17 | Remarcar aplica a data sugerida direto, sem modal, e avisa a nova data                             | Substituída pela D-23         |
| D-18 | Cancelar não pede confirmação nesta fase                                                           | Substituída pela D-22         |
| D-19 | Depois da ação: lista e contagem na hora, foco previsível, aviso em `role="status"`                | Pendente                      |
| D-20 | Sem atualização otimista; falha ao salvar mostra `role="alert"` e não muda nada                    | Substituída pelas D-27 a D-29 |
| D-21 | Detalhes de teclado e foco: pular desabilitados, tudo desabilitado ainda navegável, sem typeahead  | Pendente                      |
| D-22 | Cancelar pede confirmação num diálogo, com o foco inicial no botão que não cancela                 | Pendente                      |
| D-23 | Modal de remarcar com data e horário, validação por campo e sem atualização otimista               | Pendente                      |
| D-24 | Horários de 08:00 às 18:00, de 30 em 30 min, conforme a duração; fonte única em `lib/clinic-hours` | Pendente                      |
| D-25 | Remarcar para domingo ou feriado é bloqueado, com o nome do feriado                                | Pendente                      |
| D-26 | Conflito com o mesmo profissional bloqueia a remarcação; encostar não conflita                     | Pendente                      |
| D-27 | Atualização otimista nas ações sem data; a falha desfaz só aquela consulta e não move o foco       | Pendente                      |
| D-28 | Textos de volta atrás: "Não foi possível {verbo}. A consulta voltou para {status}."                | Pendente                      |
| D-29 | Simulação de falha só com `?falhas=1` (20% das alterações), com aviso no topo                      | Pendente                      |
| D-30 | Layout de celular abaixo de 760 px, mínimo de 320 px e alvos de toque de 44 px                     | Pendente                      |

Decisões tomadas na implementação da fase 5, fora das D-xx:

- **Diálogos com `<dialog>` nativo** (`components/agenda/ModalDialog.tsx`, casco comum): `showModal()` deixa o resto da página inerte e trata Esc. O Chrome manda o foco para a barra do navegador depois do último botão, então o Tab dá a volta por código (CA-118). Fechar = desmontar; o foco volta ao ⋯ depois que o diálogo sai da tela (enquanto ele está aberto, a página não aceita foco).
- **Horários de hoje que já passaram** aparecem na lista e são recusados ao salvar (D-24, item 3), em vez de desabilitados como sugeria o spec do designer. Os textos e rótulos seguem a história 04 ("Horário", não "Novo horário").
- **Recusa da API sem campo ao remarcar** (por exemplo, o status mudou com o modal aberto) mostra o motivo da regra no topo do modal, e não o texto genérico de falha.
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

## Estado na URL

A URL é a fonte da verdade da tela (D-14). Parâmetros:

| Parâmetro | Valor                                                                     | Padrão                                      |
| --------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| `semana`  | `YYYY-MM-DD`; qualquer dia vira a segunda dele                            | Semana de hoje em São Paulo                 |
| `dia`     | `YYYY-MM-DD` dentro da semana                                             | Hoje, se estiver na semana; senão a segunda |
| `prof`    | Id de profissional (`prof-1`, `prof-2`, ...)                              | Todos                                       |
| `status`  | `awaiting_confirmation`, `confirmed`, `completed`, `cancelled`, `no_show` | Todos                                       |
| `q`       | Texto da busca por paciente                                               | Vazio                                       |
| `falhas`  | `1` liga a simulação de falha (D-29); outro valor deixa desligada         | Desligada                                   |

Exemplo: `/?semana=2026-12-14&dia=2026-12-16&prof=prof-1&status=confirmed&q=ana`

Valor inválido cai no padrão sem erro. `prof`, `status` e `q` só aparecem quando diferentes do padrão. `falhas` é mantido como veio ao trocar semana, dia ou filtro, então recarregar mantém a simulação. Trocar semana, dia ou filtro cria entrada no histórico (Voltar desfaz um passo); digitar na busca substitui a entrada atual. Leitura e escrita são funções puras em `lib/url-state.ts` (`parseAgendaParams`, `toAgendaSearch`, `changeWeek`); `app/agenda-route.tsx` liga essas funções ao router do Next.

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

- **Regras em `lib/`:** funções puras que recebem `now` como parâmetro (`appointment-rules`, `week`, `holidays`, `filters`, `url-state`, `agenda-view`, `reschedule`, `clinic-hours`, `action-feedback`). Componentes só leem o resultado.
- **Relógio injetado:** `lib/clock.ts` é o único lugar com `new Date()` sem argumento; o resto recebe o relógio ou o `now`. A página lê o `now` ao abrir, e o menu recalcula as ações com o `now` de quando abre.
- **Fuso:** datas mostradas, dias e semanas usam sempre `America/Sao_Paulo`, via `Intl.DateTimeFormat` nativo (`lib/clinic-time.ts`), sem biblioteca de datas. Comparações de "já passou" usam instantes absolutos, então o fuso do navegador não interfere.
- **API fake:** a interface `AgendaApi` (`lib/api.ts`) tem `listProfessionals`, `listAppointments(semana)` e `applyAppointmentAction` (remarcar recebe `{ start }`). A implementação fake simula latência (400 ms na página), falha configurável (`failOnlyOnChanges` faz só as alterações falharem) e revalida a regra, inclusive o horário e o conflito da remarcação com `validateReschedule` (`lib/reschedule.ts`), mesmo em semanas que a tela nunca abriu. A página usa `createDefaultApi(0)` ou `createDefaultApi(0.2)` com `?falhas=1`.
- **Atualização otimista:** `hooks/useAppointmentAction.ts` confere a regra com o `now` do clique, grava a versão nova no cache da semana antes da resposta e, se a API falhar, devolve só aquela consulta à versão de antes. Remarcar espera a resposta. A tela consome tudo via TanStack Query, com uma chave de cache por semana. Trocar por um backend real é implementar a mesma interface.
- **Dados:** só fictícios, gerados em volta de hoje (semana anterior, atual e seguinte).

## Testes

- **Unidade (Vitest):** tabela D-07 completa com `it.each`, fronteiras de "já passou", `applyAction`, sugestão de remarcar, semana e virada de ano, feriados, filtros e busca, contagem da faixa, leitura e escrita da URL, posição do menu, seed e API fake. Nenhum teste depende do fuso do processo: a suíte passa igual com `TZ=Asia/Tokyo` e `TZ=America/New_York`.
- **Integração (Vitest + Testing Library):** a tela com API fake e `now` fixo (carregando, vazio, erro, filtros, URL), o menu (ARIA, teclado, foco, itens desabilitados), as ações aplicadas (lista, contagem, foco e avisos), os diálogos de cancelar e remarcar, a atualização otimista com volta atrás e o aviso de simulação de falha. O `<dialog>` do jsdom é um stub (`__tests__/helpers/dialog-stub.ts`); a API dos testes segura cada resposta até o teste liberar ou derrubar, sem depender de relógio nem de sorte.
- **E2E (Playwright, Chromium):** abertura da página, fluxo do menu, cancelar só com teclado (foco preso no diálogo), simulação de falha pela URL e o layout no celular (rolagem horizontal, faixa de dias, alvos de 44 px, corte de 760 px). O relógio do navegador é fixado em `e2e/fixtures.ts` (segunda 14/12/2026, 07:00 em São Paulo) com `page.clock.install`, para o resultado não depender do dia em que o teste roda.

## Como foi feito

O trabalho foi feito com um time de subagentes do Claude Code, definidos em `.claude/agents/` e explicados em [`docs/agentes.md`](docs/agentes.md): product-manager, planejador-tasks, designer, testes, engenheiro e qa-pr. Fluxo de cada funcionalidade:

```
PM (história e decisões) → planejador (tarefas) → designer (spec, se visual)
  → testes (teste falhando) → engenheiro (teste passa) → QA (revisão da branch)
```

Histórias em `docs/historias/`, specs visuais em `docs/design/`, decisões em `docs/decisoes.md`. Nenhum agente faz commit ou push; a decisão final é humana.

## Próximos passos

- **Aval da Camila** nas decisões D-22 a D-30 (ver pendências da história 04), principalmente o texto da volta atrás sem o nome do paciente (D-28) e a simulação de falha desligada por padrão (D-29).
- **Faixa de dias entre 760 e 1000 px:** decidir se vale mudar o CA-150 para manter a faixa rolável nessa largura.
- **Extra:** botão "Nova consulta" (#31 a #34).
- **Backend real:** implementar `AgendaApi` sobre um servidor com persistência, mantendo a revalidação da regra no servidor.
