/**
 * POST /appointments, DELETE /appointments/:id (API-D-14, API-D-17, API-D-26),
 * POST /appointments/:id/status (API-D-25), POST /appointments/:id/reschedule
 * (API-D-27) e POST /appointments/:id/undo-cancellation (API-D-28). A rota lê
 * o corpo, valida, chama o caso de uso e formata a saída; regra nenhuma mora
 * aqui. Todas devolvem a consulta no mesmo formato.
 */
import { Hono, type Context } from 'hono'
import type { BookAppointment } from '../../../../application/book-appointment'
import type { CancelAppointment } from '../../../../application/cancel-appointment'
import type { ChangeStatus } from '../../../../application/change-status'
import type { RescheduleAppointment } from '../../../../application/reschedule-appointment'
import type { UndoCancellation } from '../../../../application/undo-cancellation'
import {
  errorResponse,
  invalidJsonResponse,
  validationErrorResponse,
} from '../errors'
import { formatAppointment } from '../responses'
import {
  appointmentParamsSchema,
  bookAppointmentBodySchema,
  cancelAppointmentBodySchema,
  changeStatusBodySchema,
  rescheduleAppointmentBodySchema,
} from '../schemas'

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
  changeStatus: ChangeStatus,
  rescheduleAppointment: RescheduleAppointment,
  undoCancellation: UndoCancellation,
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

  routes.post('/appointments/:id/status', async (c) => {
    const params = appointmentParamsSchema.safeParse(c.req.param())
    if (!params.success) return validationErrorResponse(c, params.error)
    const json = await readJsonBody(c)
    if (!json.ok) return invalidJsonResponse(c)
    // Sem corpo é como `{}`: o que falta é o status, e o erro aponta `status`.
    const body = changeStatusBodySchema.safeParse(
      json.value === undefined ? {} : json.value,
    )
    if (!body.success) return validationErrorResponse(c, body.error)

    const result = await changeStatus({
      appointmentId: params.data.id,
      status: body.data.status,
    })
    if (!result.ok) return errorResponse(c, result.error)

    return c.json(formatAppointment(result.appointment, result.timeZone))
  })

  routes.post('/appointments/:id/reschedule', async (c) => {
    const params = appointmentParamsSchema.safeParse(c.req.param())
    if (!params.success) return validationErrorResponse(c, params.error)
    const json = await readJsonBody(c)
    if (!json.ok) return invalidJsonResponse(c)
    // Como no `POST /appointments`, corpo vazio falha como "não é objeto",
    // sem apontar campo.
    const body = rescheduleAppointmentBodySchema.safeParse(json.value)
    if (!body.success) return validationErrorResponse(c, body.error)

    const result = await rescheduleAppointment({
      appointmentId: params.data.id,
      start: body.data.start,
    })
    if (!result.ok) return errorResponse(c, result.error)

    return c.json(formatAppointment(result.appointment, result.timeZone))
  })

  // Sem corpo (API-D-28, item 1): o que vier no corpo é ignorado, porque a
  // tela manda só o id e o status de volta é o que o banco guardou.
  routes.post('/appointments/:id/undo-cancellation', async (c) => {
    const params = appointmentParamsSchema.safeParse(c.req.param())
    if (!params.success) return validationErrorResponse(c, params.error)

    const result = await undoCancellation({ appointmentId: params.data.id })
    if (!result.ok) return errorResponse(c, result.error)

    return c.json(formatAppointment(result.appointment, result.timeZone))
  })

  return routes
}
