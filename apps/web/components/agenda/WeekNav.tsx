import { secondaryButtonClass } from './styles'

export const iconButtonClass =
  'inline-flex size-touch items-center justify-center rounded-control border border-line text-[18px] hover:bg-line-2 desktop:size-button'

interface WeekNavProps {
  /** "14 dez – 20 dez" na semana, "dezembro de 2026" no mês. */
  readonly rangeLabel: string
  /** Na visão do mês, ‹ e › trocam de mês e mudam de nome (D-51, item 2). */
  readonly unit?: 'week' | 'month'
  readonly onPrevious: () => void
  readonly onToday: () => void
  readonly onNext: () => void
}

const LABELS = {
  week: {
    group: 'Navegar entre semanas',
    previous: 'Semana anterior',
    next: 'Próxima semana',
  },
  month: {
    group: 'Navegar entre meses',
    previous: 'Mês anterior',
    next: 'Próximo mês',
  },
} as const

/**
 * Botões ‹ Hoje › e o intervalo da semana (ou do mês). Fica dentro do
 * `<header>` da agenda; no celular o intervalo desce para a linha de baixo,
 * ao lado de "Nova consulta" (D-58, item 3).
 */
export function WeekNav({
  rangeLabel,
  unit = 'week',
  onPrevious,
  onToday,
  onNext,
}: WeekNavProps) {
  return (
    <>
      <div
        role="group"
        aria-label={LABELS[unit].group}
        className="flex items-center gap-1.5 justify-self-start desktop:ml-auto"
      >
        <button
          type="button"
          aria-label={LABELS[unit].previous}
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
          aria-label={LABELS[unit].next}
          className={iconButtonClass}
          onClick={onNext}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
      {/* No celular o intervalo desce para a linha de baixo, depois do botão
          "?" (atalhos) que vem a seguir no cabeçalho, e fica à esquerda de
          "Nova consulta" (D-58, item 3); se não couber, quebra em duas linhas.
          Só a ordem visual muda: o intervalo não recebe foco. No desktop tem a
          altura dos botões e centraliza o texto,
          para ficar na mesma linha que ‹ Hoje ›, "?" e "Nova consulta". A
          largura mínima é a do texto mais longo das duas visões ("fevereiro de
          2027", 17 caracteres na fonte mono), para os botões não pularem ao
          trocar de visão ou de mês (D-53, item 4). */}
      <p className="order-last font-mono text-caption text-ink-2 desktop:order-none desktop:ml-2 desktop:flex desktop:h-button desktop:min-w-[17ch] desktop:items-center">
        {rangeLabel}
      </p>
    </>
  )
}
