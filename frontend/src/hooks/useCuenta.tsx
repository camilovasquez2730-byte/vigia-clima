import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './useAuth'
import { I } from '../ui/iconos'

const VOLVER = 'vigia:volver'
const VISTO_MAPA = 'vigia:bienvenida-mapa'

interface Cuenta {
  /**
   * true si hay sesión. Si no, muestra el panel de bienvenida y devuelve false.
   * `volver` es la dirección a la que se regresa después de iniciar sesión, para retomar lo que se intentaba.
   * Mientras se comprueba una sesión guardada, no muestra nada y devuelve false.
   */
  exigir: (volver?: string) => boolean
  /** Para gestos sobre el mapa: muestra el panel una sola vez por visita. */
  avisarPorMapa: () => void
}
const Ctx = createContext<Cuenta | null>(null)

export const destinoTrasIngresar = () => { try { const v = sessionStorage.getItem(VOLVER); sessionStorage.removeItem(VOLVER); return v && v.startsWith('/') && !v.startsWith('//') ? v : '/' } catch { return '/' } }

/** Panel "Bienvenido a Vigía Clima Perú": aparece al intentar usar algo sin sesión. SOS y boletines oficiales siguen libres. */
export function CuentaProvider({ children }: { children: ReactNode }) {
  const { correo, cargando } = useAuth()
  const ir = useNavigate()
  const loc = useLocation()
  const [abierto, setAbierto] = useState(false)
  const volverRef = useRef('/')
  const boton = useRef<HTMLButtonElement>(null)

  const exigir = useCallback((volver?: string) => {
    if (correo) return true
    if (cargando) return false
    volverRef.current = volver ?? loc.pathname + loc.search
    setAbierto(true)
    return false
  }, [correo, cargando, loc.pathname, loc.search])

  const avisarPorMapa = useCallback(() => {
    if (correo || cargando) return
    try { if (sessionStorage.getItem(VISTO_MAPA)) return; sessionStorage.setItem(VISTO_MAPA, '1') } catch { /* sin almacenamiento */ }
    volverRef.current = loc.pathname + loc.search
    setAbierto(true)
  }, [correo, cargando, loc.pathname, loc.search])

  useEffect(() => { if (correo) setAbierto(false) }, [correo])
  useEffect(() => { if (abierto) boton.current?.focus() }, [abierto])
  useEffect(() => {
    if (!abierto) return
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [abierto])

  const continuar = (modo: 'registro' | 'ingreso') => {
    try { sessionStorage.setItem(VOLVER, volverRef.current) } catch { /* sin almacenamiento */ }
    setAbierto(false)
    ir(`/ingresar?modo=${modo}`)
  }

  return (
    <Ctx.Provider value={{ exigir, avisarPorMapa }}>
      {children}
      {abierto && (
        <div className="fixed inset-0 z-[1500] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="presentation" onClick={() => setAbierto(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="t-bienv" onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-t-[24px] bg-papel p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-tinta shadow-flota sm:rounded-[24px] sm:pb-5">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ruta-suave text-ruta-oscuro"><I.usuario size={22} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <h2 id="t-bienv" className="titulo text-lg font-extrabold leading-tight">Bienvenido a Vigía Clima Perú</h2>
                <p className="mt-1 text-sm text-apagado">Crea una cuenta o inicia sesión para acceder a todas las funcionalidades</p>
              </div>
              <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-fondo" aria-label="Cerrar" onClick={() => setAbierto(false)}><I.cerrar size={20} aria-hidden /></button>
            </div>
            <div className="grid gap-2">
              <button ref={boton} className="btn btn-ruta !min-h-12" onClick={() => continuar('registro')}>Crear cuenta</button>
              <button className="btn !min-h-12" onClick={() => continuar('ingreso')}>Iniciar sesión</button>
            </div>
            <p className="text-[11px] text-apagado">Sin cuenta puedes usar el botón SOS, los números de emergencia y los boletines oficiales.</p>
          </section>
        </div>
      )}
    </Ctx.Provider>
  )
}

export function useCuenta(): Cuenta {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCuenta debe usarse dentro de CuentaProvider')
  return c
}
