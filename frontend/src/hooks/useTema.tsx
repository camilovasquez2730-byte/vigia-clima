import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type Preferencia = 'claro' | 'oscuro' | 'sistema'
export type Tema = 'claro' | 'oscuro'

export const CLAVE_TEMA = 'vigia:tema'
const COLOR_BARRA: Record<Tema, string> = { claro: '#1565ff', oscuro: '#0e1520' }

const leer = (): Preferencia => {
  try { const v = localStorage.getItem(CLAVE_TEMA); return v === 'claro' || v === 'oscuro' ? v : 'sistema' } catch { return 'sistema' }
}
const consulta = () => window.matchMedia('(prefers-color-scheme: dark)')
const resolver = (p: Preferencia): Tema => (p === 'sistema' ? (consulta().matches ? 'oscuro' : 'claro') : p)

/** Pinta el tema en la página: variables de diseño, esquema nativo (barras, campos) y color de la barra del navegador. */
function aplicar(t: Tema) {
  const r = document.documentElement
  if (t === 'oscuro') r.dataset.tema = 'oscuro'; else delete r.dataset.tema
  r.style.colorScheme = t === 'oscuro' ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLOR_BARRA[t])
}

interface Valor {
  preferencia: Preferencia
  /** Lo que se está mostrando de verdad: claro u oscuro. */
  tema: Tema
  setPreferencia: (p: Preferencia) => void
}
const Ctx = createContext<Valor | null>(null)

/** Un solo lugar decide la apariencia. El cambio es inmediato y no recarga nada. */
export function TemaProvider({ children }: { children: ReactNode }) {
  const [preferencia, setPref] = useState<Preferencia>(leer)
  const [sistemaOscuro, setSistemaOscuro] = useState(() => consulta().matches)
  const tema: Tema = preferencia === 'sistema' ? (sistemaOscuro ? 'oscuro' : 'claro') : preferencia

  useEffect(() => { aplicar(tema) }, [tema])

  // Seguir al dispositivo cuando cambia (por ejemplo, al anochecer)
  useEffect(() => {
    const m = consulta()
    const f = () => setSistemaOscuro(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])

  // Otra pestaña cambió la preferencia
  useEffect(() => {
    const f = (e: StorageEvent) => { if (e.key === CLAVE_TEMA) setPref(leer()) }
    window.addEventListener('storage', f)
    return () => window.removeEventListener('storage', f)
  }, [])

  const setPreferencia = useCallback((p: Preferencia) => {
    setPref(p)
    try { if (p === 'sistema') localStorage.removeItem(CLAVE_TEMA); else localStorage.setItem(CLAVE_TEMA, p) } catch { /* sin almacenamiento: vale solo en esta visita */ }
  }, [])

  return <Ctx.Provider value={{ preferencia, tema, setPreferencia }}>{children}</Ctx.Provider>
}

export function useTema(): Valor {
  const c = useContext(Ctx)
  if (!c) throw new Error('useTema debe usarse dentro de TemaProvider')
  return c
}

export { resolver as resolverTema }
