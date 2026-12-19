/**
 * API fake da agenda (issue #13). Simula um servidor: responde depois de uma
 * espera (`latencyMs`), pode falhar de propósito (`failureRate`) e devolve
 * cópias, para quem chama nunca conseguir mexer na "base de dados".
 *
 * A semana é filtrada pelo dia em São Paulo (D-05), com as mesmas funções de
 * `lib/week.ts` usadas na tela. Consultas com `start` inválido nunca entram (D-11).
 */
import { generateSeed } from '@/data/seed'
import { applyAction, getAvailableActions } from './appointment-rules'
import { systemClock } from './clock'
import {
  RESCHEDULE_MESSAGES,
  rescheduleStart,
  validateReschedule,
  type RescheduleField,
} from './reschedule'
import type { Action, Appointment, Professional } from './types'
import { formatClinicTime, toDayKey, weekDays, type DayKey } from './week'

export interface AgendaApi {
  listProfessionals(): Promise<Professional[]>
  /** Consultas cujo início, no dia de São Paulo, cai na semana de `weekStart`. */
  listAppointments(weekStart: DayKey): Promise<Appointment[]>
  /**
   * Aplica uma ação do menu e devolve a consulta atualizada (D-20). Confere a
   * regra de novo com o `now` recebido, o do clique (D-08). Remarcar usa a
   * data escolhida no modal, `options.start` (D-23), e confere horário e
   * conflito (D-24 a D-26). Se a regra recusar, rejeita com `ActionRefusedError`.
   */
  applyAppointmentAction(
    id: Appointment['id'],
    action: Action,
    now: Date,
    options?: ApplyActionOptions,
  ): Promise<Appointment>
}

export interface ApplyActionOptions {
  /** Nova data, obrigatória em `reschedule`. */
  readonly start: Date
}

/**
 * A regra recusou a ação (por exemplo, o horário chegou com o menu aberto).
 * `message` é o `reason` da regra, pronto para a tela. Na remarcação, `field`
 * diz em qual campo do modal a mensagem aparece (D-23).
 */
export class ActionRefusedError extends Error {
  readonly field?: RescheduleField

  constructor(reason: string, field?: RescheduleField) {
    super(reason)
    this.name = 'ActionRefusedError'
    this.field = field
  }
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
  /**
   * Com `true`, a falha sorteada vale só para `applyAppointmentAction`:
   * carregar profissionais e consultas nunca falha de propósito (D-29).
   */
  readonly failOnlyOnChanges?: boolean
}

export const LOAD_ERROR_MESSAGE = 'Não foi possível carregar a agenda.'
export const SAVE_ERROR_MESSAGE = 'Não foi possível salvar a alteração.'
export const NOT_FOUND_MESSAGE = 'Consulta não encontrada.'

/** Dia da consulta em São Paulo, ou `null` se o `start` não for data (D-11). */
function appointmentDay(appointment: Appointment): DayKey | null {
  const ms = Date.parse(appointment.start)
  return Number.isNaN(ms) ? null : toDayKey(ms)
}

