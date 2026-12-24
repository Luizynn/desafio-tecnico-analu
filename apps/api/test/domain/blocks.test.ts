/*
 * Contrato de `src/domain/blocks.ts` (API-D-06, API-D-10). O tipo `Block` está
 * em entities.ts (ver working-hours.test.ts).
 *
 *   class InvalidBlockError extends Error
 *
 *   createBlock(data: Block): Block
 *     Confere o dado antes de gravar e devolve o bloqueio com os mesmos campos
 *     (`reason` sem mudança; sem `start`/`end` quando dia inteiro). Lança
 *     InvalidBlockError quando: `from` ou `to` não é data real 'YYYY-MM-DD';
 *     from > to; só um entre `start` e `end`; `start` ou `end` fora de 'HH:MM'
 *     (00:00 a 23:59); start >= end; `reason` vazio ou só com espaços.
 *
 *   BlockingBlocks = { clinic: Block | null; professional: Block | null }
 *
 *   findBlocks(interval: Interval, clinic: Clinic,
 *              professional: Professional): BlockingBlocks
 *     Para cada origem, o bloqueio que se sobrepõe ao intervalo (com `overlaps`
 *     de interval.ts), ou null. `clinic.blocks` vale para qualquer
 *     profissional; `professional.blocks` só para ele. As datas e horas são de
 *     parede em `clinic.timeZone`. Dia inteiro: de 00:00 de `from` até 00:00 do
 *     dia seguinte a `to`. Trecho: [start, end) em cada dia de `from` a `to`.
 *     Devolve o próprio bloqueio (o motivo sai de `reason`, e a falta de
 *     `start` diz que é de dia inteiro).
 *     O desempate entre dois bloqueios da mesma origem (API-D-16) é cobrado no
 *     B2-T5, não aqui.
 */
import { describe, expect, it } from 'bun:test'

import {
  InvalidBlockError,
  createBlock,
  findBlocks,
} from '../../src/domain/blocks'
import { toWallClock } from '../../src/domain/clinic-time'
import type { Block, Clinic, Professional } from '../../src/domain/entities'
import { slotGrid } from '../../src/domain/slot-grid'
import { TIME_ZONE, ana, at, bruno, testClinic } from '../support/fixtures'

/** Horários da grade que nenhum bloqueio pega. */
function unblocked(
  professional: Professional,
  date: string,
  clinic: Clinic = testClinic(),
): string[] {
  return slotGrid({
    date,
    workingHours: professional.workingHours,
    durationMinutes: professional.durationMinutes,
    timeZone: clinic.timeZone,
  })
    .filter((slot) => {
      const found = findBlocks(slot, clinic, professional)
      return !found.clinic && !found.professional
    })
    .map((slot) => toWallClock(slot.start, TIME_ZONE).time)
}

// prettier-ignore
const ANA_DAY = [
  '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
]
// prettier-ignore
const BRUNO_DAY = [
  '09:00', '09:45', '10:30', '11:15', '12:00', '12:45', '13:30', '14:15',
]

describe('bloqueio de dia inteiro', () => {
  it.each(['2027-03-08', '2027-03-09'])(
    'o Recesso da clínica esvazia %s para os dois profissionais',
    (date) => {
      expect(unblocked(ana(), date)).toEqual([])
      expect(unblocked(bruno(), date)).toEqual([])
    },
  )

  it('os dias vizinhos do Recesso continuam com horários', () => {
    expect(unblocked(ana(), '2027-03-05')).toEqual(ANA_DAY)
    expect(unblocked(ana(), '2027-03-10')).not.toEqual([])
    expect(unblocked(bruno(), '2027-03-05')).toEqual(BRUNO_DAY)
    expect(unblocked(bruno(), '2027-03-10')).not.toEqual([])
  })

  it('diz qual bloqueio da clínica pegou o horário', () => {
    const found = findBlocks(at('2027-03-09', '10:00', 30), testClinic(), ana())

    expect(found).toEqual({
      clinic: { from: '2027-03-08', to: '2027-03-09', reason: 'Recesso' },
      professional: null,
    })
  })

  it.each([
    ['termina à meia-noite do primeiro dia', '2027-03-07', '23:30', false],
    ['atravessa a meia-noite para o primeiro dia', '2027-03-07', '23:45', true],
    ['começa à meia-noite do primeiro dia', '2027-03-08', '00:00', true],
    ['é o último horário do último dia', '2027-03-09', '23:30', true],
    ['começa à meia-noite depois do último dia', '2027-03-10', '00:00', false],
  ])(
    'o dia inteiro segue o calendário da clínica: consulta que %s',
    (_case, date, time, blocked) => {
      const found = findBlocks(at(date, time, 30), testClinic(), bruno())

      expect(found.clinic !== null).toBe(blocked)
    },
  )
})

