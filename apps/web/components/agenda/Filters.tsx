'use client'

import { useState, type Ref } from 'react'
import { STATUS_FILTER_LABEL } from '@/lib/agenda-view'
import { STATUSES, type Professional, type Status } from '@/lib/types'
import type { AgendaParams } from '@/lib/url-state'
import { eyebrowClass, fieldClass } from './styles'

interface FiltersProps {
  readonly professionals: readonly Professional[]
  readonly professionalId: AgendaParams['professionalId']
  readonly status: AgendaParams['status']
  readonly query: string
  readonly onProfessionalChange: (id: AgendaParams['professionalId']) => void
  readonly onStatusChange: (status: AgendaParams['status']) => void
  readonly onQueryChange: (query: string) => void
  /** Campo "Buscar paciente", para o atalho / levar o foco a ele (D-37). */
  readonly searchInputRef?: Ref<HTMLInputElement>
  /**
   * Na visão do mês só o profissional muda a contagem (D-13): status e busca
   * não aparecem, e os valores ficam guardados na URL (D-51, item 3).
   */
  readonly onlyProfessional?: boolean
  /** Classes a mais na caixa dos filtros (margem). */
  readonly className?: string
}

function isStatusFilter(value: string): value is AgendaParams['status'] {
  return value === 'all' || (STATUSES as readonly string[]).includes(value)
}

/**
 * Profissional, status e busca por paciente (spec, seção 4). Só `<select>`
 * nativo. Na visão do mês, só o profissional.
 */
export function Filters({
  professionals,
  professionalId,
  status,
  query,
  onProfessionalChange,
  onStatusChange,
  onQueryChange,
  searchInputRef,
  onlyProfessional = false,
  className = '',
}: FiltersProps) {
  return (
    <div
      className={`mb-4 grid grid-cols-2 gap-2.5 desktop:flex desktop:flex-wrap desktop:items-end ${className}`}
    >
      {/* Sozinho (visão do mês), ocupa a largura toda no celular. */}
      <label
        className={`flex min-w-0 flex-col gap-1 desktop:min-w-45 ${onlyProfessional ? 'col-span-2' : ''}`}
      >
        <span className={eyebrowClass}>Profissional</span>
        <select
          className={fieldClass}
          value={professionalId}
          onChange={(event) => onProfessionalChange(event.target.value)}
        >
          <option value="all">Todos</option>
          {professionals.map((professional) => (
            <option key={professional.id} value={professional.id}>
              {professional.name}
            </option>
          ))}
        </select>
      </label>

      {!onlyProfessional && (
        <StatusAndSearch
          status={status}
          query={query}
          onStatusChange={onStatusChange}
          onQueryChange={onQueryChange}
          searchInputRef={searchInputRef}
        />
      )}
    </div>
  )
}

function StatusAndSearch({
  status,
  query,
  onStatusChange,
  onQueryChange,
  searchInputRef,
}: Pick<
  FiltersProps,
  'status' | 'query' | 'onStatusChange' | 'onQueryChange' | 'searchInputRef'
>) {
  return (
    <>
      <label className="flex min-w-0 flex-col gap-1 desktop:min-w-45">
        <span className={eyebrowClass}>Status</span>
        <select
          className={fieldClass}
          value={status}
          onChange={(event) => {
            if (isStatusFilter(event.target.value)) {
              onStatusChange(event.target.value)
            }
          }}
        >
          <option value="all">Todos</option>
          {STATUSES.map((value: Status) => (
            <option key={value} value={value}>
              {STATUS_FILTER_LABEL[value]}
            </option>
          ))}
        </select>
      </label>

      <SearchField
        query={query}
        onQueryChange={onQueryChange}
        inputRef={searchInputRef}
      />
    </>
  )
}

/**
 * Campo de busca com texto local. A URL (fonte da verdade) é atualizada a cada
 * tecla, mas o router do Next aplica a mudança numa transição: se o campo lesse
 * só a URL, letras digitadas rápido poderiam sumir. Então o campo guarda o que
 * foi digitado e só aceita o valor de fora quando ele não é um eco do que o
 * próprio campo mandou (por exemplo, "Limpar filtros" ou o Voltar do navegador).
 */
function SearchField({
  query,
  onQueryChange,
  inputRef,
}: {
  query: string
  onQueryChange: (query: string) => void
  inputRef?: Ref<HTMLInputElement>
}) {
  const [draft, setDraft] = useState(query)
  // Valores enviados que a URL ainda não devolveu, do mais antigo ao mais novo.
  const [pending, setPending] = useState<readonly string[]>([])
  const [lastQuery, setLastQuery] = useState(query)

  // Ajuste de estado durante a renderização quando a prop muda (padrão do React
  // para "derivar estado de props", sem efeito).
  if (query !== lastQuery) {
    setLastQuery(query)
    const echoIndex = pending.indexOf(query)
    if (echoIndex === -1) {
      setDraft(query)
      setPending([])
    } else {
      setPending(pending.slice(echoIndex + 1))
    }
  }

  return (
    <label className="col-span-2 flex min-w-0 flex-col gap-1 desktop:flex-1">
      <span className={eyebrowClass}>Buscar paciente</span>
      <input
        ref={inputRef}
        type="search"
        className={fieldClass}
        placeholder="Nome do paciente"
        value={draft}
        onChange={(event) => {
          const text = event.target.value
          setDraft(text)
          if (text !== query) setPending((current) => [...current, text])
          onQueryChange(text)
        }}
      />
    </label>
  )
}
