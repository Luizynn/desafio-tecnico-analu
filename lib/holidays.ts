/**
 * Feriados nacionais e dias em que a clínica não atende (D-12).
 *
 * Só entram os feriados da lei federal. Carnaval e Corpus Christi são ponto
 * facultativo, e feriados estaduais e municipais dependem da cidade da clínica,
 * então ficam de fora. A Sexta-feira Santa muda todo ano e é calculada a partir
 * da Páscoa, sem lista fixa por ano.
 */
import { addDays, dayOfWeek, type DayKey } from './week'

const SUNDAY = 0

/** Feriados de data fixa: [mês, dia, nome]. */
const FIXED_HOLIDAYS: readonly (readonly [number, number, string])[] = [
  [1, 1, 'Confraternização Universal'],
  [4, 21, 'Tiradentes'],
  [5, 1, 'Dia do Trabalho'],
  [9, 7, 'Independência do Brasil'],
  [10, 12, 'Nossa Senhora Aparecida'],
  [11, 2, 'Finados'],
  [11, 15, 'Proclamação da República'],
  [11, 20, 'Dia Nacional de Zumbi e da Consciência Negra'],
  [12, 25, 'Natal'],
]

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Domingo de Páscoa no calendário gregoriano (algoritmo de Meeus/Jones/Butcher).
 * É só aritmética inteira, então não depende de fuso nem de biblioteca.
 */
function easterSunday(year: number): DayKey {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${pad(month)}-${pad(day)}`
}

const cache = new Map<number, ReadonlyMap<DayKey, string>>()

/** Feriados nacionais do ano, em ordem de data, com o nome de cada um. */
export function nationalHolidays(year: number): ReadonlyMap<DayKey, string> {
  const cached = cache.get(year)
  if (cached) return cached

  const entries: [DayKey, string][] = FIXED_HOLIDAYS.map(
    ([month, day, name]) => [`${year}-${pad(month)}-${pad(day)}`, name],
  )
  entries.push([addDays(easterSunday(year), -2), 'Sexta-feira Santa'])
  // DayKey em YYYY-MM-DD ordena certo como texto.
  entries.sort(([a], [b]) => (a < b ? -1 : 1))

  const holidays = new Map(entries)
  cache.set(year, holidays)
  return holidays
}

/** Nome do feriado nacional naquele dia, ou `undefined` se for dia comum. */
export function holidayName(day: DayKey): string | undefined {
  return nationalHolidays(Number(day.slice(0, 4))).get(day)
}

export function isHoliday(day: DayKey): boolean {
  return holidayName(day) !== undefined
}

/** A clínica não atende aos domingos nem em feriados nacionais (D-12). */
export function isClinicClosed(day: DayKey): boolean {
  return dayOfWeek(day) === SUNDAY || isHoliday(day)
}
