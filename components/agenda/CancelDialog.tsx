'use client'

/**
 * Confirmação antes de cancelar (issue #22; D-22; docs/design/dialogos.md).
 *
 * Diálogo de alerta: o foco começa no botão que não destrói ("Manter
 * consulta"), para um Enter por reflexo não cancelar. Nenhum botão se chama
 * só "Cancelar", para não confundir com a ação.
 */
import { useId, useRef } from 'react'
import {
  CANCEL_DIALOG_WARNING,
  cancelDialogSummary,
} from '@/lib/action-feedback'
import type { Appointment } from '@/lib/types'
import { ModalDialog } from './ModalDialog'
import { destructiveButtonClass, secondaryButtonClass } from './styles'

interface CancelDialogProps {
  readonly appointment: Appointment
  readonly professionalName: string
  /** Esc, "Manter consulta" e clique no fundo: nada muda. */
  readonly onKeep: () => void
  /** "Cancelar consulta". */
  readonly onConfirm: () => void
}

export function CancelDialog({
  appointment,
  professionalName,
  onKeep,
  onConfirm,
}: CancelDialogProps) {
  const titleId = useId()
  const summaryId = useId()
  const warningId = useId()
  const keepRef = useRef<HTMLButtonElement>(null)

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={`${summaryId} ${warningId}`}
      initialFocusRef={keepRef}
      onDismiss={onKeep}
    >
      <h2 id={titleId} className="text-title-sm font-semibold">
        Cancelar a consulta?
      </h2>
      <div className="flex flex-col gap-1 text-body text-ink-2">
        <p id={summaryId}>
          {cancelDialogSummary(appointment, professionalName)}
        </p>
        <p id={warningId}>{CANCEL_DIALOG_WARNING}</p>
      </div>
      {/* Ordem do DOM e do Tab: o seguro primeiro. No celular os botões
          empilham em largura total e `flex-col-reverse` deixa o seguro
          embaixo, perto do polegar. */}
      <div className="flex flex-col-reverse gap-2 desktop:flex-row desktop:justify-end">
        <button
          ref={keepRef}
          type="button"
          className={secondaryButtonClass}
          onClick={onKeep}
        >
          Manter consulta
        </button>
        <button
          type="button"
          className={destructiveButtonClass}
          onClick={onConfirm}
        >
          <span aria-hidden="true">×</span>
          Cancelar consulta
        </button>
      </div>
    </ModalDialog>
  )
}
