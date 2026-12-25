/**
 * `fetch` falso do adaptador HTTP (CA-4xx, D-90): anota método, URL,
 * cabeçalhos e corpo de cada pedido e responde no formato da história 02 do
 * backend. Sem rede. Pedido que o teste não previu rejeita.
 */
import { expect } from 'vitest'
import type { FetchLike } from '@/lib/http-api'

export const BASE_URL = 'http://localhost:3001'
export const CLINIC_ID = '11111111-1111-4111-8111-111111111111'
export const ANA_ID = '22222222-2222-4222-8222-222222222222'
export const BRUNO_ID = '33333333-3333-4333-8333-333333333333'
export const PAULA_ID = '66666666-6666-4666-8666-000000000001'
export const MARCOS_ID = '66666666-6666-4666-8666-000000000002'

export interface SentRequest {
  readonly method: string
  readonly url: string
  readonly headers: Headers
  readonly body: string | null
  /** Sinal de cancelamento do pedido, para quem simula resposta que não chega. */
  readonly signal: AbortSignal | null
}

export type Handler = (
  request: SentRequest,
) => Response | Promise<Response> | undefined

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function createFakeFetch(handler: Handler) {
  const requests: SentRequest[] = []
  const fakeFetch: FetchLike = async (url, init) => {
    const sent: SentRequest = {
      method: (init?.method ?? 'GET').toUpperCase(),
      url: String(url),
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? init.body : null,
      signal: init?.signal ?? null,
    }
    requests.push(sent)
    const response = handler(sent)
    if (!response) {
      throw new Error(`Pedido não previsto: ${sent.method} ${sent.url}`)
    }
    return response
  }
  return {
    fetch: fakeFetch,
    requests,
    urls: () => requests.map((request) => request.url),
  }
}

/** Leitura: GET sem corpo e sem cabeçalho que o CORS do backend recusaria. */
export function expectPlainGet(request: SentRequest) {
  expect(request.method).toBe('GET')
  expect(request.body).toBeNull()
  expect(
    [...request.headers.keys()].filter((name) => name !== 'accept'),
  ).toEqual([])
}

/** Corpo do `GET /clinics/:id` do seed (API-CA-53). */
export function clinicBody(overrides: Record<string, unknown> = {}) {
  const service = (n: number, name: string, durationMinutes: number) => ({
    id: `77777777-7777-4777-8777-00000000000${n}`,
    name,
    durationMinutes,
  })
  return {
    id: CLINIC_ID,
    name: 'Clínica Exemplo',
    timeZone: 'America/Sao_Paulo',
    now: '2027-02-26T09:00:00-03:00',
    minNoticeMinutes: 120,
    horizonDays: 90,
    professionals: [
      {
        id: ANA_ID,
        name: 'Dra. Ana Exemplo',
        specialty: 'Clínica geral',
        durationMinutes: 30,
      },
      {
        id: BRUNO_ID,
        name: 'Dr. Bruno Fictício',
        specialty: 'Dermatologia',
        durationMinutes: 45,
      },
    ],
    services: [
      service(1, 'Consulta', 30),
      service(3, 'Procedimento', 60),
      service(2, 'Retorno', 15),
    ],
    ...overrides,
  }
}

/** Uma consulta no formato da API-D-14; por padrão, a Paula Reis do seed. */
export function appointmentBody(overrides: Record<string, unknown> = {}) {
  return {
    id: PAULA_ID,
    professionalId: ANA_ID,
    patientName: 'Paula Reis',
    start: '2027-03-01T09:00:00-03:00',
    end: '2027-03-01T09:30:00-03:00',
    durationMinutes: 30,
    serviceId: null,
    status: 'scheduled',
    cancelledAt: null,
    cancellationReason: null,
    override: null,
    ...overrides,
  }
}

/** O Marcos Exemplo do seed, cancelado. */
export function marcosBody() {
  return appointmentBody({
    id: MARCOS_ID,
    patientName: 'Marcos Exemplo',
    start: '2027-03-01T10:00:00-03:00',
    end: '2027-03-01T10:30:00-03:00',
    status: 'cancelled',
    cancelledAt: '2027-02-25T16:00:00-03:00',
    cancellationReason: 'Paciente pediu para remarcar (exemplo fictício)',
  })
}

/**
 * As duas rotas de leitura. A lista devolve as consultas cujo `start` cai
 * entre `from` e `to` (as datas dos testes já estão no fuso da clínica).
 */
export function readRoutes({
  clinic = clinicBody(),
  appointments = [appointmentBody(), marcosBody()],
  baseUrl = BASE_URL,
  clinicId = CLINIC_ID,
} = {}): Handler {
  const clinicUrl = `${baseUrl}/clinics/${clinicId}`
  const listUrl = `${clinicUrl}/appointments`
  return ({ method, url }) => {
    if (method !== 'GET') return undefined
    if (url === clinicUrl) return json(clinic)
    const match =
      /^(.*)\?from=(\d{4}-\d{2}-\d{2})&to=(\d{4}-\d{2}-\d{2})$/.exec(url)
    if (!match || match[1] !== listUrl) return undefined
    const [, , from, to] = match
    return json({
      appointments: appointments.filter((appointment) => {
        const day = appointment.start.slice(0, 10)
        // `start` que não é data passa, para o teste do CA-407.
        return !/^\d{4}-/.test(day) || (day >= from! && day <= to!)
      }),
    })
  }
}

/** Recusa ou erro no envelope do backend (API-D-15). */
export function apiError(
  status: number,
  code: string,
  message: string,
  details?: readonly { field: string; message: string }[],
): Response {
  return json({ error: { code, message, details } }, status)
}

/** Os GET vão para as leituras; o resto (as alterações), para `changes`. */
export function apiRoutes(
  changes: Handler,
  reads: Handler = readRoutes(),
): Handler {
  return (request) =>
    request.method === 'GET' ? reads(request) : changes(request)
}

/** Só os pedidos de alteração que chegaram ao servidor. */
export function sentChanges(server: { readonly requests: SentRequest[] }) {
  return server.requests.filter((request) => request.method !== 'GET')
}

/** Resposta que nunca chega; rejeita se o pedido for abortado, como o `fetch`. */
export function hang({ signal }: SentRequest): Promise<Response> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () =>
      reject(new DOMException('Pedido abortado', 'AbortError')),
    )
  })
}
