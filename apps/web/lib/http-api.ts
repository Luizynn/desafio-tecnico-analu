/**
 * Adaptador HTTP da `AgendaApi` (história 08, D-82). É o único lugar que
 * conhece o formato do backend (`apps/api`): a tela, as regras e os testes
 * continuam falando só o modelo do front.
 *
 * Leituras (R-T2):
 * - `GET /clinics/:clinicId` traz o fuso, o relógio, os profissionais e os
 *   serviços. É lido uma vez, antes de qualquer consulta, e a promessa fica
 *   guardada (chamadas ao mesmo tempo dividem o mesmo pedido). Se falhar, a
 *   promessa é descartada e a chamada seguinte tenta de novo.
 * - `GET /clinics/:clinicId/appointments?from&to` traz a semana.
 * - Clínica fora do fuso de São Paulo: as leituras rejeitam como erro de
 *   carga sem pedir consulta (D-82, item 7). `getClinic` ainda resolve, para o
 *   aviso de modo dizer o motivo (D-81, item 3).
 *
 * Só o `fetch` recebido é usado (D-90), e os pedidos de leitura levam só o
 * cabeçalho `Accept`, que não dispara preflight de CORS.
 *
 * As alterações são da tarefa R-T7: até lá, `applyAppointmentAction` rejeita
 * e o adaptador não define `undoCancellation` nem `createAppointment` (a tela
 * esconde "Desfazer" e "Nova consulta").
 */
import { LOAD_ERROR_MESSAGE, SAVE_ERROR_MESSAGE, type AgendaApi } from './api'
import { CLINIC_TIME_ZONE } from './clinic-time'
import type { Appointment, Professional, Status } from './types'
import { weekDays, type DayKey } from './week'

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
const STATUS_FROM_API: Readonly<Record<string, Status>> = {
  scheduled: 'awaiting_confirmation',
  confirmed: 'confirmed',
  completed: 'completed',
  cancelled: 'cancelled',
  no_show: 'no_show',
}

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
 * Uma consulta da API no modelo do front (D-82, itens 1 a 5), ou `null` se o
 * front não a entende (status fora dos cinco, `start` que não é data ou campo
 * faltando): ela fica de fora da lista (item 8, D-11).
 */
export function toAppointment(body: unknown): Appointment | null {
  if (!isRecord(body)) return null
  const { id, patientName, professionalId, start, durationMinutes } = body
  const status = isString(body.status)
    ? STATUS_FROM_API[body.status]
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
  // UTC (D-01). `Date.parse` não depende do fuso do processo para um texto
  // com offset, então o resultado é o mesmo com qualquer `TZ`.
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

export function createHttpApi(options: HttpApiOptions): HttpAgendaApi {
  const { clinicId, fetch } = options
  const clinicUrl = `${trimTrailingSlashes(options.baseUrl)}/clinics/${encodeURIComponent(clinicId)}`

  /**
   * Um GET de leitura. Rede fora, resposta que não é 2xx e corpo que não é
   * JSON viram o mesmo erro de carga da fake, e a tela mostra o bloco de erro
   * de sempre.
   */
  async function getJson(url: string): Promise<unknown> {
    let response: Response
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
    } catch {
      throw new Error(LOAD_ERROR_MESSAGE)
    }
    if (!response.ok) throw new Error(LOAD_ERROR_MESSAGE)
    try {
      return await response.json()
    } catch {
      throw new Error(LOAD_ERROR_MESSAGE)
    }
  }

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

    // Alterações: tarefa R-T7. Rejeitar com o erro de salvar faz a tela
    // voltar atrás com os textos de sempre (D-28), sem enviar nada.
    async applyAppointmentAction() {
      throw new Error(SAVE_ERROR_MESSAGE)
    },
  }
}
