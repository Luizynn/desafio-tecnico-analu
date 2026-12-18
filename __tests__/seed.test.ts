import { describe, expect, it } from 'vitest'
import { generateSeed } from '@/data/seed'
import { STATUSES } from '@/lib/types'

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

  it('tem todos os status no passado e Aguardando/Confirmada no futuro', () => {
    const now = REFERENCE.getTime()
    const past = seed.appointments.filter((a) => Date.parse(a.start) <= now)
    const future = seed.appointments.filter((a) => Date.parse(a.start) > now)
    expect(new Set(past.map((a) => a.status))).toEqual(new Set(STATUSES))
    const futureStatuses = new Set(future.map((a) => a.status))
    expect(futureStatuses.has('awaiting_confirmation')).toBe(true)
    expect(futureStatuses.has('confirmed')).toBe(true)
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
