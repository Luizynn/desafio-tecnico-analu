# Aviso com ação (extras)

- **Issues:** #44 a #46 (Remarcar depois de "Não compareceu"). Reaproveitado por #38 a #40 ("Desfazer").
- **Decisões:** D-19 (vida útil do aviso), D-27 (otimista), D-30 (celular), D-31 a D-33.
- **Referências:** `docs/design/identidade.md` (tokens e contraste), `docs/design/dialogos.md` (modal de remarcar), `components/agenda/AgendaScreen.tsx` (região `role="status"` de hoje), `components/agenda/styles.ts` (`secondaryButtonClass`), `lib/action-feedback.ts` (`actionSuccessMessage`).
- **Tokens:** só os que já existem. Nada novo.

## Onde fica

No mesmo lugar do aviso de sucesso de hoje: entre os filtros e o card do dia, na largura do conteúdo. Não é toast flutuante: não cobre a lista, não muda de posição e não precisa de `z-index`. O aviso de falha (`role="alert"`) continua separado e nunca tem botão.

## Anatomia

```
┌──────────────────────────────────────────────────────────────┐ caixa (green)
│ Consulta de Márcia Conceição marcada como não compareceu.  [ Remarcar ] │
└──────────────────────────────────────────────────────────────┘
  └─ texto: dentro da região role="status"   └─ ações: fora da região, mesma caixa
```

Com "Desfazer" (seção 2 da história 05), as ações ficam lado a lado, nesta ordem: `[ Remarcar ] [ Desfazer ]`. No máximo duas.

## Estrutura (acessibilidade)

- A caixa é um contêiner **sempre montado**, sem estilo quando não há aviso (igual à região de hoje, para o leitor de tela anunciar a primeira mensagem).
- Dentro dela, a região `role="status"` também sempre montada, **só com o texto**. A `key` nova por aviso continua (anuncia texto repetido).
- As ações vêm logo depois da região, fora dela, só quando o aviso tem ação. Assim o leitor de tela anuncia só a frase, como hoje (D-32, item 4).
- Ordem do DOM e do Tab: texto, "Remarcar", "Desfazer". Fica depois da busca e antes do card do dia (D-32, item 2).

## Textos

| Lugar                 | Texto                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------- |
| Mensagem              | Consulta de {paciente} marcada como não compareceu. (já existe)                       |
| Botão, texto visível  | Remarcar                                                                              |
| Botão, nome acessível | Remarcar consulta de {paciente} (`aria-label`; começa pelo texto visível, WCAG 2.5.3) |

Sem ícone. Sem botão de fechar (o aviso some sozinho nas condições da D-19; um "×" seria mais um alvo de toque sem ganho).

## Medidas e classes

```
caixa:   flex flex-col items-start gap-2 rounded-control border border-green-line bg-green-soft px-3.5 py-2.5 text-green
         desktop:flex-row desktop:items-center desktop:justify-between desktop:gap-4
texto:   text-body (o p de hoje, sem a borda e o fundo, que passam para a caixa)
ações:   flex shrink-0 flex-wrap gap-2
botão:   secondaryButtonClass (bg-card, border-line, h-touch no celular, desktop:h-button)
```

- Celular (< 760px): texto em cima, quebrando linha à vontade; botões embaixo, alinhados à esquerda, largura do próprio texto, altura 44px (`h-touch`). Nada rola na horizontal a 320px (D-30).
- Desktop: texto à esquerda, botões à direita, centralizados na vertical; com texto longo, o texto quebra e os botões não encolhem (`shrink-0`).
- Sem animação de entrada. Sem fade de saída.

## Contraste

| Par                                   | Razão                                             |
| ------------------------------------- | ------------------------------------------------- |
| `green` sobre `green-soft` (texto)    | 4,80:1                                            |
| `ink` sobre `card` (texto do botão)   | 16,95:1                                           |
| anel de foco `ink` sobre `green-soft` | acima de 3:1 (anel global, `outline-offset: 2px`) |

O botão se identifica pelo texto e pelo fundo `card` sobre `green-soft`; a borda `line` é só decoração.

## Estados do botão

| Estado       | Visual e comportamento                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Padrão       | `secondaryButtonClass`.                                                                                                                                                                                                  |
| Hover        | `hover:bg-line-2` (já na classe).                                                                                                                                                                                        |
| Foco         | Anel global `:focus-visible`. Não remover o outline.                                                                                                                                                                     |
| Ativo        | Clique, Enter ou Espaço abrem o modal de remarcar (foco em "Nova data").                                                                                                                                                 |
| Indisponível | A consulta está salvando outra ação ou sumiu do cache (D-31, item 5; D-33): `aria-disabled="true"`, `cursor-not-allowed`, continua focável e não faz nada. O texto não muda; o motivo já aparece na linha ("Salvando…"). |
| Carregando   | Não existe no botão: o "Salvando…" da remarcação fica no modal (D-23).                                                                                                                                                   |

## Ciclo de vida

| Momento                                            | Aviso e botão                                                                    |
| -------------------------------------------------- | -------------------------------------------------------------------------------- |
| Escolheu "Não compareceu", API ainda não respondeu | Nada novo no aviso; a linha mostra "Salvando…".                                  |
| API confirmou                                      | Aviso com texto e botão. Foco não se move (D-32, item 1).                        |
| API falhou ou recusou                              | Aviso de falha em `role="alert"`, sem botão.                                     |
| Abriu e fechou o modal sem salvar                  | Aviso igual; foco volta ao botão.                                                |
| Salvou pelo modal                                  | Aviso vira "Consulta de {paciente} remarcada para …", sem botão; foco pela D-19. |
| Outra ação terminou (sucesso ou falha)             | Aviso substituído pela nova mensagem.                                            |
| Trocou dia, semana, profissional, status ou busca  | Aviso e botão somem.                                                             |
| O tempo passou                                     | Nada muda.                                                                       |

## Tempo (WCAG 2.2.1, tempo ajustável)

O aviso e as ações **não têm prazo**: não somem por tempo, não somem ao perder o foco ou o hover. Por isso a 2.2.1 é atendida sem controle de pausar ou estender. Regra para o "Desfazer" e para qualquer ação futura neste componente: se alguma ação precisar de prazo, ela deve deixar a pessoa desligar, ajustar ou estender o prazo (pelo menos 10 vezes, ou aviso de 20 s antes com um gesto simples para estender), e o prazo de uma ação não pode tirar da tela as outras ações nem o texto.

## Para o "Desfazer" reaproveitar

- O componente recebe a mensagem e uma lista de até duas ações (`{ label, accessibleName, onActivate, disabled }`, nomes a cargo do planejamento).
- Mesma caixa, mesma posição, mesmas classes; a cor segue o tipo do aviso (sucesso em `green`). Aviso de falha continua sem ações.
