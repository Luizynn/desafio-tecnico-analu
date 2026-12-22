/**
 * Contrato esperado de `@/lib/clinic-hours` (fase 5; D-24): fonte única do
 * horário da clínica, usada pelo seed, pela validação e pelo modal de remarcar.
 *
 * - CLINIC_OPEN_HOUR = 8, CLINIC_CLOSE_HOUR = 18 (horas inteiras, São Paulo)
 * - SLOT_MINUTES = 30
 * - availableStartTimes(durationMinutes: number): string[]
 *     horários de início "HH:mm", de CLINIC_OPEN_HOUR até o último início em
 *     que a consulta termina até CLINIC_CLOSE_HOUR, de SLOT_MINUTES em
 *     SLOT_MINUTES. Duração que não cabe no dia (<= 0 ou > 10 h) devolve [].
 */
import { describe, expect, it } from 'vitest'
import {
  CLINIC_CLOSE_HOUR,
  CLINIC_OPEN_HOUR,
  SLOT_MINUTES,
  availableStartTimes,
} from '@/lib/clinic-hours'
import { generateSeed } from '@/data/seed'
import { toClinicWallClock } from '@/lib/clinic-time'

describe('constantes do horário da clínica', () => {
  it('abre às 8h, fecha às 18h e usa passo de 30 minutos (D-24)', () => {
    expect(CLINIC_OPEN_HOUR).toBe(8)
    expect(CLINIC_CLOSE_HOUR).toBe(18)
    expect(SLOT_MINUTES).toBe(30)
  })
})

describe('availableStartTimes', () => {
  it('30 min: de 08:00 a 17:30, 20 opções', () => {
    const times = availableStartTimes(30)
    expect(times).toHaveLength(20)
    expect(times[0]).toBe('08:00')
    expect(times[1]).toBe('08:30')
    expect(times.at(-1)).toBe('17:30')
  })

  it.each([45, 60])('%i min: de 08:00 a 17:00, 19 opções', (duration) => {
    const times = availableStartTimes(duration)
    expect(times).toHaveLength(19)
    expect(times[0]).toBe('08:00')
    expect(times.at(-1)).toBe('17:00')
  })

  it('90 min: último início às 16:30', () => {
    expect(availableStartTimes(90).at(-1)).toBe('16:30')
  })

  it('o dia inteiro só tem o início de abertura', () => {
    expect(availableStartTimes(600)).toEqual(['08:00'])
  })

  it.each([0, -30, 601, Number.NaN])(
    'duração %s não cabe no dia: lista vazia',
    (duration) => {
      expect(availableStartTimes(duration)).toEqual([])
    },
  )

  it('as opções são strings HH:mm em ordem crescente, sem repetição', () => {
    const times = availableStartTimes(30)
    expect(times.every((t) => /^\d{2}:\d{2}$/.test(t))).toBe(true)
    expect([...times].sort()).toEqual(times)
    expect(new Set(times).size).toBe(times.length)
  })
})

describe('o seed usa a mesma faixa (D-24)', () => {
  it('toda consulta do seed começa em um dos horários oferecidos para a duração dela', () => {
    const { appointments } = generateSeed(new Date('2026-12-18T14:00:00-03:00'))
    for (const a of appointments) {
      const wall = toClinicWallClock(Date.parse(a.start))
      const hhmm = `${String(wall.hour).padStart(2, '0')}:${String(wall.minute).padStart(2, '0')}`
      expect(availableStartTimes(a.durationMinutes)).toContain(hhmm)
    }
  })
})
