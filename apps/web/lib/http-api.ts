/**
 * Adaptador HTTP da `AgendaApi` (história 08, D-82). É o único lugar que
 * conhece o formato do backend (`apps/api`): a tela, as regras e os testes
 * continuam falando só o modelo do front.
 *
 * Leituras:
 * - `GET /clinics/:clinicId` traz o fuso, o relógio, os profissionais e os
 *   serviços. É lido uma vez, antes de qualquer consulta, e a promessa fica
 *   guardada (chamadas ao mesmo tempo dividem o mesmo pedido). Se falhar, a
 *   promessa é descartada e a chamada seguinte tenta de novo.
 * - `GET /clinics/:clinicId/appointments?from&to` traz a semana.
 * - Clínica fora do fuso de São Paulo: as leituras rejeitam como erro de
 *   carga sem pedir consulta (D-82, item 7). `getClinic` ainda resolve, para o
 *   aviso de modo dizer o motivo (D-81, item 3).
 *
 * Alterações (D-82, D-85 a D-87):
 * - confirmar, realizada e falta: `POST /appointments/:id/status`;
 * - cancelar: `DELETE /appointments/:id` com o motivo fixo (D-86);
 * - remarcar: `POST /appointments/:id/reschedule` com o início em ISO UTC;
 * - desfazer: `POST /appointments/:id/undo-cancellation`, sem corpo (D-87);
 * - criar: `POST /appointments` com o serviço de 30 minutos (D-85).
 * O `now` que a tela passa não vai para a API: ela decide com o relógio dela
 * (D-83, item 2). Aqui ele só serve para saber o dia de hoje na tradução de
 * `IN_THE_PAST` e para a conferência da nova consulta antes de enviar.
 *
 * Recusas e falhas (D-84): 409 e 422 viram `ActionRefusedError` com a
 * mensagem da API, o campo do modal e o código da API
 * (`translateChangeError`); rede fora, tempo esgotado, 5xx, corpo que não é
 * JSON ou fora do formato e os outros 4xx viram um `Error` comum com os textos
 * de `lib/api.ts`.
 *
 * Só o `fetch` recebido é usado (D-90). Os pedidos levam só `Accept` e, quando
 * há corpo, `Content-Type: application/json`: são os cabeçalhos que o CORS do
 * backend aceita (API-D-30). Todo pedido desiste depois de 10 segundos.
 */
import {
  ActionRefusedError,
  LOAD_ERROR_MESSAGE,
  NOT_FOUND_MESSAGE,
  SAVE_ERROR_MESSAGE,
  SLOT_TAKEN_CODE,
  UNDO_REFUSED_MESSAGE,
  type AgendaApi,
  type RefusedField,
} from './api'
import { DEFAULT_APPOINTMENT_MINUTES } from './clinic-hours'
import { CLINIC_TIME_ZONE, type Instant } from './clinic-time'
import { validateNewAppointment } from './new-appointment'
import { RESCHEDULE_MESSAGES } from './reschedule'
import type { Action, Appointment, Professional, Status } from './types'
import { toDayKey, todayKey, weekDays, type DayKey } from './week'

/** O que o adaptador usa do `fetch`: URL em texto e as opções. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface HttpApiOptions {
  /** Endereço da API, com ou sem barra final. */
  readonly baseUrl: string
  readonly clinicId: string
  readonly fetch: FetchLike
}

/** A resposta de `GET /clinics/:clinicId` (API-D-29, item 1). */
export interface ClinicInfo {
  readonly id: string
  readonly name: string
  readonly timeZone: string
  /** Relógio da API, em ISO 8601 com o offset da clínica. */
  readonly now: string
  readonly minNoticeMinutes: number
  readonly horizonDays: number
  readonly professionals: readonly {
    readonly id: string
    readonly name: string
    readonly specialty: string
    readonly durationMinutes: number
  }[]
  readonly services: readonly {
    readonly id: string
    readonly name: string
    readonly durationMinutes: number
  }[]
}

export type HttpAgendaApi = AgendaApi & {
  /** Dados da clínica para a rota (fuso e relógio). */
  getClinic(): Promise<ClinicInfo>
}

/** Status do backend para o do front (D-82, item 1). */
const STATUS_FROM_API: ReadonlyMap<string, Status> = new Map([
  ['scheduled', 'awaiting_confirmation'],
  ['confirmed', 'confirmed'],
  ['completed', 'completed'],
  ['cancelled', 'cancelled'],
  ['no_show', 'no_show'],
])

