/**
 * Schemas Zod da entrada HTTP (API-D-02, API-D-12). Validam forma e formato;
 * a regra do período fica em `validatePeriod`, a mesma função pura que o caso
 * de uso usa, para as duas camadas nunca discordarem.
 *
 * São também a fonte do documento OpenAPI (API-D-23, `openapi.ts`). O `.meta`
 * só acrescenta a descrição que vai para o documento; não muda a validação.
 */
import { z } from 'zod'
import {
  MAX_PERIOD_DAYS,
  validatePeriod,
} from '../../../application/get-availability'
import { TARGET_STATUSES } from '../../../domain/transitions'

const requiredDate = (field: 'from' | 'to', description: string) =>
  z.string({ error: `Informe ${field} no formato AAAA-MM-DD.` }).meta({
    description: `${description} Data real AAAA-MM-DD do calendário da clínica, inclusiva. O período vai de 1 a ${MAX_PERIOD_DAYS} dias, contando from e to.`,
    examples: ['2027-03-02'],
  })

/**
 * `serviceId` opcional (API-D-21). Qualquer texto serve, como nos outros ids:
 * mal formado ou vazio vira 404 `SERVICE_NOT_FOUND` pelo caso de uso, nunca
 * 400 (API-D-15, item 3).
 */
const optionalServiceId = z
  .string({ error: 'serviceId precisa ser texto.' })
  .meta({
    description:
      'Serviço opcional; a duração dele substitui a do profissional. Inexistente dá 404 SERVICE_NOT_FOUND.',
  })

/**
 * `from` e `to` de um período (API-D-12). O refinamento só roda com os dois
 * presentes; cada problema do período sai no campo certo.
 */
const periodFields = {
  from: requiredDate('from', 'Primeiro dia do período.'),
  to: requiredDate('to', 'Último dia do período.'),
}

function refinePeriod(
  { from, to }: { from: string; to: string },
  context: z.RefinementCtx,
): void {
  const period = validatePeriod(from, to)
  if (period.ok) return
  for (const issue of period.details)
    context.addIssue({
      code: 'custom',
      path: [issue.field],
      message: issue.message,
    })
}

/**
 * Query do `GET /professionals/:id/availability`. Parâmetros desconhecidos são
 * ignorados.
 */
export const availabilityQuerySchema = z
  .object({
    ...periodFields,
    serviceId: optionalServiceId.optional(),
  })
  .superRefine(refinePeriod)

/**
 * Query do `GET /clinics/:clinicId/appointments` (API-D-29, item 3): o mesmo
 * período do GET de disponibilidade. Parâmetros desconhecidos são ignorados.
 */
export const clinicAppointmentsQuerySchema = z
  .object(periodFields)
  .superRefine(refinePeriod)

/** Como nos outros ids, mal formado é clínica inexistente: 404. */
export const clinicParamsSchema = z.object({
  clinicId: z.string().meta({
    description: 'Id da clínica. Inexistente dá 404 CLINIC_NOT_FOUND.',
  }),
})

/**
 * Qualquer texto serve de id: um id mal formado é tratado como inexistente e
 * vira 404 pelo repositório, nunca 400 (API-D-15, item 3).
 */
export const professionalParamsSchema = z.object({
  id: z.string().meta({
    description:
      'Id do profissional. Inexistente dá 404 PROFESSIONAL_NOT_FOUND.',
  }),
})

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
  .meta({
    description:
      'Início da consulta em ISO 8601 com offset ou Z, segundos e milissegundos zerados, como 2027-03-02T09:00:00-03:00.',
  })

/** Texto aparado nas pontas, com o tamanho conferido depois de aparar. */
const trimmedText = (
  field: string,
  min: number,
  max: number,
  description: string,
) => {
  const length = `${field} precisa ter de ${min} a ${max} caracteres, sem contar os espaços das pontas.`
  return z
    .string({ error: `Informe ${field}.` })
    .trim()
    .min(min, { error: length })
    .max(max, { error: length })
    .meta({
      description: `${description} De ${min} a ${max} caracteres, contados depois de aparar os espaços das pontas.`,
    })
}

/** Corpo que não é objeto (`null`, lista, texto) sai sem campo (API-D-15). */
const BODY_NOT_OBJECT = 'O corpo precisa ser um objeto JSON.'

/**
 * Encaixe do `POST` (API-D-22, item 1). Só o motivo vem do cliente: as regras
 * ignoradas e o instante são do servidor, e campos a mais aqui dentro são
 * ignorados como no resto do corpo.
 */
const overrideBody = z.object(
  {
    reason: trimmedText(
      'override.reason',
      3,
      200,
      'Por que a consulta é marcada fora das regras.',
    ),
  },
  { error: 'override precisa ser um objeto com reason.' },
)

/**
 * Corpo do `POST /appointments` (API-D-14). Campos desconhecidos são
 * ignorados. Um `professionalId` mal formado passa e vira 404 pelo
 * repositório. `serviceId` e `override` ausentes ou `null` são "sem serviço"
 * e "sem encaixe" e saem como `undefined`, o que o caso de uso espera.
 */
export const bookAppointmentBodySchema = z.object(
  {
    professionalId: z.string({ error: 'Informe professionalId.' }).meta({
      description:
        'Id do profissional. Inexistente dá 404 PROFESSIONAL_NOT_FOUND.',
    }),
    start: appointmentStart,
    patientName: trimmedText('patientName', 1, 120, 'Nome do paciente.'),
    serviceId: optionalServiceId
      .nullish()
      .transform((value) => value ?? undefined)
      .meta({
        description:
          'Serviço opcional; ausente ou null é sem serviço. A duração dele substitui a do profissional. Inexistente dá 404 SERVICE_NOT_FOUND.',
      }),
    override: overrideBody
      .nullish()
      .transform((value) => value ?? undefined)
      .meta({
        description:
          'Encaixe opcional (API-D-22); ausente ou null é marcação comum. Com ele, a consulta é marcada mesmo fora da antecedência, do horizonte, dos bloqueios ou do expediente, e a resposta registra as regras ignoradas. Nunca no passado nem em horário ocupado.',
      }),
  },
  { error: BODY_NOT_OBJECT },
)

/** Corpo do `DELETE /appointments/:id` (API-D-17, item 6). */
export const cancelAppointmentBodySchema = z.object(
  { reason: trimmedText('reason', 3, 200, 'Motivo do cancelamento.') },
  { error: BODY_NOT_OBJECT },
)

/** Como no profissional, id mal formado é consulta inexistente: 404. */
export const appointmentParamsSchema = z.object({
  id: z.string().meta({
    description: 'Id da consulta. Inexistente dá 404 APPOINTMENT_NOT_FOUND.',
  }),
})

/**
 * Corpo do `POST /appointments/:id/status` (API-D-25, item 1). Só os três
 * status que a mudança aceita; `scheduled` e `cancelled` também são recusados
 * aqui, porque voltar a aguardar é remarcar e cancelar é o `DELETE`.
 */
export const changeStatusBodySchema = z.object(
  {
    status: z
      .enum(TARGET_STATUSES, {
        error: `Informe status: ${TARGET_STATUSES.join(', ')}.`,
      })
      .meta({
        description:
          'confirmed (confirmar), completed (realizada) ou no_show (não compareceu).',
      }),
  },
  { error: BODY_NOT_OBJECT },
)

/**
 * Corpo do `POST /appointments/:id/reschedule` (API-D-27, item 1): o `start`
 * no mesmo formato do `POST /appointments`.
 */
export const rescheduleAppointmentBodySchema = z.object(
  { start: appointmentStart },
  { error: BODY_NOT_OBJECT },
)
