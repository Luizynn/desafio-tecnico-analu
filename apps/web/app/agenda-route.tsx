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
 *
 * A API da página é a fake ou a real, conforme `NEXT_PUBLIC_API_URL` (D-80).
 * A tela não sabe qual está usando; só o aviso de modo, desenhado aqui antes
 * do título, diz isso (D-81).
 */
import { use, useEffect, useState } from 'react'
import { browser } from 'react-dom'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { AgendaScreen } from '@/components/agenda/AgendaScreen'
import { ApiModeNotice } from '@/components/agenda/ApiModeNotice'
import { useProfessionals } from '@/hooks/useAppointments'
import {
  createDefaultApi,
  SIMULATED_FAILURE_RATE,
  type AgendaApi,
} from '@/lib/api'
import { readApiConfig } from '@/lib/api-config'
import { systemClock } from '@/lib/clock'
import { withSimulatedFailures } from '@/lib/failure-simulation'
import { createHttpApi, type HttpAgendaApi } from '@/lib/http-api'
import {
  isFailureSimulationOn,
  parseAgendaParams,
  readFailuresParam,
  toAgendaSearch,
  type AgendaParams,
} from '@/lib/url-state'

/** Fora de `agendaQueryKeys`: a clínica não é dado da agenda que a tela invalida. */
const CLINIC_QUERY_KEY = ['api', 'clinic'] as const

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
  // Fake ou API real, pelas variáveis lidas ao carregar (D-80).
  const [apiConfig] = useState(readApiConfig)
  const [httpApi] = useState<HttpAgendaApi | null>(() =>
    apiConfig.mode === 'http'
      ? createHttpApi({
          baseUrl: apiConfig.baseUrl,
          clinicId: apiConfig.clinicId,
          // Embrulhado: o `fetch` do navegador chamado solto, fora de
          // `window`, dá "Illegal invocation".
          fetch: (url, init) => fetch(url, init),
        })
      : null,
  )
  const [api] = useState<AgendaApi>(() => {
    if (!httpApi) {
      return createDefaultApi(simulatingFailures ? SIMULATED_FAILURE_RATE : 0)
    }
    // No modo API, a simulação fica por fora do adaptador e falha antes de
    // enviar o pedido: nada chega ao banco (D-88).
    return simulatingFailures
      ? withSimulatedFailures(httpApi, { failureRate: SIMULATED_FAILURE_RATE })
      : httpApi
  })
  // O fuso e o relógio da clínica, para o aviso de modo (D-81, itens 3 e 4).
  // O adaptador guarda a leitura da clínica, então isto não faz pedido a mais.
  // Lida direto do adaptador: o invólucro de `?falhas=1` só mexe nas alterações.
  // Junto vai o relógio da tela na hora em que a clínica chegou: o aviso de
  // relógio compara os dois nesse instante, e não no da abertura (D-83, item 4),
  // que fica para trás quando a clínica só chega depois de "Tentar de novo".
  const clinicQuery = useQuery({
    queryKey: CLINIC_QUERY_KEY,
    queryFn: httpApi
      ? async () => ({
          clinic: await httpApi.getClinic(),
          receivedAt: systemClock(),
        })
      : skipToken,
    staleTime: Infinity,
  })
  // "Tentar de novo" relê a clínica se ela falhou: sem isso, o aviso de modo
  // nunca ganharia as frases de fuso e de relógio (D-81, itens 3 e 4). O
  // estado vem do cache, e não de `clinicQuery.isError`: a rota só desenha de
  // novo quando `data` muda, e o `isError` lido no clique estaria velho.
  const queryClient = useQueryClient()
  function retryClinic() {
    if (queryClient.getQueryState(CLINIC_QUERY_KEY)?.status === 'error') {
      void clinicQuery.refetch()
    }
  }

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
    <>
      <ApiModeNotice
        config={apiConfig}
        clinic={clinicQuery.data?.clinic ?? null}
        browserNow={clinicQuery.data?.receivedAt ?? now}
      />
      <AgendaScreen
        api={api}
        now={now}
        clock={systemClock}
        simulatingFailures={simulatingFailures}
        // No modo API, a resposta de uma alteração pode se perder depois de o
        // banco gravar: a tela relê as semanas envolvidas (D-84, complemento).
        failureMayHaveSaved={httpApi !== null}
        onRetryLoad={retryClinic}
        params={params}
        onParamsChange={handleParamsChange}
      />
    </>
  )
}
