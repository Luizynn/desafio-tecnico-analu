'use client'

/**
 * Modal de remarcar com nova data e horário (issue #23; D-23 a D-26;
 * docs/design/dialogos.md).
 *
 * Abrir = montar: os campos começam na sugestão (D-09) e fechar desmonta, então
 * a próxima abertura recomeça da sugestão. A validação dos campos vem de
 * `validateReschedule` (lib/reschedule). O conflito com o mesmo profissional
 * (D-26) é conferido aqui com a semana de destino, se ela estiver no cache, e
 * sempre pela API (D-60, item 1).
 *
 * Remarcar é otimista (D-60): passou na validação, o modal entrega a nova
 * data e fecha. Falha e recusa aparecem na agenda, com o "Revisar", que
 * reabre o modal com a data escolhida e o erro da API (item 6).
 */
import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { rescheduleDialogSummary } from '@/lib/action-feedback'
import { availableStartTimes } from '@/lib/clinic-hours'
import {
  initialRescheduleValues,
  rescheduleStart,
  validateReschedule,
  type RescheduleError,
  type RescheduleField,
} from '@/lib/reschedule'
import type { Appointment } from '@/lib/types'
import { todayKey } from '@/lib/week'
import { FieldError } from './FieldError'
import { ModalDialog } from './ModalDialog'
import {
  eyebrowClass,
  fieldClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './styles'

interface RescheduleDialogProps {
  readonly appointment: Appointment
  readonly professionalName: string
  /** Relógio de quando o modal abriu: sugestão, mínimo da data e validação. */
  readonly now: Date
  /**
   * Data e horário enviados, quando reabre pelo "Revisar" (D-60, item 6).
   * Sem eles, os campos começam na sugestão (D-23, item 2).
   */
  readonly initialValues?: { readonly date: string; readonly time: string }
  /** Recusa da API com campo: a mensagem aparece nele, com o foco. */
  readonly initialFieldError?: RescheduleError | null
  /** Consultas da semana da data que a tela já tem (conflito, D-60, item 1). */
  readonly cachedAppointmentsFor?: (date: string) => readonly Appointment[]
  /** Nova data validada: quem montou fecha o modal e salva (D-60, item 2). */
  readonly onSubmit: (
    start: Date,
    values: { date: string; time: string },
  ) => void
  /** Esc, "Voltar" e clique no fundo. */
  readonly onClose: () => void
}

const NO_APPOINTMENTS: readonly Appointment[] = []

export function RescheduleDialog({
  appointment,
  professionalName,
  now,
  initialValues,
  initialFieldError = null,
  cachedAppointmentsFor = () => NO_APPOINTMENTS,
  onSubmit,
  onClose,
}: RescheduleDialogProps) {
  const ids = {
    title: useId(),
    summary: useId(),
    date: useId(),
    dateError: useId(),
    time: useId(),
    timeError: useId(),
  }
  const dateRef = useRef<HTMLInputElement>(null)
  const timeRef = useRef<HTMLSelectElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  const [initial] = useState(
    () => initialValues ?? initialRescheduleValues(appointment, now),
  )
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [fieldError, setFieldError] = useState<RescheduleError | null>(
    initialFieldError,
  )

  // Foco inicial (D-60, item 6): no campo do erro da API; em "Salvar nova
  // data" quando reabre pelo "Revisar" sem erro de campo; em "Nova data" na
  // abertura normal (D-23, item 2).
  const initialFocusRef = initialFieldError
    ? initialFieldError.field === 'date'
      ? dateRef
      : timeRef
    : initialValues
      ? saveRef
      : dateRef

  // A lista não muda com a data escolhida (D-24, item 3).
  const times = useMemo(
    () => availableStartTimes(appointment.durationMinutes),
    [appointment.durationMinutes],
  )

  function focusField(field: RescheduleField) {
    ;(field === 'date' ? dateRef : timeRef).current?.focus()
  }

  function showFieldError(error: RescheduleError) {
    setFieldError(error)
    focusField(error.field)
  }

  /** A mensagem some quando o campo com erro muda (D-23, item 4). */
  function changeField(field: RescheduleField, value: string) {
    if (field === 'date') setDate(value)
    else setTime(value)
    if (fieldError?.field === field) setFieldError(null)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const error = validateReschedule({
      appointment,
      professionalName,
      date,
      time,
      now,
      others: cachedAppointmentsFor(date),
    })
    if (error) {
      showFieldError(error)
      return
    }
    onSubmit(rescheduleStart(date, time), { date, time })
  }

  const dateInvalid = fieldError?.field === 'date'
  const timeInvalid = fieldError?.field === 'time'

  return (
    <ModalDialog
      labelledBy={ids.title}
      describedBy={ids.summary}
      initialFocusRef={initialFocusRef}
      onDismiss={onClose}
    >
      <h2 id={ids.title} className="text-title-sm font-semibold">
        Remarcar consulta
      </h2>
      <p id={ids.summary} className="text-body text-ink-2">
        {rescheduleDialogSummary(appointment, professionalName)}
      </p>

      <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.date} className={eyebrowClass}>
            Nova data
          </label>
          <input
            ref={dateRef}
            id={ids.date}
            type="date"
            className={fieldClass}
            min={todayKey(now)}
            value={date}
            aria-invalid={dateInvalid || undefined}
            aria-describedby={dateInvalid ? ids.dateError : undefined}
            onChange={(event) => changeField('date', event.target.value)}
          />
          <FieldError
            id={ids.dateError}
            message={dateInvalid ? fieldError.message : null}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.time} className={eyebrowClass}>
            Horário
          </label>
          <select
            ref={timeRef}
            id={ids.time}
            className={fieldClass}
            value={time}
            aria-invalid={timeInvalid || undefined}
            aria-describedby={timeInvalid ? ids.timeError : undefined}
            onChange={(event) => changeField('time', event.target.value)}
          >
            <option value="">Escolha o horário</option>
            {times.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <FieldError
            id={ids.timeError}
            message={timeInvalid ? fieldError.message : null}
          />
        </div>

        <p className="text-caption text-muted">
          Depois de salvar, a consulta volta para Aguardando confirmação.
        </p>

        <div className="flex flex-col-reverse gap-2 desktop:flex-row desktop:justify-end">
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={onClose}
          >
            Voltar
          </button>
          <button ref={saveRef} type="submit" className={primaryButtonClass}>
            Salvar nova data
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
