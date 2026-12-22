'use client'

/**
 * Modal "Nova consulta" (issue #34; D-42 a D-46; docs/design/dialogos.md, que
 * ele segue como o modal de remarcar).
 *
 * Abrir = montar: os campos começam nos valores recebidos e fechar desmonta,
 * então a próxima abertura recomeça deles. A validação vem de
 * `validateNewAppointment` (lib/new-appointment), com o `now` do clique e as
 * consultas da semana que a tela tem em cache, para pegar o conflito antes de
 * fechar (D-45, item 4).
 *
 * A criação é otimista (D-46): passou na validação, o modal entrega os dados a
 * quem o abriu e é fechado na hora. Não há "Salvando…" aqui.
 */
import { useId, useRef, useState, type FormEvent } from 'react'
import { NEW_APPOINTMENT_DIALOG_DESCRIPTION } from '@/lib/action-feedback'
import {
  availableStartTimes,
  DEFAULT_APPOINTMENT_MINUTES,
} from '@/lib/clinic-hours'
import type { Clock } from '@/lib/clock'
import {
  validateNewAppointment,
  type NewAppointmentField,
  type NewAppointmentInput,
} from '@/lib/new-appointment'
import type { Appointment, Professional } from '@/lib/types'
import { todayKey } from '@/lib/week'
import { FieldError } from './FieldError'
import { ModalDialog } from './ModalDialog'
import {
  eyebrowClass,
  fieldClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './styles'

/** A lista não muda com a data escolhida (D-24, item 3). */
const START_TIMES = availableStartTimes(DEFAULT_APPOINTMENT_MINUTES)

export interface NewAppointmentFieldError {
  readonly field: NewAppointmentField
  readonly message: string
}

interface NewAppointmentDialogProps {
  readonly professionals: readonly Professional[]
  /** Relógio de quando o modal abriu: mínimo do campo Data (D-44, item 4). */
  readonly openedAt: Date
  /** Lido no clique em "Criar consulta": a validação usa esse `now` (D-44, item 5). */
  readonly getNow: Clock
  readonly initialValues: NewAppointmentInput
  /** Reaberto pelo "Revisar" (D-46, item 5): sem erro de campo, o foco vai para "Criar consulta". */
  readonly reviewing?: boolean
  /** Erro da API num campo, ao reabrir pelo "Revisar" (D-46, item 5). */
  readonly initialFieldError?: NewAppointmentFieldError | null
  /** Recusa da API sem campo: texto no topo, com `role="alert"` (D-46, item 5). */
  readonly initialTopError?: string | null
  /**
   * Consultas que a tela já tem da semana da data, para o conflito (D-45,
   * item 4). Semana fora do cache: lista vazia, e só a API confere.
   */
  readonly cachedAppointmentsFor: (date: string) => readonly Appointment[]
  /** Passou na validação: os campos (nome normalizado) e o início. */
  readonly onCreate: (input: NewAppointmentInput, start: Date) => void
  /** Esc, "Voltar" e clique no fundo. */
  readonly onClose: () => void
}

export function NewAppointmentDialog({
  professionals,
  openedAt,
  getNow,
  initialValues,
  reviewing = false,
  initialFieldError = null,
  initialTopError = null,
  cachedAppointmentsFor,
  onCreate,
  onClose,
}: NewAppointmentDialogProps) {
  const ids = {
    title: useId(),
    description: useId(),
    patient: useId(),
    professional: useId(),
    date: useId(),
    time: useId(),
    error: useId(),
  }
  const patientRef = useRef<HTMLInputElement>(null)
  const professionalRef = useRef<HTMLSelectElement>(null)
  const dateRef = useRef<HTMLInputElement>(null)
  const timeRef = useRef<HTMLSelectElement>(null)
  const refs = {
    patient: patientRef,
    professional: professionalRef,
    date: dateRef,
    time: timeRef,
  } as const
  const submitRef = useRef<HTMLButtonElement>(null)

  const [values, setValues] = useState(initialValues)
  const [fieldError, setFieldError] = useState(initialFieldError)

  // Foco inicial (D-46, item 5): no campo do erro da API; em "Criar
  // consulta" quando reabre pelo "Revisar" sem erro de campo; em "Paciente"
  // na abertura normal (CA-200).
  const initialFocusRef = initialFieldError
    ? refs[initialFieldError.field]
    : reviewing
      ? submitRef
      : patientRef

  /** A mensagem some quando o campo com erro muda (D-45, item 2). */
  function changeField(field: keyof NewAppointmentInput, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    const errorField: NewAppointmentField =
      field === 'patientName'
        ? 'patient'
        : field === 'professionalId'
          ? 'professional'
          : field
    if (fieldError?.field === errorField) setFieldError(null)
  }

  // Enter num campo também chega aqui (submit do formulário).
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = validateNewAppointment(values, {
      now: getNow(),
      professionals,
      others: cachedAppointmentsFor(values.date),
    })
    if (!result.ok) {
      // Só o primeiro erro, e o foco vai para o campo dele.
      setFieldError({ field: result.field, message: result.message })
      refs[result.field].current?.focus()
      return
    }
    onCreate({ ...values, patientName: result.patientName }, result.start)
  }

  /** Atributos de erro de um campo (D-45, item 2). */
  function invalidProps(field: NewAppointmentField) {
    const invalid = fieldError?.field === field
    return {
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? ids.error : undefined,
    }
  }

  function errorBelow(field: NewAppointmentField) {
    return (
      <FieldError
        id={ids.error}
        message={fieldError?.field === field ? fieldError.message : null}
      />
    )
  }

  return (
    <ModalDialog
      labelledBy={ids.title}
      describedBy={ids.description}
      initialFocusRef={initialFocusRef}
      onDismiss={onClose}
    >
      <h2 id={ids.title} className="text-title-sm font-semibold">
        Nova consulta
      </h2>
      {initialTopError && (
        <p
          role="alert"
          className="rounded-control border border-red/30 bg-red-soft px-3.5 py-2.5 text-red"
        >
          {initialTopError}
        </p>
      )}
      <p id={ids.description} className="text-body text-ink-2">
        {NEW_APPOINTMENT_DIALOG_DESCRIPTION}
      </p>

      <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.patient} className={eyebrowClass}>
            Paciente
          </label>
          {/* Sem maxlength (D-43, item 4): colar um nome longo não corta em
              silêncio; a mensagem diz o limite. */}
          <input
            ref={patientRef}
            id={ids.patient}
            type="text"
            autoComplete="off"
            className={fieldClass}
            value={values.patientName}
            {...invalidProps('patient')}
            onChange={(event) => changeField('patientName', event.target.value)}
          />
          {errorBelow('patient')}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.professional} className={eyebrowClass}>
            Profissional
          </label>
          <select
            ref={professionalRef}
            id={ids.professional}
            className={fieldClass}
            value={values.professionalId}
            {...invalidProps('professional')}
            onChange={(event) =>
              changeField('professionalId', event.target.value)
            }
          >
            <option value="">Escolha o profissional</option>
            {professionals.map((professional) => (
              <option key={professional.id} value={professional.id}>
                {professional.name}
              </option>
            ))}
          </select>
          {errorBelow('professional')}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.date} className={eyebrowClass}>
            Data
          </label>
          <input
            ref={dateRef}
            id={ids.date}
            type="date"
            className={fieldClass}
            min={todayKey(openedAt)}
            value={values.date}
            {...invalidProps('date')}
            onChange={(event) => changeField('date', event.target.value)}
          />
          {errorBelow('date')}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.time} className={eyebrowClass}>
            Horário
          </label>
          <select
            ref={timeRef}
            id={ids.time}
            className={fieldClass}
            value={values.time}
            {...invalidProps('time')}
            onChange={(event) => changeField('time', event.target.value)}
          >
            <option value="">Escolha o horário</option>
            {START_TIMES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          {errorBelow('time')}
        </div>

        <div className="flex flex-col-reverse gap-2 desktop:flex-row desktop:justify-end">
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={onClose}
          >
            Voltar
          </button>
          <button ref={submitRef} type="submit" className={primaryButtonClass}>
            Criar consulta
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
