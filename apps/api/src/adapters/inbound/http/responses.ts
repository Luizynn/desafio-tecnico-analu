/**
 * Schemas Zod das respostas de sucesso (API-D-13, API-D-14, API-D-29). Não
 * validam nada em tempo de execução: servem de fonte para os tipos que as
 * rotas devolvem e para o documento OpenAPI (API-D-23). Como o tipo sai do
 * schema, um campo novo na resposta não compila enquanto não entrar aqui, e o
 * documento não fica para trás.
 *
 * O formatador da consulta (`formatAppointment`) mora aqui também, ao lado do
 * schema dele, porque várias rotas devolvem a consulta no mesmo formato.
 */
import { z } from 'zod'
import {
  OVERRIDABLE_REJECTION_CODES,
  type Appointment,
} from '../../../application/ports/repositories'
import { formatInstant } from '../../../domain/clinic-time'

/** ISO 8601 com o offset da clínica naquele instante, nunca `Z`. */
const clinicInstant = (description: string) =>
  z.string().meta({
    description: `${description} Em ISO 8601 com o offset da clínica naquele instante, nunca Z.`,
    examples: ['2027-03-02T09:00:00-03:00'],
  })

const localDate = (description: string) =>
  z.string().meta({ description, examples: ['2027-03-02'] })

export const slotResponseSchema = z.object({
  time: z.string().meta({
    description: 'Hora HH:MM no relógio de parede da clínica, para exibir.',
    examples: ['09:00'],
  }),
  start: clinicInstant('Início do horário livre.'),
  end: clinicInstant('Fim do horário livre.'),
})

export type SlotResponse = z.infer<typeof slotResponseSchema>

const weekdaySchema = z
  .enum([
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday',
  ])
  .meta({ description: 'Dia da semana da data, em inglês.' })

/** Resposta do `GET /professionals/:id/availability` (API-D-13). */
export const availabilityResponseSchema = z
  .object({
    professionalId: z.string(),
    timeZone: z.string().meta({
      description: 'Fuso IANA da clínica.',
      examples: ['America/Sao_Paulo'],
    }),
    durationMinutes: z.int().positive().meta({
      description:
        'Duração usada nos horários: a do serviço, ou a do profissional sem serviço.',
    }),
    from: localDate('Primeiro dia do período, como pedido.'),
    to: localDate('Último dia do período, como pedido.'),
    days: z
      .array(
        z.object({
          date: localDate('Data no calendário da clínica.'),
          weekday: weekdaySchema,
          slots: z.array(slotResponseSchema),
        }),
      )
      .meta({ description: 'Um item por dia do período, mesmo sem horário.' }),
  })
  .meta({ description: 'Horários livres do profissional no período.' })

export type AvailabilityResponse = z.infer<typeof availabilityResponseSchema>

/** O registro do encaixe (API-D-22, item 4). */
const overrideResponseSchema = z
  .object({
    reason: z.string().meta({ description: 'Motivo informado no encaixe.' }),
    overriddenRules: z.array(z.enum(OVERRIDABLE_REJECTION_CODES)).meta({
      description:
        'Regras que teriam recusado o pedido, na ordem dos motivos de recusa; vazia se nenhuma falhou.',
      examples: [['OUTSIDE_WORKING_HOURS']],
    }),
    at: clinicInstant('Quando o encaixe foi feito.'),
  })
  .nullable()
  .meta({
    description: 'Encaixe (API-D-22); null na consulta marcada sem encaixe.',
  })

/**
 * A consulta, no mesmo formato em todas as rotas que a devolvem (API-D-14,
 * item 5): marcar, cancelar, mudar o status, remarcar, desfazer e a lista da
 * clínica.
 */
export const appointmentResponseSchema = z
  .object({
    id: z.string(),
    professionalId: z.string(),
    patientName: z.string(),
    start: clinicInstant('Início da consulta.'),
    end: clinicInstant('Fim da consulta.'),
    durationMinutes: z.int().positive(),
    serviceId: z
      .string()
      .nullable()
      .meta({ description: 'Serviço da consulta; null quando não há.' }),
    status: z
      .enum(['scheduled', 'confirmed', 'completed', 'no_show', 'cancelled'])
      .meta({
        description:
          'scheduled (aguardando confirmação), confirmed (confirmada), completed (realizada), no_show (não compareceu) ou cancelled (cancelada).',
      }),
    cancelledAt: clinicInstant('Quando a consulta foi cancelada.')
      .nullable()
      .meta({
        description: 'Quando a consulta foi cancelada; null se não foi.',
      }),
    cancellationReason: z.string().nullable().meta({
      description: 'Motivo do cancelamento; null se não foi cancelada.',
    }),
    override: overrideResponseSchema,
  })
  .meta({ description: 'Uma consulta, com o status atual.' })

export type AppointmentResponse = z.infer<typeof appointmentResponseSchema>

/**
 * O formato único da consulta nas respostas (API-D-14, item 5), em todas as
 * rotas que a devolvem.
 */
export function formatAppointment(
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
    override: appointment.override && {
      reason: appointment.override.reason,
      overriddenRules: [...appointment.override.overriddenRules],
      at: formatInstant(appointment.override.at, timeZone),
    },
  }
}

/** Resposta do `GET /clinics/:clinicId` (API-D-29, item 1). */
export const clinicResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    timeZone: z.string().meta({
      description: 'Fuso IANA da clínica.',
      examples: ['America/Sao_Paulo'],
    }),
    now: clinicInstant(
      'Instante do relógio da API, sem milissegundos: o que o front usa como agora.',
    ),
    minNoticeMinutes: z.int().nonnegative().meta({
      description: 'Antecedência mínima para marcar, em minutos.',
    }),
    horizonDays: z.int().nonnegative().meta({
      description: 'Até quantos dias à frente a agenda aceita marcação.',
    }),
    professionals: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          specialty: z.string(),
          durationMinutes: z.int().positive().meta({
            description: 'Duração padrão da consulta do profissional.',
          }),
        }),
      )
      .meta({ description: 'Profissionais da clínica, por nome.' }),
    services: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          durationMinutes: z.int().positive(),
        }),
      )
      .meta({ description: 'Serviços da clínica, por nome.' }),
  })
  .meta({ description: 'A clínica e o que a agenda precisa antes da semana.' })

export type ClinicResponse = z.infer<typeof clinicResponseSchema>

/** Resposta do `GET /clinics/:clinicId/appointments` (API-D-29, item 2). */
export const clinicAppointmentsResponseSchema = z
  .object({
    appointments: z.array(appointmentResponseSchema).meta({
      description:
        'Consultas que começam no período, no calendário da clínica, de todos os status, por início e id.',
    }),
  })
  .meta({ description: 'Consultas da clínica num período.' })

export type ClinicAppointmentsResponse = z.infer<
  typeof clinicAppointmentsResponseSchema
>
