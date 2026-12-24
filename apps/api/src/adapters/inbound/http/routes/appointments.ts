/**
 * POST /appointments e DELETE /appointments/:id (API-D-14, API-D-17). A rota
 * lê o corpo, valida, chama o caso de uso e formata a saída; regra nenhuma
 * mora aqui. Os dois devolvem a consulta no mesmo formato.
 */
import { Hono, type Context } from 'hono'
import type { BookAppointment } from '../../../../application/book-appointment'
import type { CancelAppointment } from '../../../../application/cancel-appointment'
import type { Appointment } from '../../../../application/ports/repositories'
import type { AppointmentStatus } from '../../../../domain/availability'
import { formatInstant } from '../../../../domain/clinic-time'
import {
  errorResponse,
  invalidJsonResponse,
  validationErrorResponse,
} from '../errors'
import {
  appointmentParamsSchema,
  bookAppointmentBodySchema,
  cancelAppointmentBodySchema,
} from '../schemas'

export interface AppointmentResponse {
  id: string
  professionalId: string
  patientName: string
  /** ISO 8601 com o offset da clínica naquele instante, nunca 'Z'. */
  start: string
  end: string
  durationMinutes: number
  serviceId: string | null
  status: AppointmentStatus
  cancelledAt: string | null
  cancellationReason: string | null
  /** Encaixe (API-D-22): fica `null` até a fase B6. */
  override: null
}

/** O formato único da consulta nas respostas (API-D-14, item 5). */
function formatAppointment(
  appointment: Appointment,
  timeZone: string,
): AppointmentResponse {
  return {
    id: appointment.id,
    professionalId: appointment.professionalId,
    patientName: appointment.patientName,
    start: formatInstant(appointment.start, timeZone),
    end: formatInstant(appointment.end, timeZone),
    durationMinutes: appointment.durationMinutes,
    serviceId: appointment.serviceId,
    status: appointment.status,
    cancelledAt: appointment.cancelledAt
      ? formatInstant(appointment.cancelledAt, timeZone)
      : null,
    cancellationReason: appointment.cancellationReason,
    override: null,
  }
}

type JsonBody = { ok: true; value: unknown } | { ok: false }

/**
 * Lê o corpo como JSON sem olhar o `content-type`. Corpo vazio vira
 * `undefined`, para cada rota decidir o que ele significa; texto que não é
 * JSON volta como falha, e a rota responde 400 em vez de deixar virar 500.
 */
async function readJsonBody(c: Context): Promise<JsonBody> {
  const text = await c.req.text()
  if (text.trim() === '') return { ok: true, value: undefined }
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false }
  }
}

export function appointmentRoutes(
  bookAppointment: BookAppointment,
  cancelAppointment: CancelAppointment,
): Hono {
  const routes = new Hono()

  routes.post('/appointments', async (c) => {
    const json = await readJsonBody(c)
    if (!json.ok) return invalidJsonResponse(c)
    // Corpo vazio falha como "não é objeto", sem apontar campo.
    const body = bookAppointmentBodySchema.safeParse(json.value)
    if (!body.success) return validationErrorResponse(c, body.error)

    const result = await bookAppointment(body.data)
    if (!result.ok) return errorResponse(c, result.error)

    const { appointment, timeZone } = result
    c.header('Location', `/appointments/${appointment.id}`)
    return c.json(formatAppointment(appointment, timeZone), 201)
  })

  routes.delete('/appointments/:id', async (c) => {
    const params = appointmentParamsSchema.safeParse(c.req.param())
    if (!params.success) return validationErrorResponse(c, params.error)
    const json = await readJsonBody(c)
    if (!json.ok) return invalidJsonResponse(c)
    // Sem corpo é como `{}`: o motivo é que falta, e o erro aponta `reason`.
    const body = cancelAppointmentBodySchema.safeParse(
      json.value === undefined ? {} : json.value,
    )
    if (!body.success) return validationErrorResponse(c, body.error)

    const result = await cancelAppointment({
      appointmentId: params.data.id,
      reason: body.data.reason,
    })
    if (!result.ok) return errorResponse(c, result.error)

    return c.json(formatAppointment(result.appointment, result.timeZone))
  })

  return routes
}