export function createFakeApi(options: FakeApiOptions): AgendaApi {
  const {
    professionals,
    latencyMs = 0,
    failureRate = 0,
    random = Math.random,
    failOnlyOnChanges = false,
  } = options

  // A "base de dados" desta API: uma cópia própria, para as ações nunca
  // mexerem no array recebido (o seed ou os dados de um teste).
  let appointments: readonly Appointment[] = options.appointments.map(
    (appointment) => ({ ...appointment }),
  )

  /**
   * Espera a latência e então devolve o valor ou rejeita com a falha simulada.
   * Se `produce` lançar um erro, a promessa rejeita com ele.
   */
  function respond<T>(
    produce: () => T,
    { isChange = false }: { isChange?: boolean } = {},
  ): Promise<T> {
    const failureMessage = isChange ? SAVE_ERROR_MESSAGE : LOAD_ERROR_MESSAGE
    // O sorteio acontece na hora da chamada, não depois da espera.
    const canFail = isChange || !failOnlyOnChanges
    const fails = canFail && random() < failureRate
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        if (fails) {
          reject(new Error(failureMessage))
          return
        }
        try {
          resolve(produce())
        } catch (error) {
          reject(error)
        }
      }, latencyMs)
    })
  }

  /**
   * Confere a nova data da remarcação com a mesma validação do modal (D-23 a
   * D-26), usando todas as consultas desta API: o conflito é conferido mesmo
   * em semanas que a tela nunca abriu.
   */
  function checkReschedule(
    current: Appointment,
    start: Date | undefined,
    now: Date,
  ): void {
    if (!start || !Number.isFinite(start.getTime())) {
      throw new ActionRefusedError(RESCHEDULE_MESSAGES.emptyDate, 'date')
    }
    const date = toDayKey(start)
    const time = formatClinicTime(start)
    // Segundos ou milissegundos soltos não estão na lista de horários (D-24).
    if (rescheduleStart(date, time).getTime() !== start.getTime()) {
      throw new ActionRefusedError(RESCHEDULE_MESSAGES.outsideHours, 'time')
    }
    const professionalName =
      professionals.find((p) => p.id === current.professionalId)?.name ??
      'O profissional'
    const error = validateReschedule({
      appointment: current,
      professionalName,
      date,
      time,
      now,
      others: appointments,
    })
    if (error) throw new ActionRefusedError(error.message, error.field)
  }

  /** Aplica a regra; devolve a consulta nova ou lança o erro da recusa. */
  function changeAppointment(
    id: Appointment['id'],
    action: Action,
    now: Date,
    start: Date | undefined,
  ): Appointment {
    const current = appointments.find((appointment) => appointment.id === id)
    if (!current) throw new Error(NOT_FOUND_MESSAGE)
    // Primeiro a regra do status (D-07, D-08), sem nova data: assim uma
    // consulta cancelada diz que não pode ser alterada, e não um erro de data.
    if (action === 'reschedule') {
      const availability = getAvailableActions(current, now).find(
        (item) => item.action === action,
      )
      if (availability && !availability.enabled) {
        throw new ActionRefusedError(availability.reason ?? 'Ação indisponível')
      }
      checkReschedule(current, start, now)
    }
    const result = applyAction(current, action, now, start)
    if (!result.ok) throw new ActionRefusedError(result.reason)
    appointments = appointments.map((appointment) =>
      appointment.id === id ? result.appointment : appointment,
    )
    return { ...result.appointment }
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
    applyAppointmentAction(id, action, now, options) {
      return respond(() => changeAppointment(id, action, now, options?.start), {
        isChange: true,
      })
    },
  }
}

/** Latência da API usada pela página: curta, mas o bastante para ver o carregando. */
const DEFAULT_LATENCY_MS = 400

/** Chance de falha das alterações com `?falhas=1` na URL: cerca de 1 em 5 (D-29). */
export const SIMULATED_FAILURE_RATE = 0.2

/**
 * API da página, com os dados de `generateSeed` em volta de hoje. A falha
 * sorteada vale só para as alterações (D-29): a página usa `failureRate` 0 ou
 * `SIMULATED_FAILURE_RATE`.
 *
 * Os dados são gerados na chamada, no navegador, quando a tela pede a API: o
 * servidor nunca lê o relógio durante a pré-renderização.
 */
export function createDefaultApi(failureRate: number): AgendaApi {
  const seed = generateSeed(systemClock())
  return createFakeApi({
    appointments: seed.appointments,
    professionals: seed.professionals,
    latencyMs: DEFAULT_LATENCY_MS,
    failureRate,
    failOnlyOnChanges: true,
  })
}

let defaultFakeApi: AgendaApi | undefined

/** A API sem falhas é criada na primeira chamada, e não ao importar o módulo. */
function getDefaultFakeApi(): AgendaApi {
  defaultFakeApi ??= createDefaultApi(0)
  return defaultFakeApi
}

/** API pronta e sem falha simulada (D-29, item 1). */
export const defaultApi: AgendaApi = {
  listProfessionals: () => getDefaultFakeApi().listProfessionals(),
  listAppointments: (weekStart) =>
    getDefaultFakeApi().listAppointments(weekStart),
  applyAppointmentAction: (id, action, now, options) =>
    getDefaultFakeApi().applyAppointmentAction(id, action, now, options),
}
