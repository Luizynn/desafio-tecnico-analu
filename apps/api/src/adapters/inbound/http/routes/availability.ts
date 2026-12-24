/**
 * GET /professionals/:id/availability (API-D-12, API-D-13). A rota valida a
 * entrada, chama o caso de uso e formata a saída; regra nenhuma mora aqui.
 */
import { Hono } from 'hono'
import type { GetAvailability } from '../../../../application/get-availability'
import type { DayAvailability } from '../../../../domain/availability'
import {
  formatInstant,
  toWallClock,
  weekdayOf,
  type LocalDate,
  type Weekday,
} from '../../../../domain/clinic-time'
import { errorResponse, validationErrorResponse } from '../errors'
import { availabilityQuerySchema, professionalParamsSchema } from '../schemas'

export interface SlotResponse {
  /** 'HH:MM' do relógio de parede da clínica, para exibir. */
  time: string
  /** ISO 8601 com o offset da clínica naquele instante, nunca 'Z'. */
  start: string
  end: string
}

export interface AvailabilityResponse {
  professionalId: string
  timeZone: string
  durationMinutes: number
  from: LocalDate
  to: LocalDate
  days: { date: LocalDate; weekday: Weekday; slots: SlotResponse[] }[]
}

/** Formato da API-D-13. O domínio devolve instantes; o texto sai daqui. */
function formatDays(
  days: readonly DayAvailability[],
  timeZone: string,
): AvailabilityResponse['days'] {
  return days.map((day) => ({
    date: day.date,
    weekday: weekdayOf(day.date),
    slots: day.slots.map((slot) => ({
      time: toWallClock(slot.start, timeZone).time,
      start: formatInstant(slot.start, timeZone),
      end: formatInstant(slot.end, timeZone),
    })),
  }))
}

export function availabilityRoutes(getAvailability: GetAvailability): Hono {
  const routes = new Hono()

  routes.get('/professionals/:id/availability', async (c) => {
    const params = professionalParamsSchema.safeParse(c.req.param())
    if (!params.success) return validationErrorResponse(c, params.error)
    const query = availabilityQuerySchema.safeParse(c.req.query())
    if (!query.success) return validationErrorResponse(c, query.error)

    const result = await getAvailability({
      professionalId: params.data.id,
      ...query.data,
    })
    if (!result.ok) return errorResponse(c, result.error)

    const body: AvailabilityResponse = {
      professionalId: result.professionalId,
      timeZone: result.timeZone,
      durationMinutes: result.durationMinutes,
      from: result.from,
      to: result.to,
      days: formatDays(result.days, result.timeZone),
    }
    return c.json(body)
  })

  return routes
}
