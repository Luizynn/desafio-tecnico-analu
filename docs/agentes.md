# Time de agentes

Este projeto usa seis subagentes do Claude Code, definidos em `.claude/agents/`. Cada um é um arquivo Markdown com duas partes:

- **Cabeçalho (frontmatter)**: `name` (como chamar), `description` (quando o Claude principal deve usar esse agente; é o campo mais importante, porque é por ele que o Claude decide delegar), `tools` (o que o agente pode fazer) e `model` (qual modelo roda).
- **Corpo**: o "prompt de sistema" do agente, ou seja, quem ele é, o que faz, o que não faz e como responde.

Cada subagente roda com um contexto próprio, separado da conversa principal. Ele recebe só a tarefa que você ou o Claude principal passaram, faz o trabalho e devolve um resumo. Isso mantém a conversa principal limpa e força cada papel a ficar no seu quadrado.

## Os seis papéis

| Agente             | Papel                                                          | Pode editar                       | Modelo |
| ------------------ | -------------------------------------------------------------- | --------------------------------- | ------ |
| `product-manager`  | História, critérios de aceite, decisões de borda, prioridade   | Só `docs/` (história e decisões)  | opus   |
| `planejador-tasks` | Quebra a história em tarefas do tamanho de um commit, com dono | Só `docs/tasks/`                  | sonnet |
| `designer`         | Spec visual e de acessibilidade, revisão da tela               | `docs/design/` e classes Tailwind | sonnet |
| `testes`           | Escreve testes que falham antes do código (TDD)                | Só `__tests__/` e `e2e/`          | sonnet |
| `engenheiro`       | Implementa uma tarefa por vez até os testes passarem           | Código de produção                | opus   |
| `qa-pr`            | Revisa a branch antes do PR, roda tudo, dá parecer             | Nada (só lê e roda comandos)      | opus   |

Por que PM e tarefas são separados: o PM responde "o quê e por quê" (critério de aceite, regra de negócio). O planejador responde "em que ordem e em quais commits". Separar evita que decisões de produto se percam no meio de detalhes técnicos, e deixa o histórico de commits do jeito que o desafio avalia.

Por que `tools` diferentes: limitar ferramentas é a forma de garantir os limites de cada papel. O `qa-pr` não tem `Edit` nem `Write`, então não consegue "consertar" o que deveria só apontar. PM e planejador não têm `Bash`, então não rodam nada.

Por que modelos diferentes: `opus` nos papéis que exigem mais julgamento (decidir regra, escrever o menu acessível, revisar), `sonnet` nos mais mecânicos, que ficam mais rápidos e baratos.

## O fluxo de uma funcionalidade

```
product-manager  →  planejador-tasks  →  designer (se for visual)
        →  para cada tarefa: testes (teste falhando)  →  engenheiro (teste passa)
        →  qa-pr  →  você decide commit, push e PR
```

Os artefatos ficam no repositório, então cada agente lê o que o anterior escreveu:

- `docs/historias/` e `docs/decisoes.md` (PM)
- `docs/tasks/` (planejador)
- `docs/design/` (designer)

## Como usar

Na conversa com o Claude Code, dentro do repositório:

- **Chamar pelo nome**: "use o agente product-manager para escrever a história do menu de ações".
- **Mencionar com @**: digite `@` e escolha o agente na lista.
- **Deixar o Claude decidir**: se o pedido combina com a `description`, ele delega sozinho (por exemplo, "revise a branch antes do PR" tende a chamar o `qa-pr`).
- **Ver e editar**: o comando `/agents` lista, cria e edita agentes.

Exemplo de rodada completa para a etapa do menu:

1. "product-manager: escreva a história do menu de ações ⋯ a partir do enunciado."
2. "planejador-tasks: quebre a história 03 em tarefas."
3. "designer: escreva o spec do menu ⋯ e dos estados desabilitados."
4. "testes: faça a T1." → "engenheiro: faça a T2." (repita por tarefa)
5. "qa-pr: revise a branch contra main."

Nenhum agente faz commit, push ou abre PR. Eles sugerem a mensagem de commit e a decisão fica com você.

## Ajustando

Os agentes são só texto. Se um deles errar sempre do mesmo jeito, adicione uma linha em "O que você não faz" ou em "Regras do projeto" do arquivo dele. Quando o protótipo do Figma estiver pronto, crie `docs/design/identidade.md` com cores, fontes e espaçamentos para o `designer` usar.
