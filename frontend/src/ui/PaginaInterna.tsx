import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Marca } from '../brand/Marca'
import { MenuCuenta } from './MenuCuenta'

/** Marco de las pantallas que no son el mapa: barra superior con la marca y la cuenta, y contenido con scroll. */
export function PaginaInterna({ children, ancho = 'max-w-3xl' }: { children: ReactNode; ancho?: string }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[calc(4rem+env(safe-area-inset-top))] shrink-0 items-center justify-between border-b border-linea bg-papel px-4 pt-[env(safe-area-inset-top)]">
        <Link to="/" aria-label="Volver al mapa"><Marca /></Link>
        <MenuCuenta />
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto"><div className={`mx-auto w-full ${ancho}`}>{children}</div></main>
    </div>
  )
}
