/**
 * Tradutor central de erros para HTTP (API-D-15). É o único lugar que conhece
 * status e textos de erro: as rotas só repassam o erro tipado que o caso de
 * uso devolveu, ou o `ZodError` da validação da entrada.
 *
 * Todo erro sai no mesmo envelope, `{ error: { code, message } }`; só
 * `VALIDATION_ERROR` leva também `details`.
 */
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ZodError } from 'zod'
import type { RejectionCode } from '../../../domain/rejection'

export interface ErrorDetail {
  field: string
  message: string
}

export interface ErrorBody {
  error: {
    code: string
    message: string
    details?: ErrorDetail[]
  }
}

/**
 * Os erros que os casos de uso devolvem. As recusas de regra (API-D-16) e de
 * status (API-D-25 a API-D-28) já vêm com o texto montado pelo domínio; as
 * demais têm texto fixo, definido abaixo.
 */
export type ApplicationError =
  | { code: 'VALIDATION_ERROR'; details: ErrorDetail[] }
  | { code: 'CLINIC_NOT_FOUND' }
  | { code: 'PROFESSIONAL_NOT_FOUND' }
  | { code: 'APPOINTMENT_NOT_FOUND' }
  | { code: 'SERVICE_NOT_FOUND' }
  | { code: RejectionCode; message: string }
  | {
      code: 'TRANSITION_NOT_ALLOWED' | 'SAME_START' | 'UNDO_NOT_ALLOWED'
      message: string
    }

// `Record` sobre todos os códigos: um código novo nos casos de uso não compila
// enquanto não ganhar um status aqui.
export const STATUS_BY_CODE: Record<
  ApplicationError['code'],
  ContentfulStatusCode
> = {
  VALIDATION_ERROR: 400,
  CLINIC_NOT_FOUND: 404,
  PROFESSIONAL_NOT_FOUND: 404,
  APPOINTMENT_NOT_FOUND: 404,
  SERVICE_NOT_FOUND: 404,
  // 409: conflito com outra consulta ou com o estado atual da consulta
  // (API-D-15); 422: pedido bem formado que a regra recusa.
  SLOT_TAKEN: 409,
  TRANSITION_NOT_ALLOWED: 409,
  UNDO_NOT_ALLOWED: 409,
  SAME_START: 422,
  IN_THE_PAST: 422,
  TOO_SOON: 422,
  BEYOND_HORIZON: 422,
  CLINIC_BLOCKED: 422,
  PROFESSIONAL_BLOCKED: 422,
  OUTSIDE_WORKING_HOURS: 422,
}

const VALIDATION_MESSAGE = 'Dados inválidos.'
const NOT_FOUND_MESSAGES = {
  CLINIC_NOT_FOUND: 'Clínica não encontrada.',
  PROFESSIONAL_NOT_FOUND: 'Profissional não encontrado.',
  APPOINTMENT_NOT_FOUND: 'Consulta não encontrada.',
  SERVICE_NOT_FOUND: 'Serviço não encontrado.',
} as const
const INTERNAL_ERROR_MESSAGE = 'Erro inesperado. Tente de novo.'

function errorBody(error: ApplicationError): ErrorBody {
  switch (error.code) {
    case 'VALIDATION_ERROR':
      return {
        error: {
          code: error.code,
          message: VALIDATION_MESSAGE,
          details: error.details,
        },
      }
    case 'CLINIC_NOT_FOUND':
    case 'PROFESSIONAL_NOT_FOUND':
    case 'APPOINTMENT_NOT_FOUND':
    case 'SERVICE_NOT_FOUND':
      return {
        error: { code: error.code, message: NOT_FOUND_MESSAGES[error.code] },
      }
    default:
      return { error: { code: error.code, message: error.message } }
  }
}

/** Resposta HTTP de um erro devolvido por um caso de uso. */
export function errorResponse(c: Context, error: ApplicationError): Response {
  return c.json(errorBody(error), STATUS_BY_CODE[error.code])
}

/**
 * 400 a partir da validação Zod da entrada. `field` é o caminho do campo
 * (`from`, `override.reason`); um problema no corpo inteiro, como corpo que
 * não é objeto, sai com `field` vazio.
 */
export function validationErrorResponse(
  c: Context,
  zodError: ZodError,
): Response {
  return errorResponse(c, {
    code: 'VALIDATION_ERROR',
    details: zodError.issues.map((issue) => ({
      field: issue.path.map(String).join('.'),
      message: issue.message,
    })),
  })
}

/**
 * 400 de um corpo que não dá para ler como JSON. Não há campo a apontar: o
 * problema é o corpo inteiro, por isso `field` vazio, como na validação.
 */
export function invalidJsonResponse(c: Context): Response {
  return errorResponse(c, {
    code: 'VALIDATION_ERROR',
    details: [{ field: '', message: 'O corpo precisa ser um JSON válido.' }],
  })
}

/**
 * `onError` do Hono: tudo o que nenhuma rota tratou (um repositório que lança,
 * um bug). O erro completo vai só para o log; a resposta não leva nada dele,
 * para não expor detalhe interno (ponto em aberto 2 das tarefas, aprovado).
 */
export function unexpectedErrorResponse(error: Error, c: Context): Response {
  console.error(`Erro inesperado em ${c.req.method} ${c.req.path}:`, error)
  const body: ErrorBody = {
    error: { code: 'INTERNAL_ERROR', message: INTERNAL_ERROR_MESSAGE },
  }
  return c.json(body, 500)
}

/**
 * Rota ou método que não existe: 404 `NOT_FOUND` no mesmo envelope
 * (API-D-15, item 1). Ponto em aberto 4 das tarefas, pendente de aval.
 */
export function routeNotFoundResponse(c: Context): Response {
  const body: ErrorBody = {
    error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' },
  }
  return c.json(body, 404)
}
