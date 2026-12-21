/**
 * Regra pura e API fake do "Desfazer" após cancelar (extras, issue #39;
 * história 05, CA-176 e CA-177; D-35, D-29, D-07, D-11).
 *
 * Contrato assumido:
 * - `undoCancellation(appointment, previousStatus): ApplyResult` em
 *   `@/lib/appointment-rules`. Só aceita consulta `cancelled` e
 *   `previousStatus` em awaiting_confirmation | confirmed | no_show. Não
 *   confere `now` (D-35, item 4). Não muda o objeto recebido; nunca lança.
 * - `AgendaApi.undoCancellation(id, now): Promise<Appointment>` na API fake.
 *   A API anota o status de antes de cada cancelamento que ela aplica; desfazer
 *   com sucesso apaga a anotação. Sem anotação, rejeita com
 *   `ActionRefusedError("Este cancelamento não pode mais ser desfeito.")`.
 *   É uma alteração: `failureRate` com `failOnlyOnChanges` vale para ela.
 * - `getAvailableActions` de uma Cancelada continua com as 5 ações desabilitadas.
 */
import { describe, expect, it } from 'vitest'
import { getAvailableActions, undoCancellation } from '@/lib/appointment-rules'
import {
  ActionRefusedError,
  SAVE_ERROR_MESSAGE,
  createFakeApi,
} from '@/lib/api'
import type { Appointment, Professional, Status } from '@/lib/types'

const NOW = new Date('2026-12-18T14:00:00-03:00')
const REFUSAL = 'Este cancelamento não pode mais ser desfeito.'

function make(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'a1',
    patientName: 'Paula Reis',
    patientPhone: '(11) 90000-0001',
    professionalId: 'prof-1',
    start: '2026-12-18T18:00:00.000Z',
    durationMinutes: 30,
    status: 'cancelled',
    ...overrides,
  }
}

describe('undoCancellation (regra pura, CA-176)', () => {
  const past = '2026-12-16T11:00:00.000Z'
  const future = '2026-12-18T18:00:00.000Z'

  it.each<[Status, string]>([
    ['awaiting_confirmation', past],
    ['awaiting_confirmation', future],
    ['confirmed', past],
    ['confirmed', future],
    ['no_show', past],
    ['no_show', future],
  ])(
    'cancelada que era %s (início %s) volta ao status, com o mesmo início',
    (previous, start) => {
      const input = make({ start })
      const snapshot = structuredClone(input)
      const result = undoCancellation(input, previous)
      expect(result).toEqual({
        ok: true,
        appointment: { ...snapshot, status: previous },
      })
      expect(input).toEqual(snapshot)
    },
  )

  it.each<Status>([
    'awaiting_confirmation',
    'confirmed',
    'completed',
    'no_show',
  ])('consulta %s (não cancelada) é recusada', (status) => {
    const result = undoCancellation(make({ status }), 'confirmed')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).not.toBe('')
  })

  it.each<Status>(['completed', 'cancelled'])(
    'previousStatus %s é recusado',
    (previous) => {
      expect(undoCancellation(make(), previous).ok).toBe(false)
    },
  )

  it('start inválido devolve ok: false sem lançar (D-11)', () => {
    const result = undoCancellation(make({ start: 'não é data' }), 'confirmed')
    expect(result.ok).toBe(false)
  })

  it('o menu de uma Cancelada continua com as 5 ações desabilitadas (D-07)', () => {
    for (const start of [
      '2026-12-16T11:00:00.000Z',
      '2026-12-18T18:00:00.000Z',
    ]) {
      const actions = getAvailableActions(make({ start }), NOW)
      expect(actions).toHaveLength(5)
      expect(actions.every((item) => !item.enabled)).toBe(true)
    }
  })
})

