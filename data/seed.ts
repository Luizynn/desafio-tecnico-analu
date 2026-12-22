/**
 * Dados fictícios da agenda.
 *
 * `generateSeed(referenceDate)` gera sempre o mesmo resultado para a mesma data de
 * referência: usa um gerador pseudoaleatório (PRNG) com semente fixa e nunca lê o
 * relógio nem o fuso do processo. As consultas ficam espalhadas na semana anterior,
 * na atual e na seguinte (segunda a domingo, D-05), em horário comercial de São Paulo,
 * nunca em dia sem atendimento (domingo ou feriado, `isClinicClosed`, D-12 e D-59).
 * A conversão de fuso, o cálculo da semana e os feriados vêm de `lib/`, os mesmos da
 * agenda.
 *
 * Nomes e telefones são inventados. Os telefones seguem o padrão (11) 90000-00xx.
 */
import { CLINIC_CLOSE_HOUR, CLINIC_OPEN_HOUR } from '@/lib/clinic-hours'
import { fromClinicWallClock } from '@/lib/clinic-time'
import { isClinicClosed } from '@/lib/holidays'
import type { Appointment, Professional, Status } from '@/lib/types'
import {
  addWeeks,
  startOfWeek,
  toDayKey,
  weekDays,
  type DayKey,
} from '@/lib/week'

export interface Seed {
  readonly professionals: readonly Professional[]
  readonly appointments: readonly Appointment[]
}

const SEED = 20261218

const SATURDAY_INDEX = 5

const PROFESSIONALS: readonly Professional[] = [
  { id: 'prof-1', name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
  { id: 'prof-2', name: 'Dr. Bruno Fictício', specialty: 'Dermatologia' },
  { id: 'prof-3', name: 'Dra. Carla Modelo', specialty: 'Pediatria' },
]

const PATIENT_NAMES: readonly string[] = [
  'Alice Teste',
  'Bernardo Exemplo',
  'Cecília Amostra',
  'Davi Fictício',
  'Elisa Modelo',
  'Fábio Simulado',
  'Gabriela Teste',
  'Heitor Exemplo',
  'Isadora Amostra',
  'João Fictício',
  'Laura Modelo',
  'Miguel Simulado',
  'Nina Teste',
  'Otávio Exemplo',
  'Paula Amostra',
  'Rafael Fictício',
  'Sofia Modelo',
  'Tiago Simulado',
  'Valentina Teste',
  'Yuri Exemplo',
]

/** Telefone obviamente falso: (11) 90000-0001, (11) 90000-0002, ... */
const fakePhone = (index: number) =>
  `(11) 90000-${String(index + 1).padStart(4, '0')}`

/** Mulberry32: PRNG de 32 bits, curto e suficiente para dados de exemplo. */
function createRandom(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    /** Inteiro entre `min` e `max`, os dois inclusos. */
    int: (min: number, max: number) =>
      min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T =>
      items[Math.floor(next() * items.length)],
  }
}

/** Instante em que São Paulo marca `hour:minute` no dia `day` (`YYYY-MM-DD`). */
function clinicInstant(day: DayKey, hour: number, minute: number): Date {
  const [year, month, dayOfMonth] = day.split('-').map(Number)
  return new Date(
    fromClinicWallClock({
      year,
      month,
      day: dayOfMonth,
      hour,
      minute,
      second: 0,
      millisecond: 0,
    }),
  )
}

/** Status que fazem sentido no passado e no futuro, com peso pela repetição. */
const PAST_STATUSES: readonly Status[] = [
  'completed',
  'completed',
  'completed',
  'no_show',
  'cancelled',
  'confirmed',
  'awaiting_confirmation',
]
const FUTURE_STATUSES: readonly Status[] = [
  'awaiting_confirmation',
  'awaiting_confirmation',
  'confirmed',
  'confirmed',
  'cancelled',
]

/** Pelo menos uma consulta de cada um destes status, para a tela ter todos os casos. */
const REQUIRED_PAST: readonly Status[] = [
  'awaiting_confirmation',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
]
const REQUIRED_FUTURE: readonly Status[] = [
  'awaiting_confirmation',
  'confirmed',
  'cancelled',
]

