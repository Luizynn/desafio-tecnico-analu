/**
 * Regras puras do alvo na grade (história 07, G-T9; CA-323 a CA-329, CA-332 a
 * CA-334 e CA-344; D-74, D-75).
 *
 * Contrato em `@/lib/drag-target`:
 *
 *   slotAtPoint({ point, columns, grabOffsetY, range, slotHeight })
 *     -> { day, time } | null
 *     `columns`: retângulo do CORPO de cada coluna (sem o topo), no formato
 *     `DayRect` de `lib/drag-gesture`. `grabOffsetY`: distância em px do topo
 *     do bloco até onde foi pego. `range`: `HourRange`. `slotHeight`: px de
 *     uma faixa. O dia é o da coluna sob o ponteiro (esquerda e topo
 *     inclusivos); `time` ("HH:mm") é a altura do topo do bloco arredondada
 *     para a meia hora mais próxima (no meio, para a seguinte), presa entre a
 *     primeira e a última faixa de `range`. Fora dos corpos: `null`.
 *
 *   dragSlotStates({ appointment, professionalName, now, others, days, range })
 *     -> Record<DayKey, Record<"HH:mm", DragSlotState>>
 *     `DragSlotState` = `DragDayState`. Uma entrada por faixa de `range` em
 *     cada dia. `origin`: o dia e o horário atuais da consulta. As outras
 *     seguem `validateReschedule` com o horário da faixa.
 *
 *   dropTarget(input & { day, time? })
 *     Com `time`, usa o horário da faixa; sem ele, o da consulta (como hoje).
 *
 * Funções puras: `now` vem de fora.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { autoScrollDirection } from '@/lib/drag-gesture'
import { dragSlotStates, dropTarget, slotAtPoint } from '@/lib/drag-target'
import type { Appointment, Status } from '@/lib/types'

afterEach(() => vi.unstubAllEnvs())

const NOW = new Date('2026-12-18T14:00:00-03:00')
const WEEK = [14, 15, 16, 17, 18, 19, 20].map((d) => `2026-12-${d}`)
const SAT = '2026-12-19'
const FRI = '2026-12-18'
/** 08:00 às 18:00, em minutos. */
const RANGE = { startMinute: 480, endMinute: 1080 }
const H = 48
const BODY_TOP = 200

/** Corpos das colunas: 100 px de largura, a partir de x = 48. */
const COLUMNS = WEEK.map((day, index) => ({
  day,
  rect: {
    left: 48 + index * 100,
    right: 148 + index * 100,
    top: BODY_TOP,
    bottom: BODY_TOP + 20 * H,
  },
}))

/** Altura na tela de um horário de parede. */
function yOf(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return BODY_TOP + ((hour * 60 + minute - 480) / 30) * H
}
const xOf = (day: string) => 98 + WEEK.indexOf(day) * 100

function hit(x: number, y: number, grabOffsetY: number) {
  return slotAtPoint({
    point: { x, y },
    columns: COLUMNS,
    grabOffsetY,
    range: RANGE,
    slotHeight: H,
  })
}

/** `minutes` abaixo do topo do bloco, em px. */
const below = (minutes: number) => (minutes / 30) * H

describe('encaixe e ponto pego (CA-324)', () => {
  it.each([
    ['meio da faixa, pego 45 min abaixo', '11:15', 45, '10:30'],
    ['10:24, pego 15 min abaixo', '10:24', 15, '10:00'],
    ['10:30 (meio exato vai para a seguinte)', '10:30', 15, '10:30'],
    ['10:31', '10:31', 15, '10:30'],
    ['topo acima da primeira faixa', '08:10', 45, '08:00'],
    ['topo abaixo da última faixa', '17:59', 0, '17:30'],
    ['meio de 09:00, bloco das 08:15', '09:15', 15, '09:00'],
  ])('%s', (_name, pointer, grabbed, expected) => {
    expect(hit(xOf(SAT), yOf(pointer), below(grabbed))).toEqual({
      day: SAT,
      time: expected,
    })
  })

  it('o dia é o da coluna sob o ponteiro', () => {
    expect(hit(248, yOf('09:00'), 0)?.day).toBe('2026-12-16')
    expect(hit(247.9, yOf('09:00'), 0)?.day).toBe('2026-12-15')
  })

  it.each([
    ['topo das colunas', xOf(SAT), BODY_TOP - 1],
    ['coluna de horas', 20, yOf('10:00')],
    ['abaixo da grade', xOf(SAT), BODY_TOP + 20 * H],
    ['à direita da grade', 800, yOf('10:00')],
  ])('sobre %s não há alvo', (_name, x, y) => {
    expect(hit(x, y, 0)).toBeNull()
  })
})

