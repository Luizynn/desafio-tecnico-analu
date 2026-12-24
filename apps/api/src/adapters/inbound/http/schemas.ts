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
 * Query do `GET /professionals/:id/availability`. Parâmetros desconhecidos são
 * ignorados (`serviceId` entra no bônus, API-D-21). O refinamento só roda com
 * `from` e `to` presentes; cada problema do período sai no campo certo.
 */
export const availabilityQuerySchema = z
  .object({ from: requiredDate('from'), to: requiredDate('to') })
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