/** As ações que só mudam o status, e o status que vai no corpo (D-82, item 1). */
type StatusAction = Exclude<Action, 'reschedule' | 'cancel'>
const STATUS_TO_API: Readonly<Record<StatusAction, string>> = {
  confirm: 'confirmed',
  mark_completed: 'completed',
  mark_no_show: 'no_show',
}

/** Motivo de todo cancelamento pelo adaptador: o diálogo não tem campo (D-86). */
export const CANCELLATION_REASON = 'Cancelada pela recepção na agenda.'

/** Recusa da criação sem serviço de 30 minutos na clínica (D-85, item 2). */
export const NO_DEFAULT_SERVICE_MESSAGE =
  'A clínica não tem um serviço de 30 minutos.'

/** Quanto um pedido espera a resposta antes de desistir (D-84, item 6). */
export const REQUEST_TIMEOUT_MS = 10_000

/** Endereço sem as barras do fim, para nunca sair barra dupla (D-80, item 2). */
export function trimTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/**
 * Confere o corpo de `GET /clinics/:id`. Devolve `null` se faltar algum campo
 * que o front usa: corpo fora do formato conta como falha de carga (D-84,
 * item 6).
 */
export function parseClinic(body: unknown): ClinicInfo | null {
  if (!isRecord(body)) return null
  const { id, name, timeZone, now, minNoticeMinutes, horizonDays } = body
  if (
    !isString(id) ||
    !isString(name) ||
    !isString(timeZone) ||
    !isString(now) ||
    !isNumber(minNoticeMinutes) ||
    !isNumber(horizonDays) ||
    !Array.isArray(body.professionals) ||
    !Array.isArray(body.services)
  ) {
    return null
  }
  const professionals: ClinicInfo['professionals'][number][] = []
  for (const item of body.professionals) {
    if (
      !isRecord(item) ||
      !isString(item.id) ||
      !isString(item.name) ||
      !isString(item.specialty) ||
      !isNumber(item.durationMinutes)
    ) {
      return null
    }
    professionals.push({
      id: item.id,
      name: item.name,
      specialty: item.specialty,
      durationMinutes: item.durationMinutes,
    })
  }
  const services: ClinicInfo['services'][number][] = []
  for (const item of body.services) {
    if (
      !isRecord(item) ||
      !isString(item.id) ||
      !isString(item.name) ||
      !isNumber(item.durationMinutes)
    ) {
      return null
    }
    services.push({
      id: item.id,
      name: item.name,
      durationMinutes: item.durationMinutes,
    })
  }
  return {
    id,
    name,
    timeZone,
    now,
    minNoticeMinutes,
    horizonDays,
    professionals,
    services,
  }
}

/** Profissionais da clínica, na ordem da API, só com o que o front usa (D-82, item 6). */
export function toProfessionals(clinic: ClinicInfo): Professional[] {
  return clinic.professionals.map(({ id, name, specialty }) => ({
    id,
    name,
    specialty,
  }))
}

/**
 * Instante em ISO 8601 com data, hora e fuso: `Z` ou `±HH:MM` (D-82, item 2).
 * Segundos e frações são opcionais. Ex.: `2027-03-01T09:00:00-03:00`.
 */
const ISO_INSTANT_WITH_ZONE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

/**
 * Uma consulta da API no modelo do front (D-82, itens 1 a 5), ou `null` se o
 * front não a entende (status fora dos cinco, `start` sem fuso ou que não é
 * data, ou campo faltando): ela fica de fora da lista (item 8, D-11). Vale
 * para a semana e para a resposta das alterações.
 */
export function toAppointment(body: unknown): Appointment | null {
  if (!isRecord(body)) return null
  const { id, patientName, professionalId, start, durationMinutes } = body
  const status = isString(body.status)
    ? STATUS_FROM_API.get(body.status)
    : undefined
  if (
    !status ||
    !isString(id) ||
    !isString(patientName) ||
    !isString(professionalId) ||
    !isString(start) ||
    !isNumber(durationMinutes)
  ) {
    return null
  }
  // O `start` vem com o offset da clínica; o front guarda o instante em ISO
  // UTC (D-01). Só um texto que diz o fuso é aceito: sem `Z` ou offset, o
  // `Date.parse` leria a hora no fuso do processo, e o instante mudaria com
  // o `TZ` de quem abre a página.
  if (!ISO_INSTANT_WITH_ZONE.test(start)) return null
  const startMs = Date.parse(start)
  if (Number.isNaN(startMs)) return null
  return {
    id,
    patientName,
    // A API não guarda telefone (LGPD), e a tela não mostra (D-82, item 3).
    patientPhone: '',
    professionalId,
    start: new Date(startMs).toISOString(),
    durationMinutes,
    status,
  }
}

