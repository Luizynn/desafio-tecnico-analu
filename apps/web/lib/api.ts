/**
 * API fake da agenda (issue #13). Simula um servidor: responde depois de uma
 * espera (`latencyMs`), pode falhar de propósito (`failureRate`) e devolve
 * cópias, para quem chama nunca conseguir mexer na "base de dados".
 *
 * A semana é filtrada pelo dia em São Paulo (D-05), com as mesmas funções de
 * `lib/week.ts` usadas na tela. Consultas com `start` inválido nunca entram (D-11).
 *
 * `AgendaApi` é o único ponto de troca para um servidor de verdade: a tela só
 * conhece esta interface. Um servidor real precisa conferir as mesmas regras
 * (D-07, D-23 a D-26, D-42 a D-45) e responder com `ActionRefusedError`.
 */
import { generateSeed } from '@/data/seed'
import {
  applyAction,
  getAvailableActions,
  undoCancellation,
} from './appointment-rules'
import { systemClock } from './clock'
import {
  buildNewAppointment,
  validateNewAppointment,
  type NewAppointmentField,
  type NewAppointmentInput,
} from './new-appointment'
import {
  RESCHEDULE_MESSAGES,
  rescheduleStart,
  validateReschedule,
} from './reschedule'
import type { Action, Appointment, Professional, Status } from './types'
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
  /**
   * Desfaz o último cancelamento que esta API aplicou na consulta, devolvendo
   * o status de antes dele (D-35). A tela manda só o id: quem sabe o status
   * anterior é a API, para o desfazer não virar um jeito de pôr qualquer
   * status. Sem cancelamento anotado, rejeita com `ActionRefusedError`.
   * `now` é o do clique; a regra não o confere (D-35, item 4).
   *
   * Opcional para APIs que não sabem desfazer (montadas à mão nos testes): sem
   * ele, a tela não oferece o botão "Desfazer".
   */
  undoCancellation?(id: Appointment['id'], now: Date): Promise<Appointment>
  /**
   * Cria uma consulta (D-42): Aguardando confirmação, 30 minutos, sem
   * telefone, com o id gerado aqui. Confere de novo o nome, o profissional e o
   * horário válido com o `now` do clique e com todas as consultas (D-45); se a
   * regra recusar, rejeita com `ActionRefusedError` com o `field` do erro.
   *
   * Opcional para APIs montadas à mão nos testes: sem ele, a tela não
   * oferece o botão "Nova consulta".
   */
  createAppointment?(
    input: NewAppointmentInput,
    now: Date,
  ): Promise<Appointment>
}

export interface ApplyActionOptions {
  /** Nova data, obrigatória em `reschedule`. */
  readonly start: Date
}

/** Campo de um modal em que a recusa aparece: remarcar (D-23) ou nova consulta (D-45). */
export type RefusedField = NewAppointmentField

/** Código da recusa da API real quando outra consulta ocupa o horário (D-84). */
export const SLOT_TAKEN_CODE = 'SLOT_TAKEN'

/**
 * A regra recusou a ação (por exemplo, o horário chegou com o menu aberto).
 * `message` é o `reason` da regra, pronto para a tela. Na remarcação e na
 * nova consulta, `field` diz em qual campo do modal a mensagem aparece (D-23,
 * D-45, item 6).
 *
 * `code` é o código da recusa quando quem recusou foi a API real (por
 * exemplo, `SLOT_TAKEN`, D-84). A fake e as regras da tela não mandam código.
 */
export class ActionRefusedError extends Error {
  readonly field?: RefusedField
  readonly code?: string

