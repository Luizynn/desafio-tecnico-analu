/*
 * Contrato de `src/domain/availability.ts` (API-D-06 a API-D-11, API-D-16).
 *
 *   AppointmentStatus = 'scheduled' | 'confirmed' | 'completed' | 'no_show' |
 *                       'cancelled' (API-D-24)
 *   BookedAppointment = Interval & { professionalId: string; status }
 *   AvailabilityContext = { clinic: Clinic; professional: Professional;
 *                           appointments: readonly BookedAppointment[];
 *                           now: Date }
 *
 *   checkAvailability(interval: Interval,
 *                     context: AvailabilityContext): Rejection[]
 *     A única conferência de "livre", usada pelo GET e pelo POST. Lista vazia:
 *     livre. Senão, TODOS os motivos que valem, na ordem da API-D-16, cada
 *     código no máximo uma vez (o formato está em rejection.test.ts).
 *     `interval` é [início, fim) já calculado por quem chama (hoje, início +
 *     `professional.durationMinutes`; no bônus, a duração do serviço).
 *       IN_THE_PAST            início < now
 *       TOO_SOON               now <= início < now + clinic.minNoticeMinutes
 *                              (nunca junto com IN_THE_PAST; `now` não é
 *                              arredondado)
 *       BEYOND_HORIZON         data de parede do início, na clínica, maior que
 *                              hoje na clínica + clinic.horizonDays
 *       CLINIC_BLOCKED e
 *       PROFESSIONAL_BLOCKED   os bloqueios devolvidos por `findBlocks`
 *       OUTSIDE_WORKING_HOURS  `fitsWorkingHours` é falso
 *       SLOT_TAKEN             sobrepõe (`overlaps`) uma consulta não
 *                              'cancelled' do mesmo professional.id (API-D-24)
 *     `appointments` pode trazer canceladas e consultas de outro profissional:
 *     quem filtra é o domínio. Não exige início na grade (API-D-11).
 *
 *   DateRange = { from: LocalDate; to: LocalDate }   inclusivas, from <= to
 *   DayAvailability = { date: LocalDate; slots: Interval[] }
 *
 *   listAvailability(range: DateRange,
 *                    context: AvailabilityContext): DayAvailability[]
 *     Um item para CADA dia do período, em ordem, mesmo sem slots (um dia só:
 *     from = to). `slots` são os candidatos de `slotGrid` do dia para os quais
 *     `checkAvailability` devolve [], em ordem.
 *
 *   Nenhuma das duas lê o relógio, depende do TZ do processo ou altera a
 *   entrada. A validação do período (31 dias, data real) é da rota.
 */
import { describe, expect, it } from 'bun:test'

import {
  checkAvailability,
  listAvailability,
  type AvailabilityContext,
} from '../../src/domain/availability'
import { addDays, toWallClock } from '../../src/domain/clinic-time'
import type { Professional } from '../../src/domain/entities'
import type { Interval } from '../../src/domain/interval'
import { rejectionMessage } from '../../src/domain/rejection'
import { slotGrid } from '../../src/domain/slot-grid'
import {
  NOW,
  TIME_ZONE,
  ana,
  at,
  booked,
  bruno,
  testClinic,
} from '../support/fixtures'

// prettier-ignore
const ANA_DAY = [
  '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
]

function context(
  overrides: Partial<AvailabilityContext> & { at?: string } = {},
): AvailabilityContext {
  const { at: now = NOW, ...rest } = overrides
  return {
    clinic: testClinic(),
    professional: ana(),
    appointments: [],
    now: new Date(now),
    ...rest,
  }
}

function codes(interval: Interval, ctx: AvailabilityContext): string[] {
  return checkAvailability(interval, ctx).map((rejection) => rejection.code)
}

function times(slots: Interval[]): string[] {
  return slots.map((slot) => toWallClock(slot.start, TIME_ZONE).time)
}

/** Horários livres de um dia, em relógio de parede. */
function free(date: string, ctx: AvailabilityContext = context()): string[] {
  return listAvailability({ from: date, to: date }, ctx).flatMap((day) =>
    times(day.slots),
  )
}

function without(...removed: string[]): string[] {
  return ANA_DAY.filter((time) => !removed.includes(time))
}

