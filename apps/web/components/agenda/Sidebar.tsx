import Link from 'next/link'
import { eyebrowClass } from './styles'

/** Barra lateral simples (spec, seção 1). Escondida abaixo de 760px. */
export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-sidebar flex-col border-r border-line bg-surface px-3.5 py-5 desktop:flex">
      <div className="flex items-center gap-2 px-2.5">
        <span className="text-[22px] font-bold tracking-[-0.04em]">analu</span>
        <span className="rounded-tag border border-line px-1.5 font-mono text-micro text-muted">
          BETA
        </span>
      </div>

      <nav aria-label="Principal" className="mt-6">
        <p className={`${eyebrowClass} px-2.5`}>
          <span aria-hidden="true" className="text-accent">
            —{' '}
          </span>
          Painel
        </p>
        <ul className="mt-2">
          <li>
            <Link
              href="/"
              aria-current="page"
              className="relative flex items-center rounded-control border border-line bg-card px-2.5 py-2 font-medium"
            >
              <span
                aria-hidden="true"
                className="absolute top-2 bottom-2 -left-3.5 w-0.5 rounded-full bg-accent"
              />
              Agenda
            </Link>
          </li>
        </ul>
      </nav>

      <div className="mt-auto flex items-center gap-2.5 border-t border-line pt-3.5">
        <span
          aria-hidden="true"
          className="grid size-7.5 place-items-center rounded-full bg-ink font-mono text-micro text-white"
        >
          CL
        </span>
        <div className="min-w-0">
          <p className="font-semibold">Clínica Lumen</p>
          <p className="text-caption text-muted">America/Sao_Paulo</p>
        </div>
      </div>
    </aside>
  )
}