describe('API fake: undoCancellation (CA-177)', () => {
  const professionals: Professional[] = [
    { id: 'prof-1', name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
  ]
  const appointments: Appointment[] = [
    make({ id: 'paula', status: 'awaiting_confirmation' }),
    make({
      id: 'marcia',
      patientName: 'Márcia Conceição',
      start: '2026-12-16T11:30:00.000Z',
      status: 'confirmed',
    }),
    make({
      id: 'marcos',
      patientName: 'Marcos Lima',
      start: '2026-12-16T13:00:00.000Z',
      status: 'cancelled',
    }),
  ]
  const WEEK = '2026-12-14'

  function makeApi(extra: object = {}) {
    return createFakeApi({
      appointments,
      professionals,
      latencyMs: 0,
      failureRate: 0,
      ...extra,
    })
  }

  async function statusOf(api: ReturnType<typeof makeApi>, id: string) {
    return (await api.listAppointments(WEEK)).find((a) => a.id === id)?.status
  }

  it('cancelar e desfazer devolve o status de antes e a semana traz assim', async () => {
    const api = makeApi()
    await api.applyAppointmentAction('paula', 'cancel', NOW)
    expect(await statusOf(api, 'paula')).toBe('cancelled')
    const undone = await api.undoCancellation('paula', NOW)
    expect(undone).toMatchObject({
      id: 'paula',
      status: 'awaiting_confirmation',
      start: appointments[0].start,
    })
    expect(await statusOf(api, 'paula')).toBe('awaiting_confirmation')
  })

  it('volta exatamente para Confirmada quando era Confirmada', async () => {
    const api = makeApi()
    await api.applyAppointmentAction('marcia', 'cancel', NOW)
    const undone = await api.undoCancellation('marcia', NOW)
    expect(undone.status).toBe('confirmed')
  })

  it('desfazer duas vezes: a segunda é recusada e nada muda', async () => {
    const api = makeApi()
    await api.applyAppointmentAction('paula', 'cancel', NOW)
    await api.undoCancellation('paula', NOW)
    const second = api.undoCancellation('paula', NOW)
    await expect(second).rejects.toBeInstanceOf(ActionRefusedError)
    await expect(second).rejects.toThrow(REFUSAL)
    expect(await statusOf(api, 'paula')).toBe('awaiting_confirmation')
  })

  it('consulta já cancelada nos dados (sem cancelamento desta API) é recusada', async () => {
    const api = makeApi()
    const result = api.undoCancellation('marcos', NOW)
    await expect(result).rejects.toBeInstanceOf(ActionRefusedError)
    await expect(result).rejects.toThrow(REFUSAL)
    expect(await statusOf(api, 'marcos')).toBe('cancelled')
  })

  it('consulta que não está cancelada é recusada', async () => {
    const api = makeApi()
    const result = api.undoCancellation('marcia', NOW)
    await expect(result).rejects.toBeInstanceOf(ActionRefusedError)
    await expect(result).rejects.toThrow(REFUSAL)
    expect(await statusOf(api, 'marcia')).toBe('confirmed')
  })

  it('id que não existe é recusado, sem desfazer nada', async () => {
    const result = makeApi().undoCancellation('nada', NOW)
    await expect(result).rejects.toBeInstanceOf(ActionRefusedError)
    await expect(result).rejects.toThrow(REFUSAL)
  })

  it('falha simulada: a consulta continua cancelada e ainda pode ser desfeita depois', async () => {
    let failing = false
    const api = makeApi({
      failureRate: 1,
      failOnlyOnChanges: true,
      random: () => (failing ? 0 : 1),
    })
    // Cancelar passa (random 1 não é < 1); desfazer falha (random 0).
    await api.applyAppointmentAction('paula', 'cancel', NOW)
    failing = true
    await expect(api.undoCancellation('paula', NOW)).rejects.toThrow(
      SAVE_ERROR_MESSAGE,
    )
    expect(await statusOf(api, 'paula')).toBe('cancelled')
    failing = false
    const undone = await api.undoCancellation('paula', NOW)
    expect(undone.status).toBe('awaiting_confirmation')
  })

  it('devolve cópia: mexer no resultado não altera a base', async () => {
    const api = makeApi()
    await api.applyAppointmentAction('paula', 'cancel', NOW)
    const undone = await api.undoCancellation('paula', NOW)
    ;(undone as { status: string }).status = 'completed'
    expect(await statusOf(api, 'paula')).toBe('awaiting_confirmation')
  })
})