describe('listagem por período', () => {
  it('um dia útil sem consultas traz os 16 slots com início e fim', () => {
    const days = listAvailability(
      { from: '2027-03-02', to: '2027-03-02' },
      context(),
    )

    expect(days).toHaveLength(1)
    expect(days[0].date).toBe('2027-03-02')
    expect(times(days[0].slots)).toEqual(ANA_DAY)
    expect(days[0].slots[0]).toEqual(at('2027-03-02', '08:00', 30))
  })

  it('devolve todos os dias do período em ordem, inclusive os sem slots', () => {
    const days = listAvailability(
      { from: '2027-03-05', to: '2027-03-09' },
      context(),
    )

    expect(days.map((day) => [day.date, day.slots.length])).toEqual([
      ['2027-03-05', 16],
      ['2027-03-06', 0],
      ['2027-03-07', 0],
      ['2027-03-08', 0],
      ['2027-03-09', 0],
    ])
  })

  it('uma semana no passado vem com os 7 dias sem slots', () => {
    const days = listAvailability(
      { from: '2027-02-22', to: '2027-02-28' },
      context(),
    )

    expect(days.map((day) => day.date)).toEqual([
      '2027-02-22',
      '2027-02-23',
      '2027-02-24',
      '2027-02-25',
      '2027-02-26',
      '2027-02-27',
      '2027-02-28',
    ])
    expect(days.flatMap((day) => day.slots)).toEqual([])
  })
})

describe('antecedência mínima e passado', () => {
  it.each([
    ['exatamente now + 120 minutos está livre', '09:00', []],
    ['1 minuto antes da antecedência é recusado', '08:59', ['TOO_SOON']],
  ])('%s', (_case, time, expected) => {
    expect(codes(at('2027-03-01', time, 30), context())).toEqual(expected)
  })

  it('1 milissegundo antes da antecedência é recusado', () => {
    const ctx = context({ at: '2027-03-01T07:00:00.001-03:00' })

    expect(codes(at('2027-03-01', '09:00', 30), ctx)).toEqual(['TOO_SOON'])
  })

  it('now não é arredondado para o minuto', () => {
    const ctx = context({ at: '2027-03-01T07:00:30-03:00' })

    expect(codes(at('2027-03-01', '09:00', 30), ctx)).toEqual(['TOO_SOON'])
  })

  it('início igual a now é cedo demais, não passado', () => {
    const ctx = context({ at: '2027-03-01T08:00:00-03:00' })

    expect(codes(at('2027-03-01', '08:00', 30), ctx)).toEqual(['TOO_SOON'])
  })

  it('sem antecedência, início igual a now está livre', () => {
    const ctx = context({
      at: '2027-03-01T08:00:00-03:00',
      clinic: { ...testClinic(), minNoticeMinutes: 0 },
    })

    expect(codes(at('2027-03-01', '08:00', 30), ctx)).toEqual([])
  })

  it('início 1 milissegundo antes de now é passado, sem TOO_SOON', () => {
    const ctx = context({ at: '2027-03-01T08:00:00.001-03:00' })

    expect(codes(at('2027-03-01', '08:00', 30), ctx)).toEqual(['IN_THE_PAST'])
  })

  it('o primeiro slot de hoje é o da fronteira da antecedência', () => {
    expect(free('2027-03-01')).toEqual(without('08:00', '08:30'))
  })

  it('a antecedência não desloca a grade', () => {
    const ctx = context({ at: '2027-03-01T07:10:00-03:00' })

    expect(free('2027-03-01', ctx)[0]).toBe('09:30')
  })

  it('a antecedência é em minutos reais e atravessa a meia-noite', () => {
    const ctx = context({ at: '2027-03-01T23:00:00-03:00' })
    const clinic = { ...ctx.clinic, minNoticeMinutes: 600 }

    expect(free('2027-03-02', { ...ctx, clinic })[0]).toBe('09:00')
  })
})

describe('horizonte pelo calendário da clínica', () => {
  it('o último dia vale inteiro, além de now + 60 × 24 horas', () => {
    expect(free('2027-04-30')).toEqual(ANA_DAY)
  })

  it('depois do último dia não há slots', () => {
    expect(free('2027-05-03')).toEqual([])
  })

  it.each([
    ['23:30 do último dia ainda está dentro', '2027-04-30', '23:30', false],
    ['00:00 do dia seguinte já está fora', '2027-05-01', '00:00', true],
  ])('%s', (_case, date, time, beyond) => {
    const found = codes(at(date, time, 30), context())

    expect(found.includes('BEYOND_HORIZON')).toBe(beyond)
  })

  // 2027-05-01 é sábado, dia em que o Bruno atende.
  it.each([
    [
      'às 23:30 de São Paulo (já dia 2 em UTC) o último dia continua 30/04',
      '2027-03-01T23:30:00-03:00',
      0,
    ],
    [
      'às 00:10 do dia 2 o último dia passa a ser 01/05',
      '2027-03-02T00:10:00-03:00',
      8,
    ],
  ])('%s', (_case, now, count) => {
    const ctx = context({ at: now, professional: bruno() })

    expect(free('2027-04-30', ctx)).toHaveLength(8)
    expect(free('2027-05-01', ctx)).toHaveLength(count)
  })
})

