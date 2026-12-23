import type { Clock } from '../../../application/ports/clock'

export function createSystemClock(): Clock {
  throw new Error('não implementado')
}

export function createFixedClock(_instant: Date): Clock {
  throw new Error('não implementado')
}

export function createClockFromEnv(
  _env: Record<string, string | undefined>,
): Clock {
  throw new Error('não implementado')
}
