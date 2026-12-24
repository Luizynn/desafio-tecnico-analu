/**
 * Schemas Zod da entrada HTTP (API-D-02, API-D-12). Validam forma e formato;
 * a regra do período fica em `validatePeriod`, a mesma função pura que o caso
 * de uso usa, para as duas camadas nunca discordarem.
 */
import { z } from 'zod'
import { validatePeriod } from '../../../application/get-availability'

const requiredDate = (field: 'from' | 'to') =>
  z.string({ error: `Informe ${field} no formato AAAA-MM-DD.` })

/**
 * `serviceId` opcional (API-D-21). Qualquer texto serve, como nos outros ids:
 * mal formado ou vazio vira 404 `SERVICE_NOT_FOUND` pelo caso de uso, nunca
 * 400 (API-D-15, item 3).
 */
const optionalServiceId = z.string({ error: 'serviceId precisa ser texto.' })

/**
 * Query do `GET /professionals/:id/availability`. Parâmetros desconhecidos são
 * ignorados. O refinamento só roda com `from` e `to` presentes; cada problema
 * do período sai no campo certo.
 */
export const availabilityQuerySchema = z
  .object({
    from: requiredDate('from'),
    to: requiredDate('to'),
    serviceId: optionalServiceId.optional(),
  })
  .superRefine(({ from, to }, context) => {
    const period = validatePeriod(from, to)
    if (period.ok) return
    for (const issue of period.details)
      context.addIssue({
        code: 'custom',
        path: [issue.field],
        message: issue.message,
      })
  })

/**
 * Qualquer texto serve de id: um id mal formado é tratado como inexistente e
 * vira 404 pelo repositório, nunca 400 (API-D-15, item 3).
 */
export const professionalParamsSchema = z.object({ id: z.string() })

/**
 * Segundos e fração do texto, já validado como ISO 8601, todos zero. Confere o
 * texto, e não o `Date`, porque o `Date` descarta o que passa do milissegundo
 * (`09:00:00.0001` viraria um `09:00:00` válido).
 */
const ZERO_SECONDS = /:00(?:\.0+)?(?:Z|[+-]\d{2}:\d{2})$/

/**
 * `start` do `POST` (API-D-14, item 2): ISO 8601 com offset ou `Z`, data e
 * hora que existem e segundos zerados. Sai como `Date`, o instante que o caso
 * de uso espera; offsets diferentes do mesmo instante dão o mesmo `Date`.
 */
const appointmentStart = z.iso
  .datetime({
    offset: true,
    error:
      'Informe start em ISO 8601 com offset, como 2027-03-02T09:00:00-03:00.',
    // Sem isto o regex abaixo também roda e soma um segundo detalhe enganoso.
    abort: true,
  })
  .regex(ZERO_SECONDS, {
    error: 'start precisa ter segundos e milissegundos zerados.',
  })
  .transform((value) => new Date(value))

/** Texto aparado nas pontas, com o tamanho conferido depois de aparar. */
const trimmedText = (field: string, min: number, max: number) => {
  const length = `${field} precisa ter de ${min} a ${max} caracteres, sem contar os espaços das pontas.`
  return z
    .string({ error: `Informe ${field}.` })
    .trim()
    .min(min, { error: length })
    .max(max, { error: length })
}

/** Corpo que não é objeto (`null`, lista, texto) sai sem campo (API-D-15). */
const BODY_NOT_OBJECT = 'O corpo precisa ser um objeto JSON.'

/**
 * Corpo do `POST /appointments` (API-D-14). Campos desconhecidos são
 * ignorados; `override` entra na fase B6. Um `professionalId` mal formado
 * passa e vira 404 pelo repositório. `serviceId` ausente ou `null` é "sem
 * serviço" e sai como `undefined`, o que o caso de uso espera.
 */
export const bookAppointmentBodySchema = z.object(
  {
    professionalId: z.string({ error: 'Informe professionalId.' }),
    start: appointmentStart,
    patientName: trimmedText('patientName', 1, 120),
    serviceId: optionalServiceId
      .nullish()
      .transform((value) => value ?? undefined),
  },
  { error: BODY_NOT_OBJECT },
)

/** Corpo do `DELETE /appointments/:id` (API-D-17, item 6). */
export const cancelAppointmentBodySchema = z.object(
  { reason: trimmedText('reason', 3, 200) },
  { error: BODY_NOT_OBJECT },
)

/** Como no profissional, id mal formado é consulta inexistente: 404. */
export const appointmentParamsSchema = z.object({ id: z.string() })
