/**
 * Adaptador HTTP da `AgendaApi` (história 08). Só a assinatura: a leitura é a
 * tarefa R-T2 e as alterações são a R-T7.
 */
import type { AgendaApi } from './api'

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

export function createHttpApi(options: HttpApiOptions): HttpAgendaApi {
  void options
  throw new Error('Não implementado')
}
