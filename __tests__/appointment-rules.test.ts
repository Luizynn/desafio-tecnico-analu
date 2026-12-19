/**
 * Contrato esperado de `@/lib/appointment-rules` (issue #5; decisões D-01, D-02, D-04, D-07, D-08, D-09):
 *
 * - getAvailableActions(appointment, now): ActionAvailability[]
 *     ActionAvailability = { action: Action; enabled: boolean; reason?: string }
 *     Sempre as 5 ações na ordem de ACTIONS; `reason` (pt-BR) só quando enabled é false.
 * - isPast(appointment, now): boolean            -> start <= now (D-04)
 * - applyAction(appointment, action, now, newStart?: Date): ApplyResult
 *     ApplyResult = { ok: true; appointment } | { ok: false; reason }
 *     Revalida a regra; remarcar exige newStart > now; nunca muta a entrada.
 * - suggestRescheduleDate(appointment, now): Date
 *     Mesma hora 7 dias depois do início; se isso não for futuro, mesma hora
 *     7 dias depois de hoje (hoje no fuso America/Sao_Paulo).
 */
import { describe, expect, it } from 'vitest'
import {
  ACTIONS,
  type Action,
  type Appointment,
  type Status,
} from '@/lib/types'
import {
  applyAction,
  getAvailableActions,
  isPast,
  suggestRescheduleDate,
} from '@/lib/appointment-rules'

const NOW = new Date('2026-12-18T17:00:00Z') // 14h em São Paulo
const HOUR = 60 * 60 * 1000

function makeAppointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'a1',
    patientName: 'Paciente Teste',
    patientPhone: '(11) 90000-0000',
    professionalId: 'p1',
    start: new Date(NOW.getTime() + 2 * HOUR).toISOString(),
    durationMinutes: 30,
    status: 'awaiting_confirmation',
    ...overrides,
  }
}

const past = (ms = 4 * HOUR) => new Date(NOW.getTime() - ms).toISOString()
const future = (ms = 2 * HOUR) => new Date(NOW.getTime() + ms).toISOString()
const FUTURE_NEW_START = new Date('2026-12-22T12:00:00Z') // 09h em SP

// Ordem das colunas: confirm, reschedule, cancel, mark_completed, mark_no_show
type Row = [number, Status, boolean, boolean[]]
const TABLE: Row[] = [
  [1, 'awaiting_confirmation', false, [true, true, true, false, false]],
  [2, 'confirmed', false, [false, true, true, false, false]],
  [3, 'completed', false, [false, false, false, false, false]],
  [4, 'cancelled', false, [false, false, false, false, false]],
  [5, 'no_show', false, [false, true, true, false, false]],
  [6, 'awaiting_confirmation', true, [false, true, true, true, true]],
  [7, 'confirmed', true, [false, true, true, true, true]],
  [8, 'completed', true, [false, false, false, false, false]],
  [9, 'cancelled', true, [false, false, false, false, false]],
  [10, 'no_show', true, [false, true, true, false, false]],
]

function enabledMap(a: Appointment): Record<Action, boolean> {
  return Object.fromEntries(
    getAvailableActions(a, NOW).map((x) => [x.action, x.enabled]),
  ) as Record<Action, boolean>
}

