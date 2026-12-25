/**
 * Documento OpenAPI 3.1 da API (API-D-23, API-CA-46). Sai dos mesmos schemas
 * Zod da validação (`schemas.ts`) e das respostas (`responses.ts`), pelo
 * `z.toJSONSchema` do próprio Zod 4, que gera JSON Schema 2020-12: o dialeto
 * do OpenAPI 3.1. Assim o documento não tem como discordar da validação.
 *
 * Os códigos de erro de cada rota saem dos tipos de resultado dos casos de
 * uso, e o status de cada código sai de `STATUS_BY_CODE`, o mesmo mapa que
 * monta as respostas de erro (API-D-15, API-D-16).
 */
import { z } from 'zod'
import type { BookAppointmentResult } from '../../../application/book-appointment'
import type { CancelAppointmentResult } from '../../../application/cancel-appointment'
import type { ChangeStatusResult } from '../../../application/change-status'
import type { GetAvailabilityResult } from '../../../application/get-availability'
import type { GetClinicResult } from '../../../application/get-clinic'
import type { ListAppointmentsResult } from '../../../application/list-appointments'
import type { RescheduleAppointmentResult } from '../../../application/reschedule-appointment'
import type { UndoCancellationResult } from '../../../application/undo-cancellation'
import { STATUS_BY_CODE, type ApplicationError } from './errors'
import {
  appointmentResponseSchema,
  availabilityResponseSchema,
  clinicAppointmentsResponseSchema,
  clinicResponseSchema,
} from './responses'
import {
  appointmentParamsSchema,
  availabilityQuerySchema,
  bookAppointmentBodySchema,
  cancelAppointmentBodySchema,
  changeStatusBodySchema,
  clinicAppointmentsQuerySchema,
  clinicParamsSchema,
  professionalParamsSchema,
  rescheduleAppointmentBodySchema,
} from './schemas'

type JsonSchema = Record<string, unknown>

interface JsonObjectSchema {
  properties?: Record<string, JsonSchema>
  required?: string[]
}

type ErrorCode = ApplicationError['code']

/** Os códigos de erro que um caso de uso pode devolver. */
type FailureCode<Result> =
  Extract<Result, { ok: false }> extends {
    error: { code: infer Code }
  }
    ? Code
    : never

/**
 * Lista exaustiva de códigos. Com o tipo explícito, o objeto não compila se
 * faltar um código que o caso de uso devolve ou sobrar um que ele não devolve.
 */
const codes = <Code extends ErrorCode>(all: Record<Code, true>): Code[] =>
  Object.keys(all) as Code[]

// `VALIDATION_ERROR` também sai da própria rota, quando o Zod recusa a entrada.
const AVAILABILITY_ERRORS = codes<
  'VALIDATION_ERROR' | FailureCode<GetAvailabilityResult>
>({
  VALIDATION_ERROR: true,
  PROFESSIONAL_NOT_FOUND: true,
  SERVICE_NOT_FOUND: true,
})

const BOOK_ERRORS = codes<
  'VALIDATION_ERROR' | FailureCode<BookAppointmentResult>
>({
  VALIDATION_ERROR: true,
  PROFESSIONAL_NOT_FOUND: true,
  SERVICE_NOT_FOUND: true,
  SLOT_TAKEN: true,
  IN_THE_PAST: true,
  TOO_SOON: true,
  BEYOND_HORIZON: true,
  CLINIC_BLOCKED: true,
  PROFESSIONAL_BLOCKED: true,
  OUTSIDE_WORKING_HOURS: true,
})

const CANCEL_ERRORS = codes<
  'VALIDATION_ERROR' | FailureCode<CancelAppointmentResult>
>({
  VALIDATION_ERROR: true,
  APPOINTMENT_NOT_FOUND: true,
  TRANSITION_NOT_ALLOWED: true,
})

// Leituras da agenda (API-D-29). A da clínica não valida nada além do id, que
// mal formado é clínica inexistente; a do período valida from e to.
const CLINIC_ERRORS = codes<FailureCode<GetClinicResult>>({
  CLINIC_NOT_FOUND: true,
})

const CLINIC_APPOINTMENTS_ERRORS = codes<
  'VALIDATION_ERROR' | FailureCode<ListAppointmentsResult>
