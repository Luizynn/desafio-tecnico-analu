import { describe, expect, it } from 'vitest'
import { generateSeed } from '@/data/seed'
import { isClinicClosed } from '@/lib/holidays'
import { STATUSES } from '@/lib/types'
import { addDays, dayOfWeek, toDayKey, type DayKey } from '@/lib/week'

// Mesmo `agora` da história 01: sexta-feira, 14:00 em São Paulo.
const REFERENCE = new Date('2026-12-18T14:00:00-03:00')

const hourInSaoPaulo = (iso: string) =>
  Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .format(new Date(iso))
      .replace(':', '.'),
  )

describe('generateSeed', () => {
  const seed = generateSeed(REFERENCE)

  it('é determinístico para a mesma data de referência', () => {
    expect(generateSeed(new Date(REFERENCE))).toEqual(seed)
  })

  it('gera pelo menos 30 consultas e 2 profissionais', () => {
    expect(seed.appointments.length).toBeGreaterThanOrEqual(30)
    expect(seed.professionals.length).toBeGreaterThanOrEqual(2)
  })

  it('tem ids únicos e só referencia profissionais existentes', () => {
    const ids = seed.appointments.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
    const professionalIds = new Set(seed.professionals.map((p) => p.id))
    for (const a of seed.appointments) {
      expect(professionalIds.has(a.professionalId)).toBe(true)
    }
  })

  // D-10: no futuro só Aguardando, Confirmada ou Cancelada; no passado, os 5 status.
  it('tem os 5 status no passado e nenhuma consulta futura Realizada ou Não compareceu', () => {
    const now = REFERENCE.getTime()
    const past = seed.appointments.filter((a) => Date.parse(a.start) <= now)
    const future = seed.appointments.filter((a) => Date.parse(a.start) > now)
    expect(new Set(past.map((a) => a.status))).toEqual(new Set(STATUSES))
    const futureStatuses = new Set(future.map((a) => a.status))
    expect(futureStatuses).toEqual(
      new Set(['awaiting_confirmation', 'confirmed', 'cancelled']),
    )
    expect(futureStatuses.has('completed')).toBe(false)
    expect(futureStatuses.has('no_show')).toBe(false)
  })

  it('marca tudo em horário comercial de São Paulo (8h às 18h)', () => {
    for (const a of seed.appointments) {
      expect(a.start).toMatch(/Z$/)
      const startHour = hourInSaoPaulo(a.start)
      const end = new Date(Date.parse(a.start) + a.durationMinutes * 60_000)
      expect(startHour).toBeGreaterThanOrEqual(8)
      expect(hourInSaoPaulo(end.toISOString())).toBeLessThanOrEqual(18)
    }
  })
})

// Meio-dia em São Paulo de cada dia de 2026 e 2027, como data de referência.
const EVERY_DAY: DayKey[] = []
for (let day = '2026-01-01'; day <= '2027-12-31'; day = addDays(day, 1)) {
  EVERY_DAY.push(day)
}
const noonOf = (day: DayKey) => new Date(`${day}T12:00:00-03:00`)

describe('generateSeed sem dia fechado (CA-256; D-59)', () => {
  const seeds = EVERY_DAY.map((reference) => ({
    reference,
    appointments: generateSeed(noonOf(reference)).appointments,
  }))

  it('cobre os 730 dias de 2026 e 2027', () => {
    expect(seeds).toHaveLength(730)
  })

  it('nenhuma consulta cai em domingo nem em feriado', () => {
    const onClosedDay = seeds.flatMap(({ reference, appointments }) =>
      appointments
        .map((a) => toDayKey(new Date(a.start)))
        .filter((day) => isClinicClosed(day))
        .map((day) => `referência ${reference}: consulta em ${day}`),
    )
    expect(onClosedDay).toEqual([])
  })

  it('há pelo menos 30 consultas com qualquer data de referência', () => {
    const short = seeds
      .filter(({ appointments }) => appointments.length < 30)
      .map(
        ({ reference, appointments }) => `${reference}: ${appointments.length}`,
      )
    expect(short).toEqual([])
  })

  it('no pior caso de feriados em dia útil ainda há pelo menos 36 consultas', () => {
    // De 14/04/2025 a 04/05/2025: Sexta-feira Santa (18), Tiradentes (21) e
    // Dia do Trabalho (1º/05) caem em dia útil, o máximo numa janela (D-59).
    const closedWeekdays: DayKey[] = []
    for (let day = '2025-04-14'; day <= '2025-05-04'; day = addDays(day, 1)) {
      const weekday = dayOfWeek(day)
      if (weekday >= 1 && weekday <= 5 && isClinicClosed(day)) {
        closedWeekdays.push(day)
      }
    }
    expect(closedWeekdays).toEqual(['2025-04-18', '2025-04-21', '2025-05-01'])
    const { appointments } = generateSeed(noonOf('2025-04-23'))
    expect(appointments.length).toBeGreaterThanOrEqual(36)
  })

  it('dia útil aberto tem 3 ou 4 consultas e sábado, até 2', () => {
    // Semana do Natal de 2026: quinta 24 é útil, sexta 25 é feriado.
    const { appointments } = generateSeed(noonOf('2026-12-23'))
    const count = new Map<DayKey, number>()
    for (const a of appointments) {
      const day = toDayKey(new Date(a.start))
      count.set(day, (count.get(day) ?? 0) + 1)
    }
    // As três semanas do seed: de segunda 14/12/2026 a domingo 03/01/2027.
    for (let day = '2026-12-14'; day <= '2027-01-03'; day = addDays(day, 1)) {
      if (isClinicClosed(day)) continue
      const total = count.get(day) ?? 0
      if (dayOfWeek(day) === 6) {
        expect(total, day).toBeLessThanOrEqual(2)
      } else {
        expect(total, day).toBeGreaterThanOrEqual(3)
        expect(total, day).toBeLessThanOrEqual(4)
      }
    }
  })

  it('a mesma data de referência dá o mesmo resultado', () => {
    for (const day of ['2026-01-01', '2026-12-23', '2027-12-31']) {
      expect(generateSeed(noonOf(day))).toEqual(generateSeed(noonOf(day)))
    }
  })
})