describe('conflito com consulta marcada', () => {
  const day = '2027-03-02'

  it('consulta marcada tira o horário, e os vizinhos que encostam ficam', () => {
    const ctx = context({ appointments: [booked(ana(), day, '09:00')] })

    expect(free(day, ctx)).toEqual(without('09:00'))
  })

  it.each([
    ['no mesmo horário', '09:00', ['SLOT_TAKEN']],
    ['começando no meio dela', '09:15', ['SLOT_TAKEN']],
    ['terminando dentro dela', '08:45', ['SLOT_TAKEN']],
    ['terminando onde ela começa', '08:30', []],
    ['começando onde ela termina', '09:30', []],
  ])('pedido %s', (_case, time, expected) => {
    const ctx = context({ appointments: [booked(ana(), day, '09:00')] })

    expect(codes(at(day, time, 30), ctx)).toEqual(expected)
  })

  it('pedido longo que contém uma consulta curta é recusado', () => {
    const ctx = context({ appointments: [booked(ana(), day, '09:15', 15)] })

    expect(codes(at(day, '09:00', 60), ctx)).toEqual(['SLOT_TAKEN'])
  })

  // API-D-11: fora da grade, ocupa a duração inteira do tipo.
  it.each([
    ['Retorno de 15', 15, ['09:00']],
    ['Consulta de 30', 30, ['09:00', '09:30']],
    ['Procedimento de 60', 60, ['09:00', '09:30', '10:00']],
  ])('%s minutos às 09:10 tira %p', (_case, minutes, removed) => {
    const ctx = context({
      appointments: [booked(ana(), day, '09:10', minutes)],
    })

    expect(free(day, ctx)).toEqual(without(...removed))
  })

  it('consulta das 09:15 às 09:45 tira dois slots', () => {
    const ctx = context({ appointments: [booked(ana(), day, '09:15')] })

    expect(free(day, ctx)).toEqual(without('09:00', '09:30'))
  })

  it('consulta cancelada não ocupa o horário na listagem', () => {
    const ctx = context({
      appointments: [booked(ana(), day, '09:00', 30, 'cancelled')],
    })

    expect(free(day, ctx)).toEqual(ANA_DAY)
  })

  it('consulta cancelada não recusa o horário', () => {
    const ctx = context({
      appointments: [booked(ana(), day, '09:00', 30, 'cancelled')],
    })

    expect(codes(at(day, '09:00', 30), ctx)).toEqual([])
  })

  it('consulta de outro profissional não ocupa', () => {
    const ctx = context({ appointments: [booked(bruno(), day, '09:00')] })

    expect(free(day, ctx)).toEqual(ANA_DAY)
    expect(codes(at(day, '09:00', 30), ctx)).toEqual([])
  })
})

describe('status que ocupam o horário (API-CA-52, API-D-24)', () => {
  const day = '2027-03-02'

  it.each(['confirmed', 'completed', 'no_show'] as const)(
    'consulta %s recusa o mesmo horário',
    (status) => {
      const ctx = context({
        appointments: [booked(ana(), day, '09:00', 30, status)],
      })

      expect(codes(at(day, '09:00', 30), ctx)).toEqual(['SLOT_TAKEN'])
    },
  )

  it.each(['confirmed', 'completed', 'no_show'] as const)(
    'consulta %s tira o horário da listagem',
    (status) => {
      const ctx = context({
        appointments: [booked(ana(), day, '09:00', 30, status)],
      })

      expect(free(day, ctx)).toEqual(without('09:00'))
    },
  )
})

describe('início fora da grade (API-D-11)', () => {
  it('08:10 é aceito quando as regras passam', () => {
    expect(codes(at('2027-03-02', '08:10', 30), context())).toEqual([])
  })

  it('depois de marcado, 08:10 tira 08:00 e 08:30 da listagem', () => {
    const ctx = context({
      appointments: [booked(ana(), '2027-03-02', '08:10')],
    })

    expect(free('2027-03-02', ctx)).toEqual(without('08:00', '08:30'))
  })

  it.each([
    ['11:45 terminaria no almoço', '11:45'],
    ['17:45 terminaria depois do expediente', '17:45'],
  ])('%s', (_case, time) => {
    expect(codes(at('2027-03-02', time, 30), context())).toEqual([
      'OUTSIDE_WORKING_HOURS',
    ])
  })
})

