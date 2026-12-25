// Feriados nacionais em que o seed de demonstração não marca consulta
// (API-D-31, item 7). Espelho de `apps/web/lib/holidays.ts` (D-12 e D-59 do
// front), que é a origem: o backend não importa do front. Mudou lá, muda aqui.
//
// Só os feriados da lei federal: os de data fixa e a Sexta-feira Santa, que é
// calculada a partir da Páscoa. Carnaval e Corpus Christi são ponto
// facultativo e continuam com expediente. O motor de disponibilidade não
// conhece feriados (D-84, item 3, do front): esta lista só vale para o seed.

import { addDays, type LocalDate } from '../../../domain/clinic-time'

/** Feriados de data fixa, em `MM-DD`, na ordem do ano. */
const FIXED_HOLIDAYS: readonly string[] = [
  '01-01', // Confraternização Universal
  '04-21', // Tiradentes
  '05-01', // Dia do Trabalho
  '09-07', // Independência do Brasil
  '10-12', // Nossa Senhora Aparecida
  '11-02', // Finados
  '11-15', // Proclamação da República
  '11-20', // Dia Nacional de Zumbi e da Consciência Negra
  '12-25', // Natal
]

const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Domingo de Páscoa no calendário gregoriano (algoritmo de Meeus/Jones/Butcher),
 * o mesmo do front. Só aritmética inteira: não depende de fuso.
 */
function easterSunday(year: number): LocalDate {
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

/** A data (`YYYY-MM-DD`, no fuso da clínica) é feriado nacional. */
export function isNationalHoliday(date: LocalDate): boolean {
  const year = Number(date.slice(0, 4))
  if (FIXED_HOLIDAYS.includes(date.slice(5))) return true
  // Sexta-feira Santa: dois dias antes do Domingo de Páscoa.
  return date === addDays(easterSunday(year), -2)
}
