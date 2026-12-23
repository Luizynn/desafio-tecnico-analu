import type { Clock } from '../../../application/ports/clock'

/** Relógio real: cada `now()` lê o instante atual do processo. */
export function createSystemClock(): Clock {
  return { now: () => new Date() }
}

/**
 * Relógio parado em `instant`. Guarda só o número de milissegundos, então
 * alterar o `Date` recebido ou algum `Date` devolvido não muda o relógio.
 */
export function createFixedClock(instant: Date): Clock {
  const epochMs = instant.getTime()
  return { now: () => new Date(epochMs) }
}

/**
 * Escolhe o relógio pela variável `API_NOW` (API-D-20): ausente ou vazia usa o
 * relógio real; com um instante ISO 8601 com offset, fixa o relógio nele.
 * Valor inválido lança erro para o servidor não subir com um tempo errado.
 */
export function createClockFromEnv(
  env: Record<string, string | undefined>,
): Clock {
  const value = env.API_NOW
  if (value === undefined || value === '') return createSystemClock()
  return createFixedClock(parseIsoInstant(value))
}

// Data, hora com minutos (segundos e fração opcionais) e offset obrigatório.
// Exemplo: 2027-02-26T09:00:00-03:00, 2027-02-26T12:00:00.500Z.
const ISO_INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|([+-])(\d{2}):(\d{2}))$/

const EXPECTED_FORMAT =
  'ISO 8601 com data, hora e offset, como 2027-02-26T09:00:00-03:00 ou 2027-02-26T12:00:00Z'

/**
 * Converte o texto em instante sem depender do parser de `Date`, que aceita
 * formatos demais e "corrige" datas inexistentes (30 de fevereiro vira março).
 */
function parseIsoInstant(value: string): Date {
  const invalid = (reason: string) =>
    new Error(
      `API_NOW inválida: "${value}" ${reason}. Use ${EXPECTED_FORMAT}, ou deixe a variável vazia para usar o relógio real.`,
    )

  const match = ISO_INSTANT.exec(value)
  if (!match) throw invalid('não está no formato esperado')

  const [, year, month, day, hour, minute, second, fraction, offset] = match
  const sign = match[9]
  const offsetHour = match[10]
  const offsetMinute = match[11]

  const y = Number(year)
  const mo = Number(month)
  const d = Number(day)
  if (mo < 1 || mo > 12) throw invalid(`tem o mês ${month}, que não existe`)
  if (d < 1 || d > daysInMonth(y, mo))
    throw invalid(`tem o dia ${day}, que não existe em ${year}-${month}`)

  const h = Number(hour)
  const mi = Number(minute)
  const s = Number(second ?? '0')
  if (h > 23 || mi > 59 || s > 59)
    throw invalid(
      `tem a hora ${hour}:${minute}${second ? `:${second}` : ''}, que não existe`,
    )

  let offsetMinutes = 0
  if (offset !== 'Z') {
    const oh = Number(offsetHour)
    const om = Number(offsetMinute)
    if (oh > 23 || om > 59)
      throw invalid(`tem o offset ${offset}, que não existe`)
    offsetMinutes = (sign === '-' ? -1 : 1) * (oh * 60 + om)
  }

  // A fração pode ter qualquer número de dígitos; `Date` guarda milissegundos.
  const ms = Number((fraction ?? '').padEnd(3, '0').slice(0, 3))

  // setUTCFullYear evita que anos de 0 a 99 virem 1900 a 1999, como em Date.UTC.
  const wallClockAsUtc = new Date(0)
  wallClockAsUtc.setUTCFullYear(y, mo - 1, d)
  wallClockAsUtc.setUTCHours(h, mi, s, ms)

  // O texto está na parede do offset; tirar o offset leva para UTC.
  return new Date(wallClockAsUtc.getTime() - offsetMinutes * 60_000)
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}