/** Corpo de `GET .../appointments`: as consultas que o front entende. */
export function parseAppointmentList(body: unknown): Appointment[] | null {
  if (!isRecord(body) || !Array.isArray(body.appointments)) return null
  return body.appointments
    .map(toAppointment)
    .filter((appointment) => appointment !== null)
}

/** O envelope de erro do backend, `{ error: { code, message, details? } }` (API-D-15). */
export interface ApiErrorEnvelope {
  readonly code: string
  readonly message: string
  /** Os `field` de `details`, que só o `VALIDATION_ERROR` traz. */
  readonly fields: readonly string[]
}

/** Confere o envelope de erro. `null` se o corpo não está no formato. */
export function parseApiError(body: unknown): ApiErrorEnvelope | null {
  if (!isRecord(body) || !isRecord(body.error)) return null
  const { code, message, details } = body.error
  if (!isString(code) || !isString(message)) return null
  const fields = Array.isArray(details)
    ? details
        .map((detail) => (isRecord(detail) ? detail.field : undefined))
        .filter(isString)
    : []
  return { code, message, fields }
}

/**
 * O dia do horário pedido e o dia de hoje, em São Paulo. Só existe nas
 * alterações que vêm de um modal (remarcar e criar), as únicas em que a
 * recusa tem um campo onde aparecer.
 */
export interface RequestedSlotDays {
  readonly day: DayKey
  readonly today: DayKey
}

export function requestedSlotDays(
  start: Instant,
  now: Instant,
): RequestedSlotDays {
  return { day: toDayKey(start), today: todayKey(now) }
}

/** Campo de cada código de recusa (D-84, item 4), fora `IN_THE_PAST`. */
const FIELD_BY_CODE: ReadonlyMap<string, RefusedField> = new Map([
  ['TOO_SOON', 'time'],
  ['OUTSIDE_WORKING_HOURS', 'time'],
  ['SAME_START', 'time'],
  [SLOT_TAKEN_CODE, 'time'],
  ['BEYOND_HORIZON', 'date'],
  ['CLINIC_BLOCKED', 'date'],
  ['PROFESSIONAL_BLOCKED', 'date'],
  ['PROFESSIONAL_NOT_FOUND', 'professional'],
])

/**
 * Campo do modal em que a recusa aparece (D-84, item 4), ou `undefined` para
 * a recusa sem campo (`TRANSITION_NOT_ALLOWED`, `UNDO_NOT_ALLOWED` e códigos
 * que o front não conhece). `IN_THE_PAST` vai para a data quando o dia pedido
 * é antes de hoje e para o horário quando é hoje. Sem `slot` (ações do menu
 * sem modal), nunca há campo.
 */
export function refusalField(
  envelope: ApiErrorEnvelope,
  slot: RequestedSlotDays | undefined,
): RefusedField | undefined {
  if (!slot) return undefined
  if (envelope.code === 'VALIDATION_ERROR') {
    return envelope.fields.includes('patientName') ? 'patient' : undefined
  }
  if (envelope.code === 'IN_THE_PAST') {
    // `DayKey` é "YYYY-MM-DD": a ordem do texto é a das datas.
    return slot.day < slot.today ? 'date' : 'time'
  }
  return FIELD_BY_CODE.get(envelope.code)
}

export interface ChangeErrorContext {
  /** Desfazer: consulta que sumiu é recusa, e não falha (D-84, item 6). */
  readonly undo?: boolean
  readonly slot?: RequestedSlotDays
}

/**
 * Uma resposta de alteração que não é 2xx no erro que a tela entende (D-84).
 * Pura: recebe o status HTTP e o corpo já lido (`undefined` se não era JSON).
 *
 * - 409 e 422 com envelope: recusa com a mensagem da API sem mudança.
 * - 400 `VALIDATION_ERROR` no nome do paciente e 404 `PROFESSIONAL_NOT_FOUND`
 *   numa criação: recusa no campo. Qualquer outro 400 é erro do adaptador, e
 *   não da recepção: falha.
 * - 404 `APPOINTMENT_NOT_FOUND`: o erro da fake (`NOT_FOUND_MESSAGE`), ou a
 *   recusa de sempre no desfazer (`UNDO_REFUSED_MESSAGE`).
 * - O resto (5xx, outros 4xx, corpo fora do envelope): falha ao salvar.
 */
