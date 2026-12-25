/**
 * Simulação de falhas por fora de uma `AgendaApi` (D-88), usada no modo API
 * com `?falhas=1`. A API fake continua simulando por dentro (D-29), com a
 * espera dela; aqui não há espera artificial (D-88, item 2).
 *
 * O sorteio é o mesmo da fake (`drawsSimulatedFailure`) e acontece na hora da
 * chamada. Se cair na falha, a alteração rejeita com `SAVE_ERROR_MESSAGE` sem
 * chamar a API embrulhada: nada é enviado, então a volta atrás da tela mostra
 * a verdade. As leituras passam direto e nunca falham de propósito.
 */
import {
  drawsSimulatedFailure,
  SAVE_ERROR_MESSAGE,
  type AgendaApi,
} from './api'

export interface FailureSimulationOptions {
  /** De 0 a 1. A alteração falha quando `random() < failureRate`. */
  readonly failureRate: number
  /** Padrão `Math.random`; os testes injetam um valor fixo. */
  readonly random?: () => number
}

export function withSimulatedFailures(
  api: AgendaApi,
  { failureRate, random = Math.random }: FailureSimulationOptions,
): AgendaApi {
  /** A alteração, com o sorteio antes de chamar a API. */
  function guarded<Args extends unknown[], Result>(
    change: (...args: Args) => Promise<Result>,
  ): (...args: Args) => Promise<Result> {
    return (...args) =>
      drawsSimulatedFailure(failureRate, random)
        ? Promise.reject(new Error(SAVE_ERROR_MESSAGE))
        : change(...args)
  }

  const wrapped: AgendaApi = {
    listProfessionals: () => api.listProfessionals(),
    listAppointments: (weekStart) => api.listAppointments(weekStart),
    applyAppointmentAction: guarded(api.applyAppointmentAction.bind(api)),
  }
  // Os métodos opcionais só existem se a API embrulhada tiver: sem eles, a
  // tela esconde "Desfazer" e "Nova consulta", e o invólucro não pode mudar isso.
  if (api.undoCancellation) {
    wrapped.undoCancellation = guarded(api.undoCancellation.bind(api))
  }
  if (api.createAppointment) {
    wrapped.createAppointment = guarded(api.createAppointment.bind(api))
  }
  return wrapped
}