describe('bloqueio de trecho', () => {
  it('a Reunião tira os horários das 14:00 às 16:00', () => {
    // prettier-ignore
    expect(unblocked(ana(), '2027-03-10')).toEqual([
      '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
      '16:00', '16:30', '17:00', '17:30',
    ])
  })

  it.each([
    ['13:30', false],
    ['13:45', true],
    ['14:30', true],
    ['15:30', true],
    ['15:59', true],
    ['16:00', false],
  ])(
    'consulta de 30 minutos às %s é bloqueada pela Reunião: %p',
    (time, blocked) => {
      const found = findBlocks(at('2027-03-10', time, 30), testClinic(), ana())

      expect(found.clinic?.reason ?? null).toBe(blocked ? 'Reunião' : null)
    },
  )

  const exam: Block = {
    from: '2027-03-12',
    to: '2027-03-12',
    start: '10:15',
    end: '11:00',
    reason: 'Exame',
  }

  it('tira toda consulta que se sobrepõe, e encostar não conflita', () => {
    // prettier-ignore
    expect(unblocked(ana(exam), '2027-03-12')).toEqual([
      '08:00', '08:30', '09:00', '09:30', '11:00', '11:30',
      '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
    ])
  })

  it('diz qual bloqueio do profissional pegou o horário', () => {
    const found = findBlocks(
      at('2027-03-12', '10:00', 30),
      testClinic(),
      ana(exam),
    )

    expect(found).toEqual({ clinic: null, professional: exam })
  })

  it('um trecho que cruza o almoço tira o fim da manhã e o começo da tarde', () => {
    const clinic = testClinic({
      from: '2027-03-15',
      to: '2027-03-15',
      start: '11:00',
      end: '15:00',
      reason: 'Manutenção',
    })

    // prettier-ignore
    expect(unblocked(ana(), '2027-03-15', clinic)).toEqual([
      '08:00', '08:30', '09:00', '09:30', '10:00', '10:30',
      '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
    ])
  })

  const training = () =>
    testClinic({
      from: '2027-03-17',
      to: '2027-03-18',
      start: '08:00',
      end: '10:00',
      reason: 'Treinamento',
    })

  it.each(['2027-03-17', '2027-03-18'])(
    'trecho de vários dias vale em %s',
    (date) => {
      expect(unblocked(ana(), date, training())).toEqual(ANA_DAY.slice(4))
    },
  )

  it.each(['2027-03-16', '2027-03-19'])(
    'trecho de vários dias não vale em %s',
    (date) => {
      expect(unblocked(ana(), date, training())).toEqual(ANA_DAY)
    },
  )

  it('trecho de vários dias não bloqueia a noite entre eles', () => {
    const found = findBlocks(at('2027-03-17', '22:00', 30), training(), ana())

    expect(found.clinic).toBeNull()
  })
})

describe('de quem é o bloqueio', () => {
  it('o Congresso esvazia o dia da Ana', () => {
    expect(unblocked(ana(), '2027-03-11')).toEqual([])
  })

  it('o Congresso da Ana não vale para o Bruno', () => {
    expect(unblocked(bruno(), '2027-03-11')).toEqual(BRUNO_DAY)
  })

  it('informa os dois quando a clínica e o profissional bloqueiam o horário', () => {
    const vacation: Block = {
      from: '2027-03-08',
      to: '2027-03-08',
      reason: 'Férias',
    }

    const found = findBlocks(
      at('2027-03-08', '09:00', 30),
      testClinic(),
      ana(vacation),
    )

    expect(found.clinic?.reason).toBe('Recesso')
    expect(found.professional).toEqual(vacation)
  })

  it('horário sem bloqueio não aponta nenhum', () => {
    const found = findBlocks(at('2027-03-02', '09:00', 30), testClinic(), ana())

    expect(found).toEqual({ clinic: null, professional: null })
  })
})

describe('dados de um bloqueio', () => {
  const valid = { from: '2027-03-10', to: '2027-03-10', reason: 'Reunião' }

  it.each<[string, Block]>([
    ['um dia inteiro', valid],
    ['vários dias', { ...valid, to: '2027-03-12' }],
    ['um trecho', { ...valid, start: '14:00', end: '16:00' }],
  ])('aceita %s', (_case, data) => {
    expect(createBlock(data)).toEqual(data)
  })

  it.each<[string, Block]>([
    ['from depois de to', { ...valid, from: '2027-03-11' }],
    ['from que não é data real', { ...valid, from: '2027-02-30' }],
    ['to fora do formato', { ...valid, to: '10/03/2027' }],
    ['só start', { ...valid, start: '14:00' }],
    ['só end', { ...valid, end: '16:00' }],
    ['start igual a end', { ...valid, start: '14:00', end: '14:00' }],
    ['start depois de end', { ...valid, start: '16:00', end: '14:00' }],
    ['hora fora do formato', { ...valid, start: '9:00', end: '16:00' }],
    [
      'hora que não existe no relógio',
      { ...valid, start: '14:00', end: '25:00' },
    ],
    ['reason vazio', { ...valid, reason: '' }],
    ['reason só com espaços', { ...valid, reason: '   ' }],
  ])('recusa %s', (_case, data) => {
    expect(() => createBlock(data)).toThrow(InvalidBlockError)
  })
})
