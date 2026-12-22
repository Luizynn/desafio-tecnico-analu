'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

/** Provedores do lado do cliente. Um QueryClient por aba do navegador. */
export function Providers({ children }: { children: ReactNode }) {
  // useState, e não uma constante do módulo: no servidor, cada requisição
  // teria de compartilhar o mesmo cache.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Os dados fictícios não mudam sozinhos; evita refazer a consulta
            // a cada troca de semana já vista ou de foco da janela.
            staleTime: 60_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  )
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}
