/**
 * Horário de atendimento da clínica (D-24): fonte única usada pelo seed, pela
 * validação da remarcação e da nova consulta e pelos modais.
 *
 * As horas são de parede em São Paulo. A clínica atende de segunda a sábado na
 * mesma faixa; domingos e feriados ficam em `lib/holidays.ts` (D-12).
 */

/** Abertura, em hora cheia. */
export const CLINIC_OPEN_HOUR = 8
/** Fechamento, em hora cheia: nenhuma consulta pode passar deste horário. */
export const CLINIC_CLOSE_HOUR = 18
/** Passo entre os horários de início oferecidos. */
export const SLOT_MINUTES = 30
/**
 * Duração de toda consulta criada pela "Nova consulta" (D-42, item 2): o passo
 * da lista e a menor duração do seed. A tela não oferece outra.
 */
export const DEFAULT_APPOINTMENT_MINUTES = 30

const MINUTES_PER_HOUR = 60

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Horários de início ("HH:mm") para uma consulta com a duração dada: da
 * abertura até o último início em que ela ainda termina até o fechamento, de
 * `SLOT_MINUTES` em `SLOT_MINUTES`. Duração que não cabe no dia devolve `[]`.
 *
 * Exemplos: 30 min vai de 08:00 a 17:30; 45 e 60 min, de 08:00 a 17:00.
 */
export function availableStartTimes(durationMinutes: number): string[] {
  const open = CLINIC_OPEN_HOUR * MINUTES_PER_HOUR
  const close = CLINIC_CLOSE_HOUR * MINUTES_PER_HOUR
  // `!(x > 0)` também recusa NaN.
  if (!(durationMinutes > 0) || durationMinutes > close - open) return []

  const times: string[] = []
  for (
    let start = open;
    start + durationMinutes <= close;
    start += SLOT_MINUTES
  ) {
    times.push(
      `${pad(Math.floor(start / MINUTES_PER_HOUR))}:${pad(start % MINUTES_PER_HOUR)}`,
    )
  }
  return times
}
