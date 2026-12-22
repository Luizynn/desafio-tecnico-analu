import type { Ref } from 'react'
import type { Appointment } from '@/lib/types'
import { formatClinicTime } from '@/lib/week'

interface DragGhostProps {
  readonly appointment: Appointment
  /** Quem posiciona é `useAppointmentDrag` (`left` e `top` no `style`). */
  readonly ref: Ref<HTMLDivElement>
}

/**
 * Cartão "{hora} · {paciente}" que segue o ponteiro durante o arraste (D-65,
 * item 1; `docs/design/arrastar.md`). Fora da leitura: o resultado do
 * arraste é anunciado pelos avisos de sempre (D-66, item 3).
 */
export function DragGhost({ appointment, ref }: DragGhostProps) {
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed z-50 max-w-[min(240px,calc(100vw-16px))] truncate rounded-control border border-line-strong bg-card px-3 py-2 text-body font-medium text-ink shadow-menu"
    >
      <span className="font-mono text-body-sm">
        {formatClinicTime(Date.parse(appointment.start))}
      </span>{' '}
      · {appointment.patientName}
    </div>
  )
}