>({
  VALIDATION_ERROR: true,
  CLINIC_NOT_FOUND: true,
})

const STATUS_ERRORS = codes<
  'VALIDATION_ERROR' | FailureCode<ChangeStatusResult>
>({
  VALIDATION_ERROR: true,
  APPOINTMENT_NOT_FOUND: true,
  TRANSITION_NOT_ALLOWED: true,
})

const RESCHEDULE_ERRORS = codes<
  'VALIDATION_ERROR' | FailureCode<RescheduleAppointmentResult>
>({
  VALIDATION_ERROR: true,
  APPOINTMENT_NOT_FOUND: true,
  TRANSITION_NOT_ALLOWED: true,
  SAME_START: true,
  SLOT_TAKEN: true,
  IN_THE_PAST: true,
  TOO_SOON: true,
  BEYOND_HORIZON: true,
  CLINIC_BLOCKED: true,
  PROFESSIONAL_BLOCKED: true,
  OUTSIDE_WORKING_HOURS: true,
})

// Sem corpo e sem 400: o id é qualquer texto, e o mal formado dá 404.
const UNDO_ERRORS = codes<FailureCode<UndoCancellationResult>>({
  APPOINTMENT_NOT_FOUND: true,
  UNDO_NOT_ALLOWED: true,
  SLOT_TAKEN: true,
})

const STATUS_DESCRIPTIONS: Record<number, string> = {
  400: 'Entrada inválida. details aponta cada campo com problema.',
  404: 'Recurso não encontrado.',
  409: 'Conflito com o estado atual: horário já ocupado por outra consulta, status que não deixa a mudança ou cancelamento que não pode mais ser desfeito.',
  422: 'Pedido bem formado que a regra de agenda recusa, ou remarcação para o mesmo início.',
  500: 'Erro inesperado. A resposta não traz detalhe interno.',
}

/** JSON Schema de um schema Zod, sem o `$schema`, que o OpenAPI já define. */
function toJsonSchema(
  schema: z.ZodType,
  io: 'input' | 'output',
): JsonSchema & JsonObjectSchema {
  // Entrada: o que o cliente manda, antes dos `transform` (o `start` é texto,
  // não `Date`). Saída: o que a API devolve.
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema, { io })
  return json as JsonSchema & JsonObjectSchema
}

/** Cada campo de um schema de objeto vira um parâmetro do OpenAPI. */
function parametersOf(schema: z.ZodType, location: 'path' | 'query') {
  const { properties = {}, required = [] } = toJsonSchema(schema, 'input')
  return Object.entries(properties).map(([name, property]) => {
    const { description, ...propertySchema } = property
    return {
      name,
      in: location,
      // O OpenAPI exige `required: true` em todo parâmetro de caminho.
      required: location === 'path' || required.includes(name),
      ...(typeof description === 'string' ? { description } : {}),
      schema: propertySchema,
    }
  })
}

function jsonContent(schema: JsonSchema) {
  return { 'application/json': { schema } }
}

const errorDetailSchema = z.object({
  field: z.string().meta({
    description:
      'Campo com problema, como from ou patientName; vazio quando o problema é o corpo inteiro.',
  }),
  message: z.string(),
})

/** O envelope de erro (API-D-15), só com os códigos daquele status. */
function errorEnvelopeSchema(statusCodes: [string, ...string[]]) {
  const withDetails = statusCodes.includes('VALIDATION_ERROR')
  return z.object({
    error: z.object({
      code: z.enum(statusCodes),
      message: z.string().meta({ description: 'Texto em português.' }),
      ...(withDetails ? { details: z.array(errorDetailSchema) } : {}),
    }),
  })
}

/** Respostas de erro de uma rota, agrupadas por status, mais o 500. */
function errorResponses(routeCodes: ErrorCode[]) {
  const byStatus = new Map<number, [string, ...string[]]>()
  for (const code of routeCodes) {
    const status = STATUS_BY_CODE[code]
    const listed = byStatus.get(status)
    if (listed) listed.push(code)
    else byStatus.set(status, [code])
  }
  byStatus.set(500, ['INTERNAL_ERROR'])

  return Object.fromEntries(
    [...byStatus].map(([status, statusCodes]) => [
      String(status),
      {
        description: STATUS_DESCRIPTIONS[status] ?? 'Erro.',
        content: jsonContent(
          toJsonSchema(errorEnvelopeSchema(statusCodes), 'output'),
        ),
      },
    ]),
  )
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })

