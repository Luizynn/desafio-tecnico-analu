/**
 * API fake da agenda (issue #13). Simula um servidor: responde depois de uma
 * espera (`latencyMs`), pode falhar de propósito (`failureRate`) e devolve
 * cópias, para quem chama nunca conseguir mexer na "base de dados".
 *
 * A semana é filtrada pelo dia em São Paulo (D-05), com as mesmas funções de
 * `lib/week.ts` usadas na tela. Consultas com `start` inválido nunca entram (D-11).
 */
import { generateSeed } from '@/data/seed'
import { systemClock } from './clock'
import type { Appointment, Professional } from './types'
import { toDayKey, weekDays, type DayKey } from './week'

export interface AgendaApi {
  listProfessionals(): Promise<Professional[]>
  /** Consultas cujo início, no dia de São Paulo, cai na semana de `weekStart`. */
  listAppointments(weekStart: DayKey): Promise<Appointment[]>
}

export interface FakeApiOptions {
  readonly appointments: readonly Appointment[]
  readonly professionals: readonly Professional[]
  /** Espera antes de resolver ou rejeitar. Padrão 0. */
  readonly latencyMs?: number
  /** De 0 a 1. A chamada falha quando `random() < failureRate`. Padrão 0. */
  readonly failureRate?: number
  /** Padrão `Math.random`; os testes injetam um valor fixo. */
  readonly random?: () => number
}

export const LOAD_ERROR_MESSAGE = 'Não foi possível carregar a agenda.'

/** Dia da consulta em São Paulo, ou `null` se o `start` não for data (D-11). */
function appointmentDay(appointment: Appointment): DayKey | null {
  const ms = Date.parse(appointment.start)
  return Number.isNaN(ms) ? null : toDayKey(ms)
}

export function createFakeApi(options: FakeApiOptions): AgendaApi {
  const {
    appointments,
    professionals,
    latencyMs = 0,
    failureRate = 0,
    random = Math.random,
  } = options

  /** Espera a latência e então devolve o valor ou rejeita com a falha simulada. */
  function respond<T>(produce: () => T): Promise<T> {
    // O sorteio acontece na hora da chamada, não depois da espera.
    const fails = random() < failureRate
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        if (fails) {
          reject(new Error(LOAD_ERROR_MESSAGE))
        } else {
          resolve(produce())
        }
      }, latencyMs)
    })
  }

  return {
    listProfessionals() {
      return respond(() =>
        professionals.map((professional) => ({ ...professional })),
      )
    },
    listAppointments(weekStart) {
      return respond(() => {
        const days = new Set(weekDays(weekStart))
        return appointments
          .filter((appointment) => {
            const day = appointmentDay(appointment)
            return day !== null && days.has(day)
          })
          .map((appointment) => ({ ...appointment }))
      })
    },
  }
}

/** Latência da API usada pela página: curta, mas o bastante para ver o carregando. */
const DEFAULT_LATENCY_MS = 400

let defaultFakeApi: AgendaApi | undefined

/**
 * Os dados fictícios são gerados na primeira chamada, e não ao importar o
 * módulo: assim a data de referência é a do navegador quando a tela pede os
 * dados, e o servidor nunca lê o relógio durante a pré-renderização.
 */
function getDefaultFakeApi(): AgendaApi {
  if (!defaultFakeApi) {
    const seed = generateSeed(systemClock())
    defaultFakeApi = createFakeApi({
      appointments: seed.appointments,
      professionals: seed.professionals,
      latencyMs: DEFAULT_LATENCY_MS,
      // A simulação de falha é da fase 5.
      failureRate: 0,
    })
  }
  return defaultFakeApi
}

/** API pronta, com os dados de `generateSeed` em volta de hoje. Usada pela página. */
export const defaultApi: AgendaApi = {
  listProfessionals: () => getDefaultFakeApi().listProfessionals(),
  listAppointments: (weekStart) =>
    getDefaultFakeApi().listAppointments(weekStart),
}
