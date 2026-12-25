# Aviso de modo API

Documenta o aviso já implementado.

- **Tarefa:** R-T3 de `docs/tasks/08-api-real.md` (CA-402, CA-403, CA-408 e CA-419).
- **Decisões:** D-81 (aviso), D-80 (escolha da API), D-83, item 4 (relógio), D-29, item 3 (aviso da simulação de falhas).
- **Código:** `components/agenda/ApiModeNotice.tsx`, `lib/api-config.ts` (`apiNoticeText`, `clockDriftNotice`), `app/agenda-route.tsx`.
- **Tokens:** só os que já existem. Nada novo.

## Onde fica

No topo do conteúdo principal, antes do título da agenda. É desenhado pela rota, antes do `AgendaScreen`.

Com `?falhas=1`, os dois avisos aparecem. Primeiro o de modo, depois o de simulação de falhas, depois o título. O espaço entre eles é de 16px.

Não é flutuante. Não fecha e não some por tempo. Fica enquanto a condição valer.

No modo fake sem endereço, nada é desenhado.

## Anatomia

```
┌──────────────────────────────────────────────────────────────┐  aviso de modo (amber)
│ Dados da API em http://localhost:3001. As mudanças ficam     │
│ salvas no banco.                                             │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐  falhas (só com ?falhas=1)
│ Simulação de falhas ligada: ... Desligar simulação           │
└──────────────────────────────────────────────────────────────┘
  Painel · Agenda
  Agenda da semana
```

Uma caixa com um único parágrafo (`<p>`). Sem ícone, sem título, sem link e sem botão.

## Textos

| Quando                                  | Texto                                                                                                |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Modo API                                | Dados da API em {endereço}. As mudanças ficam salvas no banco.                                       |
| Endereço inválido (modo fake)           | Endereço da API inválido ({valor}). A agenda usa os dados de exemplo.                                |
| Clínica fora do fuso de São Paulo       | A clínica da API está no fuso {fuso}. A agenda só funciona no fuso de São Paulo.                     |
| Relógios com mais de 5 min de diferença | O relógio da API está em {dia}, {data}, {hora}, diferente do seu. Algumas ações podem ser recusadas. |

- `{endereço}`: a URL configurada, sem espaços nas pontas e sem barra final.
- `{valor}`: o valor recusado, sem espaços nas pontas.
- `{fuso}`: como a API devolve, por exemplo `America/Manaus`.
- `{dia}, {data}, {hora}`: relógio da API na hora de São Paulo, por exemplo "sex, 26 fev, 09:00".

### Como se combinam

Tudo vai no mesmo parágrafo, separado por um espaço. A ordem é fixa.

1. Frase do modo API.
2. Frase do fuso, se couber.
3. Frase do relógio, se couber.

As frases 2 e 3 são independentes. Podem aparecer juntas.

O texto de endereço inválido aparece sozinho. Nesse caso a agenda usa a fake e não há fuso nem relógio para comparar.

A diferença de relógio vale para os dois lados. Com 5 minutos ou menos, a frase não aparece. A tela nunca troca o próprio relógio pelo da API.

Exemplo com as três frases:

> Dados da API em http://localhost:3001. As mudanças ficam salvas no banco. A clínica da API está no fuso America/Manaus. A agenda só funciona no fuso de São Paulo. O relógio da API está em sex, 26 fev, 09:00, diferente do seu. Algumas ações podem ser recusadas.

## Estados

| Estado                            | O que aparece                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| Padrão                            | A frase do modo API.                                                                           |
| Carregando a clínica              | Só a frase do modo API. As outras entram quando a resposta chega. Sem spinner e sem esqueleto. |
| Erro ao ler a clínica             | Só a frase do modo API. O erro aparece no bloco de erro da agenda.                             |
| Clínica em outro fuso             | Modo API e fuso. A agenda mostra o bloco de erro, com "Tentar de novo".                        |
| Endereço inválido                 | O texto de endereço inválido.                                                                  |
| Vazio (modo fake sem endereço)    | Nada. Nenhum elemento e nenhum espaço.                                                         |
| Hover, foco, ativo e desabilitado | Não existem. O aviso não é interativo.                                                         |

## Medidas e tokens

É o mesmo estilo âmbar do aviso de falhas. A única classe a mais é `wrap-anywhere`.

```
mb-4 rounded-control border border-amber-line bg-amber-soft px-3.5 py-2 text-amber wrap-anywhere
```

| Parte      | Classe              | Valor               |
| ---------- | ------------------- | ------------------- |
| Fundo      | `bg-amber-soft`     | `#FDF3E1`           |
| Borda      | `border-amber-line` | 1px `#F3DDB4`       |
| Texto      | `text-amber`        | `#A15C07`           |
| Raio       | `rounded-control`   | 8px                 |
| Respiro    | `px-3.5 py-2`       | 14px e 8px          |
| Margem     | `mb-4`              | 16px abaixo         |
| Tipografia | herdada (`body`)    | 14px, linha de 20px |
| Largura    | do conteúdo         | segue o `<main>`    |

## Responsivo

- O layout é o mesmo em todas as larguras. O texto quebra em quantas linhas precisar.
- A 320px não há rolagem horizontal. `wrap-anywhere` deixa um endereço, valor ou fuso longo quebrar no meio quando não cabe na linha.
- O endereço aparece inteiro. Não usar reticências nem `truncate`.
- Não há alvo de toque.

## Acessibilidade

- Contraste: `amber` sobre `amber-soft` tem 4,71:1 (AA para texto, mínimo 4,5:1). A borda é só decoração.
- O sentido está todo no texto. A cor não é a única pista.
- Não é região viva: sem `role="status"`, `role="alert"` ou `aria-live`. Os anúncios da agenda não mudam.
- Sem link, sem botão e sem `tabindex`: não é parada de Tab. A ordem do Tab não muda.
- O leitor de tela lê o aviso na ordem do documento, antes do título.