export function translateChangeError(
  status: number,
  body: unknown,
  context: ChangeErrorContext = {},
): Error {
  const envelope = parseApiError(body)
  if (!envelope) return new Error(SAVE_ERROR_MESSAGE)
  // O código vai junto: a tela relê a semana de destino num `SLOT_TAKEN`.
  const refuse = () =>
    new ActionRefusedError(
      envelope.message,
      refusalField(envelope, context.slot),
      { code: envelope.code },
    )

  if (status === 409 || status === 422) return refuse()
  if (status === 404) {
    if (envelope.code === 'APPOINTMENT_NOT_FOUND') {
      return context.undo
        ? new ActionRefusedError(UNDO_REFUSED_MESSAGE, undefined, {
            code: envelope.code,
          })
        : new Error(NOT_FOUND_MESSAGE)
    }
    if (envelope.code === 'PROFESSIONAL_NOT_FOUND' && context.slot) {
      return refuse()
    }
  }
  if (
    status === 400 &&
    envelope.code === 'VALIDATION_ERROR' &&
    refusalField(envelope, context.slot) !== undefined
  ) {
    return refuse()
  }
  return new Error(SAVE_ERROR_MESSAGE)
}

const isSuccess = (status: number) => status >= 200 && status < 300

/** Uma resposta já lida. `body` é `undefined` quando o corpo não era JSON. */
interface ApiResponse {
  readonly status: number
  readonly body: unknown
}