const at = (local: string) => new Date(`${local}:00-03:00`).toISOString()

function appointment(
  id: string,
  local: string,
  professionalId = 'prof-1',
  status: Status = 'awaiting_confirmation',
  durationMinutes = 30,
): Appointment {
  return {
    id,
    patientName: 'Paciente Fictício',
    patientPhone: '(11) 90000-0001',
    professionalId,
    start: at(local),
    durationMinutes,
    status,
  }
}

const PAULA = appointment('a6', '2026-12-18T15:00')
const JOAO = appointment('a1', '2026-12-16T14:00', 'prof-1', 'no_show', 60)
const JOSE = appointment('a4', '2026-12-16T09:00', 'prof-2')
const SATURDAY_BUSY = appointment(
  't1',
  '2026-12-19T10:00',
  'prof-1',
  'confirmed',
)

function input(target: Appointment, others: readonly Appointment[] = [target]) {
  return {
    appointment: target,
    professionalName: 'Dra. Ana Exemplo',
    now: NOW,
    others,
  }
}

type States = ReturnType<typeof dragSlotStates>

/** Horários da coluna em um certo estado. */
function timesOf(states: States, day: string, kind: string) {
  return Object.entries(states[day])
    .filter(([, state]) => state.kind === kind)
    .map(([time]) => time)
    .sort()
}

const statesOf = (
  target: Appointment,
  others?: readonly Appointment[],
  days: readonly string[] = WEEK,
  range = RANGE,
) => dragSlotStates({ ...input(target, others), days, range })

const reasonAt = (states: States, day: string, time: string) => {
  const state = states[day][time]
  return state.kind === 'invalid' ? state.error.message : state.kind
}

describe('estado das faixas (CA-333)', () => {
  it('cada dia tem as 20 faixas da faixa de horas', () => {
    const states = statesOf(PAULA)

    expect(Object.keys(states).sort()).toEqual(WEEK)
    expect(Object.keys(states[SAT])).toHaveLength(20)
  })

  it.each(['2026-12-14', '2026-12-17', '2026-12-20'])(
    'em %s todas são inválidas',
    (day) => {
      expect(timesOf(statesOf(PAULA), day, 'invalid')).toHaveLength(20)
    },
  )

  it('na sexta, inválidas até 14:00, origem às 15:00 e o resto válido', () => {
    const states = statesOf(PAULA)

    expect(timesOf(states, FRI, 'invalid')).toHaveLength(13)
    expect(timesOf(states, FRI, 'invalid').at(-1)).toBe('14:00')
    expect(timesOf(states, FRI, 'origin')).toEqual(['15:00'])
    expect(timesOf(states, FRI, 'valid')).toHaveLength(6)
  })

  it('no sábado todas são válidas, inclusive no almoço (CA-342)', () => {
    expect(timesOf(statesOf(PAULA), SAT, 'valid')).toHaveLength(20)
  })

  it.each([
    [
      'passado',
      '2026-12-17',
      '10:00',
      'Escolha uma data e um horário no futuro.',
    ],
    [
      'domingo',
      '2026-12-20',
      '10:00',
      'A clínica não atende aos domingos. Escolha outro dia.',
    ],
  ])('o motivo do %s é o da validação', (_name, day, time, message) => {
    expect(reasonAt(statesOf(PAULA), day, time)).toBe(message)
  })

  it('feriado invalida o dia inteiro', () => {
    const states = statesOf(PAULA, [PAULA], ['2026-12-25'])

    expect(timesOf(states, '2026-12-25', 'invalid')).toHaveLength(20)
    expect(reasonAt(states, '2026-12-25', '09:00')).toBe(
      '25/12 é feriado (Natal). Escolha outro dia.',
    )
  })

  it.each(['07:00', '07:30', '18:00'])(
    'a faixa de %s fica fora do atendimento',
    (time) => {
      const range = { startMinute: 420, endMinute: 1110 }
      const states = statesOf(PAULA, [PAULA], WEEK, range)

      expect(reasonAt(states, SAT, time)).toBe(
        'Horário fora do atendimento da clínica.',
      )
    },
  )

  it('consulta fora do passo não tem faixa de origem', () => {
    const lia = appointment('t2', '2026-12-19T08:15', 'prof-2')

    expect(timesOf(statesOf(lia), SAT, 'origin')).toEqual([])
  })
})

