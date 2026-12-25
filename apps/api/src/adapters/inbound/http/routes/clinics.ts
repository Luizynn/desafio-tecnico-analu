/**
 * GET /clinics/:clinicId e GET /clinics/:clinicId/appointments (API-D-29). A
 * rota valida a entrada, chama o caso de uso e formata a saída; regra nenhuma
 * mora aqui. As duas só leem.
 */
import { Hono } from 'hono'
import type { GetClinic } from '../../../../application/get-clinic'
import type { ListAppointments } from '../../../../application/list-appointments'
import { formatInstant } from '../../../../domain/clinic-time'
import { errorResponse, validationErrorResponse } from '../errors'
import {
  formatAppointment,
  type ClinicAppointmentsResponse,
  type ClinicResponse,
} from '../responses'
import { clinicAppointmentsQuerySchema, clinicParamsSchema } from '../schemas'

export function clinicRoutes(
  getClinic: GetClinic,
  listAppointments: ListAppointments,
): Hono {
  const routes = new Hono()

  routes.get('/clinics/:clinicId', async (c) => {
    const params = clinicParamsSchema.safeParse(c.req.param())
    if (!params.success) return validationErrorResponse(c, params.error)

    const result = await getClinic({ clinicId: params.data.clinicId })
    if (!result.ok) return errorResponse(c, result.error)

    const { clinic, now, professionals, services } = result
    // Campo a campo: sem `clinicId` nos itens e sem os bloqueios da clínica.
    const body: ClinicResponse = {
      id: clinic.id,
      name: clinic.name,
      timeZone: clinic.timeZone,
      now: formatInstant(now, clinic.timeZone),
      minNoticeMinutes: clinic.minNoticeMinutes,
      horizonDays: clinic.horizonDays,
      professionals: professionals.map(
        ({ id, name, specialty, durationMinutes }) => ({
          id,
          name,
          specialty,
          durationMinutes,
        }),
      ),
      services: services.map(({ id, name, durationMinutes }) => ({
        id,
        name,
        durationMinutes,
      })),
    }
    return c.json(body)
  })

  routes.get('/clinics/:clinicId/appointments', async (c) => {
    const params = clinicParamsSchema.safeParse(c.req.param())
    if (!params.success) return validationErrorResponse(c, params.error)
    const query = clinicAppointmentsQuerySchema.safeParse(c.req.query())
    if (!query.success) return validationErrorResponse(c, query.error)

    const result = await listAppointments({
      clinicId: params.data.clinicId,
      ...query.data,
    })
    if (!result.ok) return errorResponse(c, result.error)

    const body: ClinicAppointmentsResponse = {
      appointments: result.appointments.map((appointment) =>
        formatAppointment(appointment, result.timeZone),
      ),
    }
    return c.json(body)
  })

  return routes
}
