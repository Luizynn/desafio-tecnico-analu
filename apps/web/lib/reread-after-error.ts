/**
 * Que semanas reler depois de uma alteração que não deu certo (D-84,
 * complemento). Pura, sem React: o hook das ações só aplica o resultado.
 *
 * - **Falha** (rede fora, 5xx, 10 s sem resposta), numa API em que a falha
 *   pode ter acontecido depois de o servidor gravar (modo API): a tela já
 *   voltou atrás, mas o banco pode ter a mudança. Relê a semana de origem e a
 *   de destino (as duas são a mesma fora da remarcação).
 * - **Recusa `SLOT_TAKEN`**: outra consulta ocupou o horário. Relê a semana
 *   de destino, para ela aparecer.
 * - Qualquer outra recusa: nada mudou do outro lado, nada a reler.
 * - Na API fake, a falha nunca grava: nada a reler.
 */
import { SLOT_TAKEN_CODE } from './api'
import { isActionRefusal } from './action-feedback'
import type { DayKey } from './week'

export interface RereadContext {
  /** Semana em que a consulta estava antes da alteração, se a data é válida. */
  readonly originWeek: DayKey | null
  /** Semana do horário pedido (remarcar, criar), ou a mesma da origem. */
  readonly destinationWeek: DayKey | null
  /** A API pode ter gravado uma alteração cuja resposta falhou (modo API). */
  readonly failureMayHaveSaved: boolean
}

export function weeksToRereadAfterError(
  error: unknown,
  { originWeek, destinationWeek, failureMayHaveSaved }: RereadContext,
): DayKey[] {
  const weeks = isActionRefusal(error)
    ? errorCode(error) === SLOT_TAKEN_CODE
      ? [destinationWeek]
      : []
    : failureMayHaveSaved
      ? [originWeek, destinationWeek]
      : []
  return [...new Set(weeks)].filter((week) => week !== null)
}

function errorCode(error: Error): unknown {
  return 'code' in error ? error.code : undefined
}