describe('getAvailableActions: tabela D-07', () => {
  it.each(TABLE)(
    'linha %i: status %s, passou=%s',
    (_n, status, passou, esperado) => {
      const a = makeAppointment({ status, start: passou ? past() : future() })
      const result = getAvailableActions(a, NOW)
      expect(result.map((r) => r.action)).toEqual([...ACTIONS])
      expect(result.map((r) => r.enabled)).toEqual(esperado)
    },
  )

  it('reason existe e não é vazio só nas ações desabilitadas', () => {
    for (const [, status, passou] of TABLE) {
      const a = makeAppointment({ status, start: passou ? past() : future() })
      for (const item of getAvailableActions(a, NOW)) {
        if (item.enabled) {
          expect(item.reason).toBeUndefined()
        } else {
          expect(typeof item.reason).toBe('string')
          expect(item.reason?.trim().length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('não muta a consulta recebida', () => {
    const a = Object.freeze(makeAppointment())
    expect(() => getAvailableActions(a, NOW)).not.toThrow()
  })
})

describe('fronteira do já passou (D-01, D-04)', () => {
  const at = (deltaMs: number) =>
    makeAppointment({ start: new Date(NOW.getTime() + deltaMs).toISOString() })

  it('começa 1 ms depois de agora: não passou, Confirmar habilitada', () => {
    const a = at(1)
    expect(isPast(a, NOW)).toBe(false)
    const m = enabledMap(a)
    expect(m.confirm).toBe(true)
    expect(m.mark_completed).toBe(false)
    expect(m.mark_no_show).toBe(false)
  })

  it('começa exatamente agora: já passou, Confirmar desabilitada', () => {
    const a = at(0)
    expect(isPast(a, NOW)).toBe(true)
    const m = enabledMap(a)
    expect(m.confirm).toBe(false)
    expect(m.mark_completed).toBe(true)
    expect(m.mark_no_show).toBe(true)
  })

  it('começou 1 ms antes de agora: já passou, Realizada habilitada', () => {
    const a = { ...at(-1), status: 'confirmed' as const }
    expect(isPast(a, NOW)).toBe(true)
    const m = enabledMap(a)
    expect(m.mark_completed).toBe(true)
    expect(m.mark_no_show).toBe(true)
  })

  it('o fim da consulta não importa: começou 30 min antes e termina depois', () => {
    const a = makeAppointment({
      start: new Date(NOW.getTime() - 30 * 60 * 1000).toISOString(),
      durationMinutes: 60,
    })
    expect(isPast(a, NOW)).toBe(true)
    expect(enabledMap(a).confirm).toBe(false)
    expect(enabledMap(a).mark_completed).toBe(true)
  })

  it('isPast aceita início em ISO com offset equivalente ao mesmo instante', () => {
    const a = makeAppointment({ start: '2026-12-18T14:00:00.000-03:00' })
    expect(isPast(a, NOW)).toBe(true)
  })
})

describe('applyAction: caminhos felizes', () => {
  it('confirmar vira Confirmada e mantém o início', () => {
    const a = makeAppointment({
      status: 'awaiting_confirmation',
      start: future(),
    })
    const r = applyAction(a, 'confirm', NOW)
    expect(r).toEqual({ ok: true, appointment: { ...a, status: 'confirmed' } })
  })

  it('cancelar vira Cancelada', () => {
    const a = makeAppointment({ status: 'confirmed', start: future() })
    const r = applyAction(a, 'cancel', NOW)
    expect(r).toEqual({ ok: true, appointment: { ...a, status: 'cancelled' } })
  })

  it('marcar Realizada vira Realizada', () => {
    const a = makeAppointment({ status: 'confirmed', start: past() })
    const r = applyAction(a, 'mark_completed', NOW)
    expect(r).toEqual({ ok: true, appointment: { ...a, status: 'completed' } })
  })

  it('marcar Não compareceu vira Não compareceu', () => {
    const a = makeAppointment({
      status: 'awaiting_confirmation',
      start: past(),
    })
    const r = applyAction(a, 'mark_no_show', NOW)
    expect(r).toEqual({ ok: true, appointment: { ...a, status: 'no_show' } })
  })

  it('cancelar uma Não compareceu vira Cancelada (D-03)', () => {
    const a = makeAppointment({ status: 'no_show', start: past() })
    const r = applyAction(a, 'cancel', NOW)
    expect(r).toEqual({ ok: true, appointment: { ...a, status: 'cancelled' } })
  })

  it.each<[Status, boolean]>([
    ['awaiting_confirmation', false],
    ['confirmed', false],
    ['no_show', false],
    ['confirmed', true],
  ])(
    'remarcar status %s (passou=%s) troca o início e volta para Aguardando confirmação',
    (status, passou) => {
      const a = makeAppointment({ status, start: passou ? past() : future() })
      const r = applyAction(a, 'reschedule', NOW, FUTURE_NEW_START)
      expect(r).toEqual({
        ok: true,
        appointment: {
          ...a,
          status: 'awaiting_confirmation',
          start: FUTURE_NEW_START.toISOString(),
        },
      })
    },
  )
})

describe('applyAction: recusas', () => {
  const rows = TABLE.flatMap(([n, status, passou, esperado]) =>
    ACTIONS.map(
      (action, i) => [n, status, passou, action, esperado[i]] as const,
    ),
  )

  it.each(rows)(
    'linha %i (%s, passou=%s): %s segue a tabela e a consulta original não muda',
    (_n, status, passou, action, habilitada) => {
      const a = Object.freeze(
        makeAppointment({ status, start: passou ? past() : future() }),
      )
      const copia = { ...a }
      const r = applyAction(a, action, NOW, FUTURE_NEW_START)
      expect(r.ok).toBe(habilitada)
      if (!r.ok) {
        expect(r.reason.trim().length).toBeGreaterThan(0)
      }
      expect(a).toEqual(copia)
    },
  )

  it('confirmar com início igual a agora é recusado e o status continua', () => {
    const a = makeAppointment({ start: NOW.toISOString() })
    const r = applyAction(a, 'confirm', NOW)
    expect(r.ok).toBe(false)
    expect(a.status).toBe('awaiting_confirmation')
  })

  it('remarcar para uma data anterior a agora é recusado', () => {
    const a = makeAppointment({ status: 'confirmed', start: future() })
    const r = applyAction(a, 'reschedule', NOW, new Date(NOW.getTime() - 1))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason.trim().length).toBeGreaterThan(0)
  })

  it('remarcar para exatamente agora é recusado', () => {
    const a = makeAppointment({ status: 'confirmed', start: future() })
    expect(applyAction(a, 'reschedule', NOW, new Date(NOW.getTime())).ok).toBe(
      false,
    )
  })

  it('remarcar para 1 ms depois de agora é aceito', () => {
    const a = makeAppointment({ status: 'confirmed', start: future() })
    const r = applyAction(a, 'reschedule', NOW, new Date(NOW.getTime() + 1))
    expect(r.ok).toBe(true)
  })

  it('remarcar sem newStart é recusado', () => {
    const a = makeAppointment({ status: 'confirmed', start: future() })
    const r = applyAction(a, 'reschedule', NOW)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason.trim().length).toBeGreaterThan(0)
  })

  it.each<Status>(['completed', 'cancelled'])(
    'consulta %s recusa qualquer uma das 5 ações',
    (status) => {
      const a = makeAppointment({ status, start: past() })
      for (const action of ACTIONS) {
        expect(applyAction(a, action, NOW, FUTURE_NEW_START).ok).toBe(false)
      }
    },
  )
})

describe('applyAction: imutabilidade', () => {
  it('devolve outro objeto e o original continua igual', () => {
    const a = Object.freeze(
      makeAppointment({ status: 'confirmed', start: future() }),
    )
    const copia = { ...a }
    const r = applyAction(a, 'cancel', NOW)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.appointment).not.toBe(a)
      expect(r.appointment.id).toBe(a.id)
    }
    expect(a).toEqual(copia)
  })

  it('remarcar não altera o objeto original nem o Date recebido', () => {
    const a = Object.freeze(
      makeAppointment({ status: 'confirmed', start: future() }),
    )
    const copia = { ...a }
    const novo = new Date(FUTURE_NEW_START.getTime())
    applyAction(a, 'reschedule', NOW, novo)
    expect(a).toEqual(copia)
    expect(novo.getTime()).toBe(FUTURE_NEW_START.getTime())
  })

  it('agora não é alterado', () => {
    const now = new Date(NOW.getTime())
    applyAction(makeAppointment(), 'confirm', now)
    expect(now.getTime()).toBe(NOW.getTime())
  })
})

describe('suggestRescheduleDate (D-09)', () => {
  // Interpretação: "mesma hora" é o horário de parede em São Paulo (UTC-3, sem horário
  // de verão). Se início + 7 dias não for estritamente depois de agora, usa a data de
  // hoje em São Paulo + 7 dias com a mesma hora de parede do início.

  it('início no futuro: mesma hora 7 dias depois do início', () => {
    const a = makeAppointment({ start: '2026-12-16T16:00:00-03:00' })
    expect(suggestRescheduleDate(a, NOW).toISOString()).toBe(
      new Date('2026-12-23T16:00:00-03:00').toISOString(),
    )
  })

  it('D-12: se cair no Natal, pula para o próximo dia de atendimento', () => {
    const a = makeAppointment({ start: '2026-12-18T16:00:00-03:00' })
    expect(suggestRescheduleDate(a, NOW).toISOString()).toBe(
      new Date('2026-12-26T16:00:00-03:00').toISOString(),
    )
  })

  it('início no passado recente: 7 dias depois do início já é futuro, então usa essa data', () => {
    const a = makeAppointment({ start: '2026-12-14T10:00:00-03:00' })
    expect(suggestRescheduleDate(a, NOW).toISOString()).toBe(
      new Date('2026-12-21T10:00:00-03:00').toISOString(),
    )
  })

  it('início muito antigo: mesma hora 7 dias depois de hoje em São Paulo', () => {
    const now = new Date('2026-12-16T17:00:00Z')
    const a = makeAppointment({ start: '2026-12-01T09:00:00-03:00' })
    expect(suggestRescheduleDate(a, now).toISOString()).toBe(
      new Date('2026-12-23T09:00:00-03:00').toISOString(),
    )
  })

  it('fallback usa o dia de hoje em São Paulo, não o de UTC', () => {
    // 22:30 em SP de 21/12 já é 22/12 em UTC; hoje em SP é 21/12, então 28/12.
    const now = new Date('2026-12-21T22:30:00-03:00')
    const a = makeAppointment({ start: '2026-12-01T09:00:00-03:00' })
    expect(suggestRescheduleDate(a, now).toISOString()).toBe(
      new Date('2026-12-28T09:00:00-03:00').toISOString(),
    )
  })

  it('D-12: se cair num domingo, pula para segunda', () => {
    // 13/12 (domingo) + 7 = 20/12 (domingo) -> 21/12.
    const a = makeAppointment({ start: '2026-12-13T10:00:00-03:00' })
    const now = new Date('2026-12-14T12:00:00Z')
    expect(suggestRescheduleDate(a, now).toISOString()).toBe(
      new Date('2026-12-21T10:00:00-03:00').toISOString(),
    )
  })

  it('o resultado é sempre depois de agora', () => {
    const a = makeAppointment({ start: '2026-11-01T09:00:00-03:00' })
    expect(suggestRescheduleDate(a, NOW).getTime()).toBeGreaterThan(
      NOW.getTime(),
    )
  })
})

describe('entradas inválidas', () => {
  it('remarcar com nova data inválida é recusado com motivo, sem lançar', () => {
    const a = makeAppointment({ status: 'confirmed', start: future() })
    const r = applyAction(a, 'reschedule', NOW, new Date('lixo'))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason.trim().length).toBeGreaterThan(0)
  })

  it('consulta com início inválido desabilita as 5 ações, cada uma com motivo', () => {
    const a = makeAppointment({ start: 'lixo' })
    const result = getAvailableActions(a, NOW)
    expect(result.map((r) => r.action)).toEqual([...ACTIONS])
    for (const item of result) {
      expect(item.enabled).toBe(false)
      expect(item.reason?.trim().length).toBeGreaterThan(0)
    }
  })

  it.each(ACTIONS)(
    'consulta com início inválido recusa %s sem lançar',
    (action) => {
      const a = makeAppointment({ start: 'lixo' })
      const r = applyAction(a, action, NOW, FUTURE_NEW_START)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason.trim().length).toBeGreaterThan(0)
    },
  )
})
