'use client'

/**
 * Liga a tela da agenda à URL (D-14). A URL é a fonte da verdade: os params
 * saem de `parseAgendaParams` e cada mudança volta para a URL com
 * `toAgendaSearch`, por `router.push` (cria entrada no histórico) ou
 * `router.replace` (busca e correção de valor inválido).
 *
 * Renderiza só no navegador (`use(browser())`): o "agora" e a semana padrão
 * dependem do relógio de quem abre a página, então o servidor mostra o
 * fallback do Suspense e o cliente desenha a agenda, sem divergência de hidratação.
 */
import { use, useEffect, useState } from 'react'
import { browser } from 'react-dom'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AgendaScreen } from '@/components/agenda/AgendaScreen'
import { useProfessionals } from '@/hooks/useAppointments'
import { createDefaultApi, SIMULATED_FAILURE_RATE } from '@/lib/api'
import { systemClock } from '@/lib/clock'
import {
  isFailureSimulationOn,
  parseAgendaParams,
  readFailuresParam,
  toAgendaSearch,
  type AgendaParams,
} from '@/lib/url-state'

export function AgendaRoute() {
  use(browser('A agenda depende do relógio e da URL do navegador.'))

  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  // O "agora" é lido uma vez ao abrir a tela, do relógio injetável de lib/clock.
  const [now] = useState(() => systemClock())
  // `falhas` é mantido como veio em toda escrita da URL (D-29, item 4).
  const failures = readFailuresParam(searchParams)
  // A simulação de falha é lida quando a página carrega (D-29): a API da
  // página nasce com ela ligada ou desligada. "Desligar simulação" recarrega.
  const [simulatingFailures] = useState(() => isFailureSimulationOn(failures))
  const [api] = useState(() =>
    createDefaultApi(simulatingFailures ? SIMULATED_FAILURE_RATE : 0),
  )

  const professionalsQuery = useProfessionals(api)
  const rawProfessional = searchParams.get('prof')
  // Enquanto os profissionais não chegam, o `prof` da URL vale como está, para
  // não ser descartado nem apagado da URL antes de dar para conferir.
  const professionalIds =
    professionalsQuery.data?.map((professional) => professional.id) ??
    (rawProfessional ? [rawProfessional] : [])

  const params = parseAgendaParams(searchParams, now, professionalIds)
  const canonicalSearch = toAgendaSearch(params, now, { failures })
  const currentSearch = searchParams.toString()

  // Corrige na URL o que veio inválido ou fora do padrão (CA-78 a CA-82), sem
  // criar entrada no histórico. Abrir sem parâmetros não reescreve a URL.
  const canValidateProfessional = professionalsQuery.isSuccess
  useEffect(() => {
    if (currentSearch === '' || currentSearch === canonicalSearch) return
    if (!canValidateProfessional && rawProfessional) return
    router.replace(`${pathname}?${canonicalSearch}`, { scroll: false })
  }, [
    currentSearch,
    canonicalSearch,
    canValidateProfessional,
    rawProfessional,
    pathname,
    router,
  ])

  function handleParamsChange(
    next: AgendaParams,
    { replace }: { replace: boolean },
  ) {
    const url = `${pathname}?${toAgendaSearch(next, now, { failures })}`
    if (replace) {
      router.replace(url, { scroll: false })
    } else {
      router.push(url, { scroll: false })
    }
  }

  return (
    <AgendaScreen
      api={api}
      now={now}
      clock={systemClock}
      simulatingFailures={simulatingFailures}
      params={params}
      onParamsChange={handleParamsChange}
    />
  )
}
