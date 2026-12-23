/**
 * Regra do alvo do arraste (história 06; CA-265 a CA-271 e CA-277; D-61, D-63,
 * D-65).
 *
 * Contrato a implementar em `@/lib/drag-target`:
 *
 *   interface DragInput {
 *     appointment: Appointment          // a consulta arrastada
 *     professionalName: string          // para a mensagem de conflito
 *     now: Instant
 *     others: readonly Appointment[]    // consultas da semana em cache (pode
 *   }                                   // incluir a própria)
 *
 *   canDrag(appointment: Appointment, now: Instant, pending: boolean): boolean
 *     Remarcar habilitado em `getAvailableActions` e sem ação salvando.
 *
 *   dropTarget(input: DragInput & { day: DayKey }): DropTarget
 *     interface DropTarget {
 *       values: { date: DayKey; time: string }  // para o modal do "Revisar";
 *         // `date` = day; `time` = "HH:mm" de parede de São Paulo, ou "" se
 *         // não está em `availableStartTimes(duração)` (D-24, item 4)
 *       start: Date     // `rescheduleStart(day, horário atual)`, sempre com o
 *                       // horário real, mesmo quando `values.time` é ""
 *       error: RescheduleError | null  // o de `validateReschedule`
 *     }
 *
 *   dragDayStates(input: DragInput & { days: readonly DayKey[] }):
 *     Record<DayKey, DragDayState>
 *     type DragDayState =
 *       | { kind: 'origin' }   // o dia (em São Paulo) da consulta arrastada
 *       | { kind: 'valid' }
 *       | { kind: 'invalid'; error: RescheduleError }
 *
 * Funções puras: usam `rescheduleStart` e `validateReschedule` de
 * `lib/reschedule.ts`, sem duplicar regra, e nunca leem o relógio.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canDrag, dragDayStates, dropTarget } from '@/lib/drag-target'
import type { Appointment, Status } from '@/lib/types'

afterEach(() => vi.unstubAllEnvs())

const NOW = new Date('2026-12-18T14:00:00-03:00')
const WEEK = [
  '2026-12-14',
  '2026-12-15',
  '2026-12-16',
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
  '2026-12-20',
]
const PAST = {
  field: 'date',
  message: 'Escolha uma data e um horário no futuro.',
}

function appointment(patch: Partial<Appointment> = {}): Appointment {
  return {
    id: 'a6',
    patientName: 'Paula Reis',
    patientPhone: '(11) 90000-0001',
    professionalId: 'prof-1',
    start: new Date('2026-12-18T15:00:00-03:00').toISOString(),
    durationMinutes: 30,
    status: 'awaiting_confirmation',
    ...patch,
  }
}

const at = (local: string) => new Date(`${local}:00-03:00`).toISOString()

function input(
  target: Appointment = appointment(),
  others: readonly Appointment[] = [],
) {
  return {
    appointment: target,
    professionalName: 'Dra. Ana Exemplo',
    now: NOW,
    others: [target, ...others],
  }
}

describe('quem pode arrastar (CA-265, D-61, D-07)', () => {
  const table: ReadonlyArray<[Status, string, boolean]> = [
    ['awaiting_confirmation', '2026-12-16T09:00', true],
    ['awaiting_confirmation', '2026-12-19T09:00', true],
    ['confirmed', '2026-12-16T09:00', true],
    ['confirmed', '2026-12-19T09:00', true],
    ['no_show', '2026-12-16T09:00', true],
    ['no_show', '2026-12-19T09:00', true],
    ['cancelled', '2026-12-16T09:00', false],
    ['cancelled', '2026-12-19T09:00', false],
    ['completed', '2026-12-16T09:00', false],
    ['completed', '2026-12-19T09:00', false],
  ]

  it.each(table)('%s em %s: %s', (status, start, expected) => {
    expect(canDrag(appointment({ status, start: at(start) }), NOW, false)).toBe(
      expected,
    )
  })

  it('data inválida não arrasta (D-11)', () => {
    expect(canDrag(appointment({ start: 'não é data' }), NOW, false)).toBe(
      false,
    )
  })

  it('consulta com ação salvando não arrasta (CA-262)', () => {
    expect(canDrag(appointment(), NOW, true)).toBe(false)
  })
})

describe('estado dos 7 dias (CA-277)', () => {
  it('sexta é origem, sábado é válido, passados e domingo são inválidos', () => {
    expect(dragDayStates({ ...input(), days: WEEK })).toEqual({
      '2026-12-14': { kind: 'invalid', error: PAST },
      '2026-12-15': { kind: 'invalid', error: PAST },
      '2026-12-16': { kind: 'invalid', error: PAST },
      '2026-12-17': { kind: 'invalid', error: PAST },
      '2026-12-18': { kind: 'origin' },
      '2026-12-19': { kind: 'valid' },
      '2026-12-20': {
        kind: 'invalid',
        error: {
          field: 'date',
          message: 'A clínica não atende aos domingos. Escolha outro dia.',
        },
      },
    })
  })

  const busy = (patch: Partial<Appointment>) =>
    appointment({
      id: 'outra',
      patientName: 'Lia Exemplo',
      start: at('2026-12-19T15:00'),
      ...patch,
    })

  it('consulta do mesmo profissional no horário torna o sábado inválido', () => {
    const states = dragDayStates({
      ...input(appointment(), [busy({})]),
      days: WEEK,
    })
    expect(states['2026-12-19']).toEqual({
      kind: 'invalid',
      error: {
        field: 'time',
        message:
          'Dra. Ana Exemplo já tem uma consulta das 15:00 às 15:30 neste dia. Escolha outro horário.',
      },
    })
  })

  it.each([
    ['cancelada', { status: 'cancelled' as const }],
    ['de outro profissional', { professionalId: 'prof-2' }],
  ])('com a consulta %s o sábado continua válido', (_name, patch) => {
    const states = dragDayStates({
      ...input(appointment(), [busy(patch)]),
      days: WEEK,
    })
    expect(states['2026-12-19']).toEqual({ kind: 'valid' })
  })

  it.each(['UTC', 'Asia/Tokyo'])(
    'com TZ=%s o resultado é o mesmo, também com consulta às 23:00 de São Paulo',
    (tz) => {
      vi.stubEnv('TZ', tz)
      // 23:00 de sexta em São Paulo já é sábado em UTC e em Tóquio.
      const late = appointment({ start: at('2026-12-18T23:00') })
      const states = dragDayStates({ ...input(late), days: WEEK })
      expect(states['2026-12-18']).toEqual({ kind: 'origin' })
      expect(dropTarget({ ...input(), day: '2026-12-19' }).start).toEqual(
        new Date('2026-12-19T15:00:00-03:00'),
      )
    },
  )
})

describe('o alvo ao soltar (CA-266 a CA-271, D-63)', () => {
  it('mantém o horário de parede no dia do alvo, sem erro', () => {
    expect(dropTarget({ ...input(), day: '2026-12-19' })).toEqual({
      values: { date: '2026-12-19', time: '15:00' },
      start: new Date('2026-12-19T15:00:00-03:00'),
      error: null,
    })
  })

  it('horário de agora em ponto conta como passado, no campo Horário (CA-268)', () => {
    const joao = appointment({
      start: at('2026-12-16T14:00'),
      durationMinutes: 60,
      status: 'no_show',
    })
    expect(dropTarget({ ...input(joao), day: '2026-12-18' }).error).toEqual({
      field: 'time',
      message: 'Escolha uma data e um horário no futuro.',
    })
  })

  it('feriado devolve o motivo do feriado (CA-269)', () => {
    const lia = appointment({ start: at('2026-12-23T10:00') })
    expect(dropTarget({ ...input(lia), day: '2026-12-25' }).error).toEqual({
      field: 'date',
      message: '25/12 é feriado (Natal). Escolha outro dia.',
    })
  })

  it('horário fora da lista: `values.time` vazio, `start` com o horário real (CA-271)', () => {
    const odd = appointment({ start: at('2026-12-18T16:15') })
    expect(dropTarget({ ...input(odd), day: '2026-12-19' })).toEqual({
      values: { date: '2026-12-19', time: '' },
      start: new Date('2026-12-19T16:15:00-03:00'),
      error: {
        field: 'time',
        message: 'Horário fora do atendimento da clínica.',
      },
    })
  })

  it('usa o `now` recebido: o que era válido vira passado (D-63, item 3)', () => {
    const later = new Date('2026-12-19T15:00:00-03:00')
    expect(
      dropTarget({ ...input(), now: later, day: '2026-12-19' }).error?.message,
    ).toBe('Escolha uma data e um horário no futuro.')
  })
})