describe('conflito e duração (CA-334)', () => {
  it.each([
    ['Paula (30 min, prof-1)', PAULA, ['10:00']],
    ['João (60 min, prof-1)', JOAO, ['09:30', '10:00', '17:30']],
    ['José (prof-2)', JOSE, []],
  ])('no sábado, as inválidas de %s', (_name, target, expected) => {
    const states = statesOf(target, [target, SATURDAY_BUSY])

    expect(timesOf(states, SAT, 'invalid')).toEqual(expected)
  })
})

describe('soltar numa faixa (CA-323, CA-328, CA-329)', () => {
  it('usa o horário da faixa, e não o atual', () => {
    const target = dropTarget({ ...input(PAULA), day: SAT, time: '10:30' })

    expect(target.start.toISOString()).toBe(at('2026-12-19T10:30'))
    expect(target.values).toEqual({ date: SAT, time: '10:30' })
    expect(target.error).toBeNull()
  })

  it('horário fora da lista da duração vem sem escolha no modal', () => {
    const target = dropTarget({ ...input(JOAO), day: SAT, time: '17:30' })

    expect(target.values).toEqual({ date: SAT, time: '' })
    expect(target.start.toISOString()).toBe(at('2026-12-19T17:30'))
    expect(target.error).toEqual({
      field: 'time',
      message: 'Horário fora do atendimento da clínica.',
    })
  })

  it('conflito com o mesmo profissional é erro no Horário', () => {
    const target = dropTarget({
      ...input(JOAO, [JOAO, SATURDAY_BUSY]),
      day: SAT,
      time: '09:30',
    })

    expect(target.error).toEqual({
      field: 'time',
      message:
        'Dra. Ana Exemplo já tem uma consulta das 10:00 às 10:30 neste dia. Escolha outro horário.',
    })
  })
})

describe('mesmo resultado em qualquer fuso (CA-344)', () => {
  it.each(['UTC', 'Asia/Tokyo'])('com TZ=%s', (tz) => {
    vi.stubEnv('TZ', tz)

    expect(hit(xOf(SAT), yOf('11:15'), below(45))).toEqual({
      day: SAT,
      time: '10:30',
    })
    expect(timesOf(statesOf(PAULA), FRI, 'origin')).toEqual(['15:00'])
    expect(timesOf(statesOf(PAULA), FRI, 'invalid')).toHaveLength(13)
    expect(
      dropTarget({
        ...input(PAULA),
        day: SAT,
        time: '10:00',
      }).start.toISOString(),
    ).toBe(at('2026-12-19T10:00'))
  })
})

// Já passa hoje: protege o comportamento que a grade reaproveita (D-76).
describe('rolagem automática sem faixa de dias', () => {
  it.each([
    [{ x: 0, y: 10 }, -1],
    [{ x: 370, y: 700 }, 1],
    [{ x: 0, y: 350 }, 0],
  ])('em %o a página anda %i e nada anda na horizontal', (point, page) => {
    expect(
      autoScrollDirection({ point, viewportHeight: 720, strip: null }),
    ).toEqual({ page, strip: 0 })
  })
})
