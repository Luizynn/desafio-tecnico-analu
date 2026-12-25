// Bloqueios de agenda (API-D-06, API-D-10, API-D-16). O contrato está no topo
// de test/domain/blocks.test.ts.

import {
  addDays,
  isRealDate,
  lastFromWallClock,
  toWallClock,
  type LocalDate,
  type WallTime,
} from './clinic-time'
import type { Block, Clinic, Professional } from './entities'
import { overlaps, type Interval } from './interval'
import {
  minutesToWallTime,
  wallBoundaryInstant,
  wallTimeToMinutes,
} from './working-hours'

const MINUTE_MS = 60_000

export class InvalidBlockError extends Error {
  override name = 'InvalidBlockError'
}

export interface BlockingBlocks {
  clinic: Block | null
  professional: Block | null
}

const WALL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export function createBlock(data: Block): Block {
  const { from, to, start, end, reason } = data
  if (!isRealDate(from)) throw new InvalidBlockError(`Data inválida: ${from}.`)
  if (!isRealDate(to)) throw new InvalidBlockError(`Data inválida: ${to}.`)
  // Datas reais 'YYYY-MM-DD' ordenam igual em texto e no calendário.
  if (from > to)
    throw new InvalidBlockError(`O início ${from} vem depois do fim ${to}.`)
  if (typeof reason !== 'string' || reason.trim() === '')
    throw new InvalidBlockError('O motivo do bloqueio é obrigatório.')

  if (start === undefined && end === undefined) return { from, to, reason }

  if (start === undefined || end === undefined)
    throw new InvalidBlockError('Informe início e fim do trecho, ou nenhum.')
  if (!WALL_TIME.test(start) || !WALL_TIME.test(end))
    throw new InvalidBlockError(`Hora inválida: ${start} a ${end}.`)
  if (start >= end)
    throw new InvalidBlockError(`O trecho ${start} a ${end} não tem duração.`)
  return { from, to, start, end, reason }
}

/**
 * Instantes de um dia de parede, de 00:00 até 00:00 do dia seguinte, ou do
 * trecho `start`–`end` nesse dia (API-D-10, itens 2 e 3).
 */
function intervalOn(
  date: LocalDate,
  timeZone: string,
  stretch?: { start: WallTime; end: WallTime },
): Interval {
  if (!stretch)
    return {
      start: wallBoundaryInstant(date, '00:00', timeZone),
      end: wallBoundaryInstant(addDays(date, 1), '00:00', timeZone),
    }
  return {
    start: wallBoundaryInstant(date, stretch.start, timeZone),
    end: stretchEnd(date, stretch.end, timeZone),
  }
}

/**
 * Fim de um trecho. Se o minuto antes do fim se repete (o relógio volta), o
 * bloqueio pega as duas passagens: termina um minuto depois da última
 * ocorrência desse minuto. Assim 01:00–01:30 no dia em que 01:00–01:59 se
 * repete vai da primeira 01:00 até a segunda 01:30, e 00:30–01:00, que não tem
 * minuto repetido, termina na primeira 01:00. Nos outros casos vale a regra do
 * expediente (API-D-18, item 2).
 */
function stretchEnd(date: LocalDate, end: WallTime, timeZone: string): Date {
  const minutes = wallTimeToMinutes(end)
  if (minutes > 0) {
    const lastMinute = lastFromWallClock(
      date,
      minutesToWallTime(minutes - 1),
      timeZone,
    )
    if (lastMinute) return new Date(lastMinute.getTime() + MINUTE_MS)
  }
  return wallBoundaryInstant(date, end, timeZone)
}

/** O pedaço do bloqueio que se sobrepõe ao intervalo, ou null. */
function overlappingPiece(
  block: Block,
  interval: Interval,
  timeZone: string,
): Interval | null {
  const { from, to, start, end } = block

  // Sem `start` e `end`: um intervalo só, de 00:00 de `from` até o fim de `to`.
  if (start === undefined || end === undefined) {
    const whole = {
      start: intervalOn(from, timeZone).start,
      end: intervalOn(to, timeZone).end,
    }
    return overlaps(whole, interval) ? whole : null
  }

  // O trecho se repete em cada dia de `from` a `to`, mas o pedaço do dia D
  // fica dentro do dia D. Basta olhar os dias de parede que o intervalo toca.
  const firstDay = toWallClock(interval.start, timeZone).date
  const lastDay = toWallClock(interval.end, timeZone).date
  for (
    let date = firstDay > from ? firstDay : from;
    date <= lastDay && date <= to;
    date = addDays(date, 1)
  ) {
    const piece = intervalOn(date, timeZone, { start, end })
    if (overlaps(piece, interval)) return piece
  }
  return null
}

/**
 * Entre os bloqueios de uma origem que pegam o intervalo, vale o que começa
 * antes; em empate, o de dia inteiro (API-D-16, item 3). "Começa" é o início
 * do trecho que pega o intervalo, não a data `from`.
 */
function firstBlocking(
  blocks: readonly Block[],
  interval: Interval,
  timeZone: string,
): Block | null {
  let chosen: { block: Block; start: number } | null = null
  for (const block of blocks) {
    const piece = overlappingPiece(block, interval, timeZone)
    if (!piece) continue
    const start = piece.start.getTime()
    const wins =
      !chosen ||
      start < chosen.start ||
      (start === chosen.start &&
        block.start === undefined &&
        chosen.block.start !== undefined)
    if (wins) chosen = { block, start }
  }
  return chosen?.block ?? null
}

export function findBlocks(
  interval: Interval,
  clinic: Clinic,
  professional: Professional,
): BlockingBlocks {
  // As datas e horas de todo bloqueio são de parede no fuso da clínica.
  return {
    clinic: firstBlocking(clinic.blocks, interval, clinic.timeZone),
    professional: firstBlocking(professional.blocks, interval, clinic.timeZone),
  }
}
