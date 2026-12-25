/** Simulação de falhas por fora de uma `AgendaApi` (D-88). Assinatura para R-T11. */
import type { AgendaApi } from './api'

export interface FailureSimulationOptions {
  /** De 0 a 1. A alteração falha quando `random() < failureRate`. */
  readonly failureRate: number
  /** Padrão `Math.random`. */
  readonly random?: () => number
}

export function withSimulatedFailures(
  api: AgendaApi,
  options: FailureSimulationOptions,
): AgendaApi {
  throw new Error(
    `R-T11: não implementado (${options.failureRate}, ${typeof api})`,
  )
}
