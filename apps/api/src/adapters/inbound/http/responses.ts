/**
 * Schemas Zod das respostas de sucesso (API-D-13, API-D-14). Não validam nada
 * em tempo de execução: servem de fonte para os tipos que as rotas devolvem e
 * para o documento OpenAPI (API-D-23). Como o tipo sai do schema, um campo
 * novo na resposta não compila enquanto não entrar aqui, e o documento não
 * fica para trás.
 */
import { z } from 'zod'
import { OVERRIDABLE_REJECTION_CODES } from '../../../application/ports/repositories'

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

/** A consulta, no mesmo formato no `POST` e no `DELETE` (API-D-14, item 5). */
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
    status: z.enum(['scheduled', 'cancelled']).meta({
      description: 'scheduled (marcada) ou cancelled (cancelada).',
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
  .meta({ description: 'Consulta marcada ou cancelada.' })

export type AppointmentResponse = z.infer<typeof appointmentResponseSchema>
