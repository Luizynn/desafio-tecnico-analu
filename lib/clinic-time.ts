/**
 * Conversão entre instantes e o "relógio de parede" da clínica (São Paulo).
 *
 * Por que sem biblioteca de datas: `Intl.DateTimeFormat` já sabe converter um
 * instante para qualquer fuso, e o caminho inverso (horário de parede para
 * instante) cabe em poucas linhas, abaixo. O Brasil não tem horário de verão
 * desde 2019, mas o código não depende disso: ele lê o offset do próprio Intl.
 *
 * Nada aqui depende do fuso do processo (`TZ`): só usamos `Date.UTC`, os
 * métodos `getUTC*` e o Intl com `timeZone` explícito.
 */

export const CLINIC_TIME_ZONE = 'America/Sao_Paulo'

/** Um instante: `Date` ou milissegundos desde a época (D-01). */
export type Instant = Date | number

export function toMillis(instant: Instant): number {
  return typeof instant === 'number' ? instant : instant.getTime()
}

/** Data e hora "de relógio de parede" em São Paulo. `month` vai de 1 a 12. */
export interface WallClock {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
  readonly millisecond: number
}

const clinicPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: CLINIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  // h23 faz a meia-noite sair como 00, e não 24.
  hourCycle: 'h23',
})

/** O que um relógio em São Paulo mostra no instante dado. */
export function toClinicWallClock(instant: Instant): WallClock {
  const ms = toMillis(instant)
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {}
  for (const part of clinicPartsFormatter.formatToParts(ms)) {
    parts[part.type] = Number(part.value)
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
    // Intl não devolve milissegundos; eles não dependem do fuso.
    millisecond: ((ms % 1000) + 1000) % 1000,
  }
}

/**
 * Lê o horário de parede como se fosse UTC. `Date.UTC` normaliza valores fora
 * da faixa (dia 32 vira dia 1 do mês seguinte), o que permite somar dias de
 * calendário sem contar milissegundos.
 */
export function wallClockAsUtc(wall: WallClock): number {
  return Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
    wall.millisecond,
  )
}

/** Diferença entre o horário de parede em São Paulo e o UTC, no instante dado. */
function clinicOffsetMs(ms: number): number {
  return wallClockAsUtc(toClinicWallClock(ms)) - ms
}

/**
 * Instante (em ms) em que São Paulo marca o horário de parede dado.
 * Primeiro chuta usando o offset no próprio "horário como UTC" e depois corrige
 * com o offset do instante encontrado, o que cobre uma eventual troca de offset
 * (horário de verão) entre os dois pontos.
 */
export function fromClinicWallClock(wall: WallClock): number {
  const asUtc = wallClockAsUtc(wall)
  const guess = asUtc - clinicOffsetMs(asUtc)
  return asUtc - clinicOffsetMs(guess)
}