interface Slot {
  readonly start: Date
  readonly durationMinutes: number
  readonly professionalId: string
  readonly patientIndex: number
}

export function generateSeed(referenceDate: Date): Seed {
  const random = createRandom(SEED)

  // Semana anterior, atual e seguinte à data de referência, em São Paulo.
  const currentWeek = startOfWeek(toDayKey(referenceDate))
  const weeks = [-1, 0, 1].map((offset) => addWeeks(currentWeek, offset))

  // weekDays vai de segunda (índice 0) a domingo (índice 6).
  const days = weeks.flatMap((weekStart) =>
    weekDays(weekStart).map((day, index) => ({
      day,
      isSaturday: index === SATURDAY_INDEX,
    })),
  )

  const slots: Slot[] = []
  for (const { day, isSaturday } of days) {
    // Domingo e feriado: a clínica não atende (D-12), então nada é sorteado.
    if (isClinicClosed(day)) continue

    // Dias úteis abertos têm de 3 a 4 consultas e sábado, de 0 a 2 (D-59). Três
    // semanas têm 15 dias úteis, e no pior caso 3 deles são feriado (Sexta-feira
    // Santa, Tiradentes e Dia do Trabalho, quando a Páscoa cai em meados de
    // abril): com 3 consultas por dia útil, ficam pelo menos 36 (12 × 3).
    const count = isSaturday ? random.int(0, 2) : random.int(3, 4)

    // Cada consulta ocupa uma hora cheia diferente (8h a 17h) e dura no máximo
    // 60 minutos, então nunca há sobreposição e ninguém passa das 18h.
    const hours: number[] = []
    while (hours.length < count) {
      const hour = random.int(CLINIC_OPEN_HOUR, CLINIC_CLOSE_HOUR - 1)
      if (!hours.includes(hour)) hours.push(hour)
    }

    for (const hour of hours) {
      const durationMinutes = random.pick([30, 45, 60])
      const minute = durationMinutes === 30 ? random.pick([0, 30]) : 0
      slots.push({
        start: clinicInstant(day, hour, minute),
        durationMinutes,
        professionalId: random.pick(PROFESSIONALS).id,
        patientIndex: random.int(0, PATIENT_NAMES.length - 1),
      })
    }
  }

  slots.sort((a, b) => a.start.getTime() - b.start.getTime())

  // Mesma regra de "já passou" da D-04: início menor ou igual à referência.
  const now = referenceDate.getTime()
  const past = slots.filter((slot) => slot.start.getTime() <= now)
  const future = slots.filter((slot) => slot.start.getTime() > now)

  const statusOf = new Map<Slot, Status>()
  assignStatuses(past, PAST_STATUSES, REQUIRED_PAST, statusOf, random.pick)
  assignStatuses(
    future,
    FUTURE_STATUSES,
    REQUIRED_FUTURE,
    statusOf,
    random.pick,
  )

  const appointments: Appointment[] = slots.map((slot, index) => ({
    id: `apt-${String(index + 1).padStart(3, '0')}`,
    patientName: PATIENT_NAMES[slot.patientIndex],
    patientPhone: fakePhone(slot.patientIndex),
    professionalId: slot.professionalId,
    start: slot.start.toISOString(),
    durationMinutes: slot.durationMinutes,
    status: statusOf.get(slot) ?? 'awaiting_confirmation',
  }))

  return { professionals: PROFESSIONALS, appointments }
}

/**
 * Sorteia o status de cada consulta e depois garante os obrigatórios, colocando-os
 * em posições espalhadas da lista (e não todos no começo da semana anterior).
 */
function assignStatuses(
  slots: readonly Slot[],
  weighted: readonly Status[],
  required: readonly Status[],
  statusOf: Map<Slot, Status>,
  pick: <T>(items: readonly T[]) => T,
) {
  for (const slot of slots) statusOf.set(slot, pick(weighted))
  if (slots.length < required.length) return
  required.forEach((status, i) => {
    const position = Math.floor((i * slots.length) / required.length)
    statusOf.set(slots[position], status)
  })
}
