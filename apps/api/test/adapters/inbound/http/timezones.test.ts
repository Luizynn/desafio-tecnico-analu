/**
 * Outros fusos e horário de verão nas rotas (B6-T1). API-CA-47, 48 e 49;
 * API-D-03, API-D-14 e API-D-18.
 */
import { describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import type { Professional } from '../../../../src/domain/entities'
import { repositoriesFor } from '../../../support/application'
import {
  MANAUS,
  NEW_YORK,
  ana,
  clinicIn,
  sundayProfessional,
} from '../../../support/fixtures'

interface Slot {
  time: string
  start: string
  end: string
}

interface Availability {
  timeZone: string
  days: { date: string; weekday: string; slots: Slot[] }[]
}

/** App com repositórios novos: cada teste tem a sua agenda. */
function appFor(timeZone: string, professional: Professional, now: string) {
  const app = createApp({
    repositories: repositoriesFor(clinicIn(timeZone), professional),
    clock: createFixedClock(new Date(now)),
  })

  return {
    async day(date: string) {
      const response = await app.request(
        `/professionals/${professional.id}/availability?from=${date}&to=${date}`,
      )
      expect(response.status).toBe(200)
      const body = (await response.json()) as Availability
      expect(body.timeZone).toBe(timeZone)
      return body.days[0]
    },
    book(start: string) {
      return app.request('/appointments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          professionalId: professional.id,
          start,
          patientName: 'Paula Reis',
        }),
      })
    },
  }
}

const slot = (time: string, start: string, end: string) => ({
  time,
  start,
  end,
})

describe('clínica em America/Manaus (API-CA-47)', () => {
  const manaus = () => appFor(MANAUS, ana(), '2027-03-01T07:00:00-04:00')

  it('o primeiro horário do dia seguinte é 08:00 com offset -04:00', async () => {
    const day = await manaus().day('2027-03-02')

    expect(day.slots[0]).toEqual(
      slot('08:00', '2027-03-02T08:00:00-04:00', '2027-03-02T08:30:00-04:00'),
    )
  })

  it('no próprio dia, o primeiro horário é 09:00', async () => {
    const day = await manaus().day('2027-03-01')

    expect(day.slots[0]).toEqual(
      slot('09:00', '2027-03-01T09:00:00-04:00', '2027-03-01T09:30:00-04:00'),
    )
  })

  it('marcar 12:00Z cria a consulta das 08:00 de Manaus', async () => {
    const response = await manaus().book('2027-03-02T12:00:00Z')

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({
      start: '2027-03-02T08:00:00-04:00',
      end: '2027-03-02T08:30:00-04:00',
    })
  })

  it('marcar 11:30Z é recusado por estar fora do expediente', async () => {
    const response = await manaus().book('2027-03-02T11:30:00Z')

    expect(response.status).toBe(422)
    expect(await response.json()).toMatchObject({
      error: { code: 'OUTSIDE_WORKING_HOURS' },
    })
  })
})

describe('dia em que o relógio pula em America/New_York (API-CA-48)', () => {
  const spring = () =>
    appFor(
      NEW_YORK,
      sundayProfessional('01:00', '04:00'),
      '2027-03-10T09:00:00-05:00',
    )

  it('traz exatamente 01:00, 01:30, 03:00 e 03:30, sem a hora pulada', async () => {
    const day = await spring().day('2027-03-14')

    expect(day.weekday).toBe('sunday')
    expect(day.slots).toEqual([
      slot('01:00', '2027-03-14T01:00:00-05:00', '2027-03-14T01:30:00-05:00'),
      slot('01:30', '2027-03-14T01:30:00-05:00', '2027-03-14T03:00:00-04:00'),
      slot('03:00', '2027-03-14T03:00:00-04:00', '2027-03-14T03:30:00-04:00'),
      slot('03:30', '2027-03-14T03:30:00-04:00', '2027-03-14T04:00:00-04:00'),
    ])
  })

  it('marcar 01:30 cria consulta que termina 03:00 com offset -04:00', async () => {
    const response = await spring().book('2027-03-14T01:30:00-05:00')

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({
      start: '2027-03-14T01:30:00-05:00',
      end: '2027-03-14T03:00:00-04:00',
      durationMinutes: 30,
    })
  })
})

describe('dia em que o relógio volta em America/New_York (API-CA-49)', () => {
  const fall = () =>
    appFor(
      NEW_YORK,
      sundayProfessional('00:00', '03:00'),
      '2027-11-01T09:00:00-04:00',
    )

  it('traz a lista com a hora repetida uma vez só, com offset -04:00', async () => {
    const day = await fall().day('2027-11-07')

    expect(day.slots).toEqual([
      slot('00:00', '2027-11-07T00:00:00-04:00', '2027-11-07T00:30:00-04:00'),
      slot('00:30', '2027-11-07T00:30:00-04:00', '2027-11-07T01:00:00-04:00'),
      slot('01:00', '2027-11-07T01:00:00-04:00', '2027-11-07T01:30:00-04:00'),
      slot('01:30', '2027-11-07T01:30:00-04:00', '2027-11-07T01:00:00-05:00'),
      slot('02:00', '2027-11-07T02:00:00-05:00', '2027-11-07T02:30:00-05:00'),
      slot('02:30', '2027-11-07T02:30:00-05:00', '2027-11-07T03:00:00-05:00'),
    ])
  })

  it('marcar a segunda 01:30 dá 201 e mantém o offset -05:00', async () => {
    const response = await fall().book('2027-11-07T01:30:00-05:00')

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({
      start: '2027-11-07T01:30:00-05:00',
      end: '2027-11-07T02:00:00-05:00',
    })
  })

  it('a primeira e a segunda 01:30 podem ser marcadas as duas', async () => {
    const app = fall()

    const first = await app.book('2027-11-07T01:30:00-04:00')
    const second = await app.book('2027-11-07T01:30:00-05:00')

    expect([first.status, second.status]).toEqual([201, 201])
  })

  it('com bloqueio das 01:00 às 01:30, marcar a segunda 01:00 dá 422', async () => {
    const professional: Professional = {
      ...sundayProfessional('00:00', '03:00'),
      blocks: [
        {
          from: '2027-11-07',
          to: '2027-11-07',
          start: '01:00',
          end: '01:30',
          reason: 'Manutenção',
        },
      ],
    }
    const app = appFor(NEW_YORK, professional, '2027-11-01T09:00:00-04:00')

    const response = await app.book('2027-11-07T01:00:00-05:00')

    expect(response.status).toBe(422)
    expect(await response.json()).toMatchObject({
      error: { code: 'PROFESSIONAL_BLOCKED' },
    })
  })
})