  constructor(
    reason: string,
    field?: RefusedField,
    options: { readonly code?: string } = {},
  ) {
    super(reason)
    this.name = 'ActionRefusedError'
    this.field = field
    this.code = options.code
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
   * Com `true`, a falha sorteada vale só para as alterações
   * (`applyAppointmentAction`, `undoCancellation` e `createAppointment`):
   * carregar profissionais e consultas nunca falha de propósito (D-29).
   */
  readonly failOnlyOnChanges?: boolean
}

export const LOAD_ERROR_MESSAGE = 'Não foi possível carregar a agenda.'
export const SAVE_ERROR_MESSAGE = 'Não foi possível salvar a alteração.'
export const NOT_FOUND_MESSAGE = 'Consulta não encontrada.'
export const UNDO_REFUSED_MESSAGE =
  'Este cancelamento não pode mais ser desfeito.'

/**
 * O sorteio da simulação de falhas (D-29): falha quando `random() < failureRate`.
 * Usado pela fake e pelo invólucro do modo API (`lib/failure-simulation.ts`,
 * D-88), para as duas sortearem do mesmo jeito.
 */
export function drawsSimulatedFailure(
  failureRate: number,
  random: () => number,
): boolean {
  return random() < failureRate
}

/** Dia da consulta em São Paulo, ou `null` se o `start` não for data (D-11). */
function appointmentDay(appointment: Appointment): DayKey | null {
  const ms = Date.parse(appointment.start)
  return Number.isNaN(ms) ? null : toDayKey(ms)
}

/** Prefixo dos ids criados pela API fake: `nova-001`, `nova-002`... (D-42, item 4). */
const NEW_ID_PREFIX = 'nova-'
const NEW_ID_DIGITS = 3

/** A API fake sempre sabe desfazer um cancelamento e criar consultas. */
export type FakeAgendaApi = AgendaApi &
  Required<Pick<AgendaApi, 'undoCancellation' | 'createAppointment'>>

export function createFakeApi(options: FakeApiOptions): FakeAgendaApi {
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
  // Status de antes de cada cancelamento aplicado por esta API, por id
  // (D-35, item 2). Consultas que já vieram canceladas nunca entram aqui.
  const statusBeforeCancel = new Map<Appointment['id'], Status>()
  // Último número usado em `nova-NNN`, por instância (D-42, item 4).
  let lastNewNumber = 0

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
    const fails = canFail && drawsSimulatedFailure(failureRate, random)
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
    if (action === 'cancel') statusBeforeCancel.set(id, current.status)
    save(result.appointment)
    return { ...result.appointment }
  }

  /** Volta a consulta ao status anotado no cancelamento e apaga a anotação. */
  function undoCancel(id: Appointment['id']): Appointment {
    const current = appointments.find((appointment) => appointment.id === id)
    // Id desconhecido é recusa, não falha: repetir daria o mesmo resultado
    // (D-35, item 8).
    if (!current) throw new ActionRefusedError(UNDO_REFUSED_MESSAGE)
    const previousStatus = statusBeforeCancel.get(id)
    if (!previousStatus || current.status !== 'cancelled') {
      throw new ActionRefusedError(UNDO_REFUSED_MESSAGE)
    }
    const result = undoCancellation(current, previousStatus)
    if (!result.ok) throw new ActionRefusedError(result.reason)
    statusBeforeCancel.delete(id)
    save(result.appointment)
    return { ...result.appointment }
  }

  /** Próximo `nova-NNN` livre: pula um id que já exista nos dados. */
  function nextNewId(): Appointment['id'] {
    const taken = new Set(appointments.map((appointment) => appointment.id))
    let id: string
    do {
      lastNewNumber += 1
      id = `${NEW_ID_PREFIX}${String(lastNewNumber).padStart(NEW_ID_DIGITS, '0')}`
    } while (taken.has(id))
    return id
  }

  /**
   * Confere a nova consulta com a mesma regra do modal (D-45), mas com todas
   * as consultas desta API (o conflito vale em semanas que a tela não abriu),
   * e só então gera o id e grava.
   */
  function create(input: NewAppointmentInput, now: Date): Appointment {
    const result = validateNewAppointment(input, {
      now,
      professionals,
      others: appointments,
    })
    if (!result.ok) throw new ActionRefusedError(result.message, result.field)
    const created = buildNewAppointment({
      id: nextNewId(),
      patientName: result.patientName,
      professionalId: input.professionalId,
      start: result.start,
    })
    appointments = [...appointments, created]
    return { ...created }
  }

  function save(updated: Appointment) {
    appointments = appointments.map((appointment) =>
      appointment.id === updated.id ? updated : appointment,
    )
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
    undoCancellation(id) {
      return respond(() => undoCancel(id), { isChange: true })
    },
    createAppointment(input, now) {
      return respond(() => create(input, now), { isChange: true })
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
