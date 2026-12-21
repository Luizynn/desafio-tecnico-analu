import { secondaryButtonClass } from './styles'

const iconButtonClass =
  'inline-flex size-touch items-center justify-center rounded-control border border-line text-[18px] hover:bg-line-2 desktop:size-button'

interface WeekNavProps {
  /** "14 dez – 20 dez". */
  readonly rangeLabel: string
  readonly onPrevious: () => void
  readonly onToday: () => void
  readonly onNext: () => void
}

/**
 * Botões ‹ Hoje › e o intervalo da semana. Fica dentro do `<header>` da
 * agenda; no celular o intervalo desce para uma linha própria.
 */
export function WeekNav({
  rangeLabel,
  onPrevious,
  onToday,
  onNext,
}: WeekNavProps) {
  return (
    <>
      <div
        role="group"
        aria-label="Navegar entre semanas"
        className="ml-auto flex items-center gap-1.5"
      >
        <button
          type="button"
          aria-label="Semana anterior"
          className={iconButtonClass}
          onClick={onPrevious}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={onToday}
        >
          Hoje
        </button>
        <button
          type="button"
          aria-label="Próxima semana"
          className={iconButtonClass}
          onClick={onNext}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
      {/* No celular o intervalo vai para a última linha, depois do botão
          "Atalhos" que vem a seguir no cabeçalho (só a ordem visual muda; o
          intervalo não recebe foco). */}
      <p className="order-last basis-full font-mono text-caption text-ink-2 desktop:order-none desktop:ml-2 desktop:basis-auto desktop:self-center">
        {rangeLabel}
      </p>
    </>
  )
}
