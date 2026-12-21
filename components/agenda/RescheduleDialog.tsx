'use client'

/**
 * Modal de remarcar com nova data e horário (issue #23; D-23 a D-26;
 * docs/design/dialogos.md).
 *
 * Abrir = montar: os campos começam na sugestão (D-09) e fechar desmonta, então
 * a próxima abertura recomeça da sugestão. A validação dos campos vem de
 * `validateReschedule` (lib/reschedule); o conflito com o mesmo profissional
 * (D-26) só a API confere e volta como `ActionRefusedError` com `field`.
 *
 * Remarcar não é otimista (D-23, item 5): enquanto salva, o modal continua
 * aberto, o botão mostra "Salvando…" e os campos ficam travados.
 */
import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  rescheduleFailureMessage,
  rescheduleDialogSummary,
} from '@/lib/action-feedback'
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
   * Salva a nova data. Resolver = salvou (quem montou desmonta o modal).
   * Rejeitar com `field` mostra a mensagem no campo; outro erro mostra a
   * falha no topo.
   */
  readonly onSubmit: (start: Date) => Promise<void>
  /** Esc, "Voltar" e clique no fundo (ignorados enquanto salva). */
  readonly onClose: () => void
}

/** A recusa da API diz em qual campo a mensagem aparece (D-23, D-26). */
function refusedField(error: unknown): RescheduleField | null {
  if (!(error instanceof Error) || error.name !== 'ActionRefusedError') {
    return null
  }
  const field = (error as { field?: unknown }).field
  return field === 'date' || field === 'time' ? field : null
}

export function RescheduleDialog({
  appointment,
  professionalName,
  now,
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

  const [initial] = useState(() => initialRescheduleValues(appointment, now))
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [fieldError, setFieldError] = useState<RescheduleError | null>(null)
  /** Falha ao salvar (não é erro de campo): texto do topo, em role="alert". */
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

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
    if (saving) return
    if (field === 'date') setDate(value)
    else setTime(value)
    if (fieldError?.field === field) setFieldError(null)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const error = validateReschedule({
      appointment,
      professionalName,
      date,
      time,
      now,
    })
    if (error) {
      showFieldError(error)
      return
    }
    setFieldError(null)
    setSubmitError(null)
    setSaving(true)
    onSubmit(rescheduleStart(date, time)).catch((reason: unknown) => {
      setSaving(false)
      const field = refusedField(reason)
      if (field) {
        showFieldError({ field, message: (reason as Error).message })
        return
      }
      // Recusa da regra sem campo (o status mudou, D-08): mostra o motivo.
      const message =
        reason instanceof Error && reason.name === 'ActionRefusedError'
          ? `${reason.message.replace(/\.$/, '')}.`
          : rescheduleFailureMessage(appointment)
      setSubmitError(message)
      saveRef.current?.focus()
    })
  }

  const dateInvalid = fieldError?.field === 'date'
  const timeInvalid = fieldError?.field === 'time'

  return (
    <ModalDialog
      labelledBy={ids.title}
      describedBy={ids.summary}
      initialFocusRef={dateRef}
      onDismiss={onClose}
      canDismiss={!saving}
    >
      <h2 id={ids.title} className="text-title-sm font-semibold">
        Remarcar consulta
      </h2>
      {submitError && (
        <p
          role="alert"
          className="rounded-control border border-red/30 bg-red-soft px-3.5 py-2.5 text-red"
        >
          {submitError}
        </p>
      )}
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
            readOnly={saving}
            aria-invalid={dateInvalid || undefined}
            aria-describedby={dateInvalid ? ids.dateError : undefined}
            onChange={(event) => changeField('date', event.target.value)}
          />
          <FieldError
            id={ids.dateError}
            error={dateInvalid ? fieldError : null}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.time} className={eyebrowClass}>
            Horário
          </label>
          {/* <select> não tem readonly: enquanto salva, a troca é ignorada. */}
          <select
            ref={timeRef}
            id={ids.time}
            className={fieldClass}
            value={time}
            aria-disabled={saving || undefined}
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
            error={timeInvalid ? fieldError : null}
          />
        </div>

        <p className="text-caption text-muted">
          Depois de salvar, a consulta volta para Aguardando confirmação.
        </p>

        <div className="flex flex-col-reverse gap-2 desktop:flex-row desktop:justify-end">
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              if (!saving) onClose()
            }}
          >
            Voltar
          </button>
          <button
            ref={saveRef}
            type="submit"
            className={primaryButtonClass}
            aria-disabled={saving || undefined}
          >
            {saving ? 'Salvando…' : 'Salvar nova data'}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}

/** Mensagem logo abaixo do campo, com "!" além da cor (nada só por cor). */
function FieldError({
  id,
  error,
}: {
  id: string
  error: RescheduleError | null
}) {
  if (!error) return null
  return (
    <p className="flex gap-1 text-caption text-red">
      <span aria-hidden="true" className="font-semibold">
        !
      </span>
      <span id={id}>{error.message}</span>
    </p>
  )
}
