import { Suspense } from 'react'
import { Sidebar } from '@/components/agenda/Sidebar'
import { eyebrowClass } from '@/components/agenda/styles'
import { AgendaRoute } from './agenda-route'

/**
 * Página inicial = agenda. A moldura (sidebar e `<main>`) é estática; a agenda
 * lê a URL e o relógio, então fica num Suspense e só é desenhada no navegador.
 */
export default function Home() {
  return (
    <div className="flex flex-1 desktop:grid desktop:grid-cols-[var(--spacing-sidebar)_minmax(0,1fr)]">
      <Sidebar />
      <main className="w-full max-w-main min-w-0 px-3.5 pt-4 pb-20 desktop:px-8 desktop:pt-6 desktop:pb-16">
        <Suspense fallback={<AgendaFallback />}>
          <AgendaRoute />
        </Suspense>
      </main>
    </div>
  )
}

/** Moldura enquanto a agenda carrega no navegador (sem data: o servidor não sabe o dia). */
function AgendaFallback() {
  return (
    <div aria-busy="true">
      <p className={eyebrowClass}>
        <span aria-hidden="true" className="text-accent">
          —{' '}
        </span>
        Painel · Agenda
      </p>
      <p className="text-title-mobile font-bold desktop:text-title">
        Agenda da semana
      </p>
      <p className="mt-5 text-muted">Carregando agenda…</p>
    </div>
  )
}