const DESCRIPTION = `Motor de disponibilidade de agenda: consulta horários livres, marca e cancela consultas, muda o status, remarca e desfaz o cancelamento, e lê a clínica e as consultas de um período para a agenda.

Uma consulta tem cinco status: scheduled (aguardando confirmação), confirmed (confirmada), completed (realizada), no_show (não compareceu) e cancelled (cancelada). Só a cancelada libera o horário.

Datas e horas seguem o fuso da clínica (por exemplo America/Sao_Paulo): as datas são do calendário dela e os instantes saem em ISO 8601 com o offset dela. Todo erro sai no envelope { error: { code, message } }; só VALIDATION_ERROR traz details. Rota que não existe responde 404 NOT_FOUND no mesmo envelope.

Dados de exemplo fictícios.`

/** O documento inteiro. Função pura: não lê banco nem relógio. */
export function createOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'API do motor de disponibilidade de agenda',
      version: '0.1.0',
      description: DESCRIPTION,
    },
    tags: [
      {
        name: 'Clínica',
        description: 'A clínica e as consultas de um período, para a agenda.',
      },
      { name: 'Disponibilidade', description: 'Horários livres.' },
      {
        name: 'Consultas',
        description:
          'Marcar, cancelar, mudar o status, remarcar e desfazer o cancelamento.',
      },
    ],
    paths: {
      '/clinics/{clinicId}': {
        get: {
          tags: ['Clínica'],
          operationId: 'getClinic',
          summary: 'Clínica, profissionais e serviços',
          description:
            'O que a agenda precisa antes de mostrar a semana: fuso, antecedência, horizonte, o instante do relógio da API (now), os profissionais e os serviços, por nome. Só lê.',
          parameters: parametersOf(clinicParamsSchema, 'path'),
          responses: {
            '200': {
              description: 'A clínica.',
              content: jsonContent(ref('Clinic')),
            },
            ...errorResponses(CLINIC_ERRORS),
          },
        },
      },
      '/clinics/{clinicId}/appointments': {
        get: {
          tags: ['Clínica'],
          operationId: 'listClinicAppointments',
          summary: 'Consultas da clínica num período',
          description:
            'As consultas dos profissionais da clínica cujo início, no calendário dela, cai entre from e to, inclusive. Todos os status, também as canceladas, por início e id. Período sem consultas dá lista vazia. Só lê.',
          parameters: [
            ...parametersOf(clinicParamsSchema, 'path'),
            ...parametersOf(clinicAppointmentsQuerySchema, 'query'),
          ],
          responses: {
            '200': {
              description: 'As consultas do período.',
              content: jsonContent(ref('ClinicAppointments')),
            },
            ...errorResponses(CLINIC_APPOINTMENTS_ERRORS),
          },
        },
      },
      '/professionals/{id}/availability': {
        get: {
          tags: ['Disponibilidade'],
          operationId: 'getAvailability',
          summary: 'Horários livres do profissional',
          description:
            'Horários livres de cada dia do período. Dias no passado, depois do horizonte ou sem expediente vêm com a lista vazia, sem erro.',
          parameters: [
            ...parametersOf(professionalParamsSchema, 'path'),
            ...parametersOf(availabilityQuerySchema, 'query'),
          ],
          responses: {
            '200': {
              description: 'Horários livres por dia.',
              content: jsonContent(ref('Availability')),
            },
            ...errorResponses(AVAILABILITY_ERRORS),
          },
        },
      },
      '/appointments': {
        post: {
          tags: ['Consultas'],
          operationId: 'bookAppointment',
          summary: 'Marcar consulta',
          description:
            'Marca a consulta se o horário estiver livre e dentro das regras da clínica. Com override (encaixe), marca mesmo fora da antecedência, do horizonte, dos bloqueios ou do expediente e registra as regras ignoradas; passado e horário ocupado continuam recusados. Campos desconhecidos são ignorados. Corpo que não é JSON dá 400.',
          requestBody: {
            required: true,
            content: jsonContent(
              toJsonSchema(bookAppointmentBodySchema, 'input'),
            ),
          },
          responses: {
            '201': {
              description: 'Consulta marcada.',
              headers: {
                Location: {
                  description:
                    'Caminho da consulta criada, /appointments/ seguido do id.',
                  schema: { type: 'string' },
                },
              },
              content: jsonContent(ref('Appointment')),
            },
            ...errorResponses(BOOK_ERRORS),
          },
        },
      },
      '/appointments/{id}': {
        delete: {
          tags: ['Consultas'],
          operationId: 'cancelAppointment',
          summary: 'Cancelar consulta',
          description:
            'Cancela a consulta e registra o motivo. Cancelar de novo devolve a consulta como está, com o motivo do primeiro cancelamento.',
          parameters: parametersOf(appointmentParamsSchema, 'path'),
          requestBody: {
            required: true,
            content: jsonContent(
              toJsonSchema(cancelAppointmentBodySchema, 'input'),
            ),
          },
          responses: {
            '200': {
              description: 'Consulta cancelada.',
              content: jsonContent(ref('Appointment')),
            },
            ...errorResponses(CANCEL_ERRORS),
          },
        },
      },
      '/appointments/{id}/status': {
        post: {
          tags: ['Consultas'],
          operationId: 'changeAppointmentStatus',
          summary: 'Confirmar, marcar como realizada ou como falta',
          description:
            'Confirmar só a partir de scheduled e antes do início; realizada e não compareceu só a partir de scheduled ou confirmed e a partir do início. Quem decide o que é passado é o relógio da API. Pedir o status que a consulta já tem é recusa. Cancelar é no DELETE.',
          parameters: parametersOf(appointmentParamsSchema, 'path'),
          requestBody: {
            required: true,
            content: jsonContent(toJsonSchema(changeStatusBodySchema, 'input')),
          },
          responses: {
            '200': {
              description: 'Consulta com o status novo.',
              content: jsonContent(ref('Appointment')),
            },
            ...errorResponses(STATUS_ERRORS),
          },
        },
      },
      '/appointments/{id}/reschedule': {
        post: {
          tags: ['Consultas'],
          operationId: 'rescheduleAppointment',
          summary: 'Remarcar consulta',
          description:
            'Muda o início de uma consulta scheduled, confirmed ou no_show, com as mesmas regras do POST /appointments e a duração gravada nela. A própria consulta não conta como conflito. Mantém o id, o paciente e o serviço, volta a scheduled e apaga o encaixe, que não vale aqui.',
          parameters: parametersOf(appointmentParamsSchema, 'path'),
          requestBody: {
            required: true,
            content: jsonContent(
              toJsonSchema(rescheduleAppointmentBodySchema, 'input'),
            ),
          },
          responses: {
            '200': {
              description: 'Consulta remarcada.',
              content: jsonContent(ref('Appointment')),
            },
            ...errorResponses(RESCHEDULE_ERRORS),
          },
        },
      },
      '/appointments/{id}/undo-cancellation': {
        post: {
          tags: ['Consultas'],
          operationId: 'undoCancellation',
          summary: 'Desfazer o cancelamento',
          description:
            'Volta a consulta cancelada ao status que ela tinha antes de cancelar e limpa cancelledAt e cancellationReason. Sem corpo. Não confere relógio nem regra de horário: só se outra consulta ocupou o horário. Cancelada sem status anterior guardado, ou consulta que não está cancelada, dá UNDO_NOT_ALLOWED. Não há prazo.',
          parameters: parametersOf(appointmentParamsSchema, 'path'),
          responses: {
            '200': {
              description: 'Consulta de volta ao status de antes.',
              content: jsonContent(ref('Appointment')),
            },
            ...errorResponses(UNDO_ERRORS),
          },
        },
      },
    },
    components: {
      schemas: {
        Clinic: toJsonSchema(clinicResponseSchema, 'output'),
        ClinicAppointments: toJsonSchema(
          clinicAppointmentsResponseSchema,
          'output',
        ),
        Availability: toJsonSchema(availabilityResponseSchema, 'output'),
        Appointment: toJsonSchema(appointmentResponseSchema, 'output'),
      },
    },
  }
}
