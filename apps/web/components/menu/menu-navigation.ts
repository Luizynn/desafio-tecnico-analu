/**
 * Para qual item do menu o foco vai (D-21). Função pura, sem DOM: recebe só
 * quais itens estão desabilitados e devolve um índice.
 *
 * - As setas e Home/End só param em itens habilitados, com volta ao início/fim.
 * - Se todos estiverem desabilitados, todos valem: assim o foco ainda percorre
 *   o menu e o leitor de tela lê o motivo de cada item.
 */
export type MenuMove = 'first' | 'last' | 'next' | 'previous'

export function nextMenuIndex(
  disabled: readonly boolean[],
  current: number,
  move: MenuMove,
): number {
  const enabled = disabled.flatMap((isDisabled, index) =>
    isDisabled ? [] : [index],
  )
  const candidates =
    enabled.length > 0 ? enabled : disabled.map((_, index) => index)
  if (candidates.length === 0) return -1

  const first = candidates[0]
  const last = candidates[candidates.length - 1]
  switch (move) {
    case 'first':
      return first
    case 'last':
      return last
    case 'next':
      return candidates.find((index) => index > current) ?? first
    case 'previous':
      return candidates.findLast((index) => index < current) ?? last
  }
}
