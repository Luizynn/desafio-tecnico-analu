import type { AgendaView } from '@/lib/url-state'

interface ViewSwitchProps {
  readonly view: AgendaView
  /** Só é chamado para a visão que não está na tela. */
  readonly onChange: (view: AgendaView) => void
}

const OPTIONS: readonly { view: AgendaView; label: string }[] = [
  { view: 'week', label: 'Semana' },
  { view: 'schedule', label: 'Horários' },
  { view: 'month', label: 'Mês' },
]

const BASE =
  'relative inline-flex h-touch flex-1 items-center justify-center border px-3.5 font-medium focus-visible:z-10 desktop:h-button desktop:flex-none'

/**
 * Cantos do segmentado: arredondados só nas pontas, e a borda entre dois
 * botões é compartilhada (`-ml-px`).
 */
function cornerClass(index: number): string {
  if (index === 0) return 'rounded-l-control'
  return index === OPTIONS.length - 1 ? '-ml-px rounded-r-control' : '-ml-px'
}

/**
 * Controle "Semana | Horários | Mês" (D-53, D-68; docs/design/visao-do-mes.md
 * e grade-de-horarios.md). Três botões com `aria-pressed`, e não rádios nem
 * abas: com o foco nele, as setas continuam sendo atalhos e nenhuma tecla
 * troca de visão sozinha (D-53, item 2). O botão já pressionado não faz
 * nada, mas continua um botão normal.
 */
export function ViewSwitch({ view, onChange }: ViewSwitchProps) {
  return (
    <div
      role="group"
      aria-label="Visão da agenda"
      className="flex basis-full desktop:basis-auto"
    >
      {OPTIONS.map((option, index) => {
        const pressed = option.view === view
        return (
          <button
            key={option.view}
            type="button"
            aria-pressed={pressed}
            onClick={() => {
              if (!pressed) onChange(option.view)
            }}
            className={[
              BASE,
              cornerClass(index),
              pressed
                ? 'border-ink bg-ink text-white'
                : 'border-line bg-card text-ink hover:bg-line-2',
            ].join(' ')}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