describe('coerência entre a listagem e a conferência de "livre"', () => {
  const from = '2027-03-01'
  const dates = Array.from({ length: 14 }, (_, index) => addDays(from, index))
  const appointments = [
    booked(ana(), '2027-03-01', '10:00'),
    booked(ana(), '2027-03-02', '09:10'),
    booked(ana(), '2027-03-02', '15:00', 30, 'cancelled'),
    booked(ana(), '2027-03-03', '11:00', 60),
    booked(bruno(), '2027-03-02', '09:00'),
    booked(bruno(), '2027-03-03', '12:00', 45, 'cancelled'),
  ]

  // Contagem de slots por dia, de 01/03 a 14/03, para a comparação abaixo não
  // passar com uma conferência que recusa (ou aceita) tudo.
  // prettier-ignore
  const cases: [string, Professional, number[]][] = [
    ['Ana', ana(), [13, 14, 14, 16, 16, 0, 0, 0, 0, 12, 0, 16, 0, 0]],
    ['Bruno', bruno(), [0, 7, 8, 8, 8, 8, 0, 0, 0, 6, 8, 8, 8, 0]],
  ]

  it.each(cases)(
    '%s: cada candidato da grade é listado se, e só se, está livre',
    (_name, professional, counts) => {
      const ctx = context({ professional, appointments })
      const days = listAvailability({ from, to: dates[13] }, ctx)

      expect(days.map((day) => day.date)).toEqual(dates)
      expect(days.map((day) => day.slots.length)).toEqual(counts)
      for (const { date, slots } of days) {
        const candidates = slotGrid({
          date,
          workingHours: professional.workingHours,
          durationMinutes: professional.durationMinutes,
          timeZone: ctx.clinic.timeZone,
        })
        const accepted = candidates.filter(
          (candidate) => checkAvailability(candidate, ctx).length === 0,
        )
        expect(slots).toEqual(accepted)

        const listed = new Set(slots.map((slot) => slot.start.getTime()))
        const unlisted = candidates.filter(
          (candidate) => !listed.has(candidate.start.getTime()),
        )
        for (const candidate of unlisted) {
          expect(checkAvailability(candidate, ctx).length).toBeGreaterThan(0)
        }
      }
    },
  )
})

describe('critérios literais da história', () => {
  /** O que o POST responde: o primeiro motivo, com o texto (API-CA-21). */
  function refusal(
    date: string,
    time: string,
    ctx: AvailabilityContext = context(),
  ): { code: string; message: string } {
    const [first] = checkAvailability(at(date, time, 30), ctx)
    return { code: first.code, message: rejectionMessage(first) }
  }

  const outsideWorkingHours = {
    code: 'OUTSIDE_WORKING_HOURS',
    message: 'Fora do horário de atendimento.',
  }
  const tooSoon = {
    code: 'TOO_SOON',
    message: 'Antecedência mínima de 120 minutos não respeitada.',
  }
  const inThePast = { code: 'IN_THE_PAST', message: 'Horário já passou.' }

  it('API-CA-03: a Ana no sábado 06/03 às 09:00 está fora do expediente', () => {
    expect(refusal('2027-03-06', '09:00')).toEqual(outsideWorkingHours)
  })

  it('API-CA-06: 09/03 às 10:00 é recusado pelo Recesso', () => {
    expect(refusal('2027-03-09', '10:00')).toEqual({
      code: 'CLINIC_BLOCKED',
      message: 'Data indisponível: Recesso.',
    })
  })

  it('API-CA-07: 10/03 às 14:30 e às 15:30 é recusado pela Reunião', () => {
    const meeting = {
      code: 'CLINIC_BLOCKED',
      message: 'Horário indisponível: Reunião.',
    }

    expect(refusal('2027-03-10', '14:30')).toEqual(meeting)
    expect(refusal('2027-03-10', '15:30')).toEqual(meeting)
  })

  it('API-CA-08: 12/03 às 10:00 é recusado pelo Exame da Ana', () => {
    const professional = ana({
      from: '2027-03-12',
      to: '2027-03-12',
      start: '10:15',
      end: '11:00',
      reason: 'Exame',
    })

    expect(refusal('2027-03-12', '10:00', context({ professional }))).toEqual({
      code: 'PROFESSIONAL_BLOCKED',
      message: 'Horário indisponível: Exame.',
    })
  })

  it('API-CA-11: a Ana em 11/03 às 09:00 é recusada pelo Congresso', () => {
    expect(refusal('2027-03-11', '09:00')).toEqual({
      code: 'PROFESSIONAL_BLOCKED',
      message: 'Data indisponível: Congresso.',
    })
  })

  it('API-CA-16: 07:00, igual a agora, é cedo demais', () => {
    expect(refusal('2027-03-01', '07:00')).toEqual(tooSoon)
  })

  it('API-CA-18: 01/03 às 06:59 e 26/02 às 09:00 já passaram', () => {
    expect(refusal('2027-03-01', '06:59')).toEqual(inThePast)
    expect(refusal('2027-02-26', '09:00')).toEqual(inThePast)
  })

  it('API-CA-19: 03/05 às 08:00 está além do horizonte, que vai até 30/04', () => {
    expect(refusal('2027-05-03', '08:00')).toEqual({
      code: 'BEYOND_HORIZON',
      message:
        'Fora do horizonte de agendamento: só é possível marcar até 30/04/2027.',
    })
  })
})
