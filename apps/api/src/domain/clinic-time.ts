// Tempo da clínica (API-D-03, API-D-12, API-D-13, API-D-18). O contrato de cada
// função está no topo de test/domain/clinic-time.test.ts.
//
// Só `Intl`, sem biblioteca de datas. Nenhuma função lê o relógio nem depende
// do fuso do processo: o fuso da clínica chega sempre como parâmetro, e as
// contas de calendário usam os métodos `UTC` do `Date`, que não variam com `TZ`.

/** Dia do calendário da clínica: 'YYYY-MM-DD'. */
export type LocalDate = string

/** Hora de relógio de parede, 24 horas: 'HH:MM'. */
export type WallTime = string

export type Weekday =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday'

export interface WallClock {
  date: LocalDate
  time: WallTime
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

// Na ordem de `getUTCDay()`, que começa no domingo.
const WEEKDAYS: readonly Weekday[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

interface WallParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

// Criar um `Intl.DateTimeFormat` é caro e a clínica usa sempre o mesmo fuso,
// então guardamos um por fuso. O cache não muda nenhum resultado.
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      // 'h23' evita que a meia-noite saia como '24', o que alguns motores
      // fazem com `hour12: false`.
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

/** Relógio de parede no fuso, lido do `Intl`. Os segundos vêm truncados. */
function wallPartsAt(instant: Date, timeZone: string): WallParts {
  const parts = formatterFor(timeZone).formatToParts(instant)
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value)
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  }
}

/**
 * Milissegundos UTC de uma data e hora lidas como se fossem UTC. Usa
 * `setUTCFullYear` em vez de `Date.UTC` porque `Date.UTC` trata os anos 0 a 99
 * como 1900 a 1999. Dia, mês ou hora fora da faixa transbordam para o seguinte,
 * o que `addDays` aproveita.
 */
function utcMs(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): number {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second, 0)
  return date.getTime()
}

/**
 * Offset do fuso naquele instante, em milissegundos (São Paulo: -3 h).
 * O `Intl` não expõe o offset diretamente, mas expõe o relógio de parede: lendo
 * esse relógio como se fosse UTC e subtraindo o instante, sobra o offset. O
 * instante é truncado no segundo porque o relógio lido também é.
 */
function offsetMsAt(instant: Date, timeZone: string): number {
  const wall = wallPartsAt(instant, timeZone)
  const wallAsUtc = utcMs(
    wall.year,
    wall.month,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  )
  const truncated = Math.floor(instant.getTime() / 1000) * 1000
  return wallAsUtc - truncated
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

function formatDate(year: number, month: number, day: number): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`
}

function parseDate(date: LocalDate): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number)
  return [year, month, day]
}

export function toWallClock(instant: Date, timeZone: string): WallClock {
  const wall = wallPartsAt(instant, timeZone)
  return {
    date: formatDate(wall.year, wall.month, wall.day),
    time: `${pad(wall.hour)}:${pad(wall.minute)}`,
  }
}

/**
 * Instante daquele relógio de parede. `null`: a hora não existe nesse dia e
 * fuso (API-D-18).
 *
 * O instante procurado é "parede lida como UTC" menos o offset, mas o offset
 * depende do próprio instante. Como o fuso muda de offset no máximo uma vez
 * perto daquele horário, só existem dois offsets possíveis: o de um dia antes e
 * o de um dia depois. Cada um gera um candidato, e só vale o candidato que,
 * convertido de volta, mostra exatamente a parede pedida.
 *   - Nenhum candidato confere: o relógio pulou essa hora, ela não existe.
 *   - Os dois conferem: a hora se repete; fica a primeira ocorrência.
 */
export function fromWallClock(
  date: LocalDate,
  time: WallTime,
  timeZone: string,
): Date | null {
  const matches = wallClockMatches(date, time, timeZone)
  if (matches.length === 0) return null
  return new Date(Math.min(...matches))
}

/**
 * Como `fromWallClock`, mas na hora repetida fica a última ocorrência. Serve ao
 * fim de um bloqueio por trecho, que pega as duas passagens da hora repetida
 * (ponto em aberto 3 das tarefas, aprovado).
 */
export function lastFromWallClock(
  date: LocalDate,
  time: WallTime,
  timeZone: string,
): Date | null {
  const matches = wallClockMatches(date, time, timeZone)
  if (matches.length === 0) return null
  return new Date(Math.max(...matches))
}

/** Os instantes (0, 1 ou 2) em que o relógio da clínica mostra aquela parede. */
function wallClockMatches(
  date: LocalDate,
  time: WallTime,
  timeZone: string,
): number[] {
  const [year, month, day] = parseDate(date)
  const [hour, minute] = time.split(':').map(Number)
  const wallAsUtc = utcMs(year, month, day, hour, minute)

  const candidates = [wallAsUtc - DAY_MS, wallAsUtc + DAY_MS]
    .map((probe) => wallAsUtc - offsetMsAt(new Date(probe), timeZone))
    .filter((candidate) => {
      const wall = toWallClock(new Date(candidate), timeZone)
      return wall.date === date && wall.time === time
    })
  // Sem mudança de offset os dois candidatos são o mesmo instante.
  return [...new Set(candidates)]
}

/** 'YYYY-MM-DDTHH:MM:SS±HH:MM', sempre com offset numérico, nunca 'Z'. */
export function formatInstant(instant: Date, timeZone: string): string {
  const wall = wallPartsAt(instant, timeZone)
  const offsetMinutes = Math.round(offsetMsAt(instant, timeZone) / MINUTE_MS)
  const sign = offsetMinutes < 0 ? '-' : '+'
  const absolute = Math.abs(offsetMinutes)
  const offset = `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`
  const date = formatDate(wall.year, wall.month, wall.day)
  const clock = `${pad(wall.hour)}:${pad(wall.minute)}:${pad(wall.second)}`
  return `${date}T${clock}${offset}`
}

/**
 * Soma no calendário, não em 24 horas de milissegundos (API-D-03): no dia em
 * que o relógio muda, 24 horas depois da meia-noite pode não ser o dia
 * seguinte. Em UTC todo dia tem 24 horas, então o transbordo do dia resolve.
 */
export function addDays(date: LocalDate, days: number): LocalDate {
  const [year, month, day] = parseDate(date)
  const result = new Date(utcMs(year, month, day + days))
  return formatDate(
    result.getUTCFullYear(),
    result.getUTCMonth() + 1,
    result.getUTCDate(),
  )
}

export function weekdayOf(date: LocalDate): Weekday {
  const [year, month, day] = parseDate(date)
  return WEEKDAYS[new Date(utcMs(year, month, day)).getUTCDay()]
}

/**
 * O `Date` aceita '2027-02-30' e transborda para 2 de março. Por isso, depois
 * do formato, a data só é real se somar zero dias devolver o mesmo texto.
 */
export function isRealDate(value: string): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  return addDays(value, 0) === value
}

/** Pré-condição: from <= to. Contado em dias UTC, que sempre têm 24 horas. */
export function inclusiveDayCount(from: LocalDate, to: LocalDate): number {
  const [fromYear, fromMonth, fromDay] = parseDate(from)
  const [toYear, toMonth, toDay] = parseDate(to)
  const difference =
    utcMs(toYear, toMonth, toDay) - utcMs(fromYear, fromMonth, fromDay)
  return difference / DAY_MS + 1
}