export function createHttpApi(options: HttpApiOptions): HttpAgendaApi {
  const { clinicId, fetch } = options
  const baseUrl = trimTrailingSlashes(options.baseUrl)
  const clinicUrl = `${baseUrl}/clinics/${encodeURIComponent(clinicId)}`

  /**
   * Faz o pedido e lê o corpo como JSON, desistindo em `REQUEST_TIMEOUT_MS`.
   * Rejeita se a rede falhar ou o tempo acabar; quem chama decide o texto.
   *
   * O tempo é um `setTimeout` com `AbortController`, e não
   * `AbortSignal.timeout`, para os testes andarem o relógio com timers falsos.
   * A corrida com o próprio timer garante a desistência mesmo com um `fetch`
   * que não respeite o sinal; o pedido é abortado do mesmo jeito.
   */
  async function exchange(
    url: string,
    init: RequestInit,
  ): Promise<ApiResponse> {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error(`Sem resposta em ${REQUEST_TIMEOUT_MS} ms: ${url}`))
      }, REQUEST_TIMEOUT_MS)
    })
    const respond = async (): Promise<ApiResponse> => {
      const response = await fetch(url, { ...init, signal: controller.signal })
      let body: unknown
      try {
        body = await response.json()
      } catch {
        // Corpo que não é JSON: `undefined`, e quem chama trata como falha.
        body = undefined
      }
      return { status: response.status, body }
    }
    try {
      return await Promise.race([respond(), timeout])
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Um GET de leitura, só com `Accept`, que não dispara preflight de CORS.
   * Rede fora, tempo esgotado, resposta que não é 2xx e corpo que não é JSON
   * viram o mesmo erro de carga da fake, e a tela mostra o bloco de erro de
   * sempre.
   */
  async function getJson(url: string): Promise<unknown> {
    let response: ApiResponse
    try {
      response = await exchange(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
    } catch {
      throw new Error(LOAD_ERROR_MESSAGE)
    }
    if (!isSuccess(response.status) || response.body === undefined) {
      throw new Error(LOAD_ERROR_MESSAGE)
    }
    return response.body
  }

  /**
   * Uma alteração. `body` vai como JSON, com `Content-Type`; sem ele, o
   * pedido sai sem corpo e sem `Content-Type`. A resposta 2xx é a consulta
   * alterada; fora do formato, ou qualquer erro, vira o que `translateChangeError`
   * disser.
   */
  async function sendChange(
    method: 'POST' | 'DELETE',
    path: string,
    body: unknown,
    context: ChangeErrorContext = {},
  ): Promise<Appointment> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    const init: RequestInit = { method, headers }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    let response: ApiResponse
    try {
      response = await exchange(`${baseUrl}${path}`, init)
    } catch {
      throw new Error(SAVE_ERROR_MESSAGE)
    }
    if (!isSuccess(response.status)) {
      throw translateChangeError(response.status, response.body, context)
    }
    const appointment = toAppointment(response.body)
    if (!appointment) throw new Error(SAVE_ERROR_MESSAGE)
    return appointment
  }

  const appointmentPath = (id: Appointment['id']) =>
    `/appointments/${encodeURIComponent(id)}`

  async function fetchClinic(): Promise<ClinicInfo> {
    const clinic = parseClinic(await getJson(clinicUrl))
    if (!clinic) throw new Error(LOAD_ERROR_MESSAGE)
    return clinic
  }

  // A promessa da leitura da clínica, e não o resultado: assim chamadas ao
  // mesmo tempo esperam o mesmo pedido.
  let clinicPromise: Promise<ClinicInfo> | null = null

  function getClinic(): Promise<ClinicInfo> {
    if (!clinicPromise) {
      const promise = fetchClinic()
      clinicPromise = promise
      // Uma leitura que falhou não fica guardada: a próxima chamada (por
      // exemplo, "Tentar de novo") pede a clínica outra vez.
      promise.catch(() => {
        if (clinicPromise === promise) clinicPromise = null
      })
    }
    return clinicPromise
  }

  /** A clínica, só se estiver no fuso da agenda (D-82, item 7). */
  async function getAgendaClinic(): Promise<ClinicInfo> {
    const clinic = await getClinic()
    if (clinic.timeZone !== CLINIC_TIME_ZONE) {
      throw new Error(LOAD_ERROR_MESSAGE)
    }
    return clinic
  }

  return {
    getClinic,

    async listProfessionals() {
      return toProfessionals(await getAgendaClinic())
    },

    async listAppointments(weekStart: DayKey) {
      await getAgendaClinic()
      const days = weekDays(weekStart)
      const from = days[0]
      const to = days[days.length - 1]
      const body = await getJson(
        `${clinicUrl}/appointments?from=${from}&to=${to}`,
      )
      const appointments = parseAppointmentList(body)
      if (!appointments) throw new Error(LOAD_ERROR_MESSAGE)
      return appointments
    },

    async applyAppointmentAction(id, action, now, actionOptions) {
      const path = appointmentPath(id)
      if (action === 'cancel') {
        return sendChange('DELETE', path, { reason: CANCELLATION_REASON })
      }
      if (action === 'reschedule') {
        const start = actionOptions?.start
        // Sem data válida não há o que enviar: a mesma recusa da fake.
        if (!start || !Number.isFinite(start.getTime())) {
          throw new ActionRefusedError(RESCHEDULE_MESSAGES.emptyDate, 'date')
        }
        return sendChange(
          'POST',
          `${path}/reschedule`,
          { start: start.toISOString() },
          { slot: requestedSlotDays(start, now) },
        )
      }
      return sendChange('POST', `${path}/status`, {
        status: STATUS_TO_API[action],
      })
    },

    async undoCancellation(id) {
      // Sem corpo: quem sabe o status de antes é a API (D-87, item 1).
      return sendChange(
        'POST',
        `${appointmentPath(id)}/undo-cancellation`,
        undefined,
        { undo: true },
      )
    },

    async createAppointment(input, now) {
      let clinic: ClinicInfo
      try {
        clinic = await getAgendaClinic()
      } catch {
        // Sem a clínica não há o que conferir nem enviar: falha ao salvar.
        throw new Error(SAVE_ERROR_MESSAGE)
      }
      // A forma, com a mesma regra do modal, sem as outras consultas: o
      // conflito é da API (D-85, item 3).
      const result = validateNewAppointment(input, {
        now,
        professionals: toProfessionals(clinic),
      })
      if (!result.ok) throw new ActionRefusedError(result.message, result.field)
      // O primeiro serviço de 30 minutos na ordem da API (D-85, item 1).
      const service = clinic.services.find(
        ({ durationMinutes }) =>
          durationMinutes === DEFAULT_APPOINTMENT_MINUTES,
      )
      if (!service) throw new ActionRefusedError(NO_DEFAULT_SERVICE_MESSAGE)
      return sendChange(
        'POST',
        '/appointments',
        {
          professionalId: input.professionalId,
          start: result.start.toISOString(),
          patientName: result.patientName,
          serviceId: service.id,
        },
        { slot: requestedSlotDays(result.start, now) },
      )
    },
  }
}
