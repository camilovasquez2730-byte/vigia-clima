import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useTema } from '../hooks/useTema'
import { I } from './iconos'

/** Botón de cuenta: ingresar, salir y accesos de gestión según el rol. */
export function MenuCuenta({ onPerfil }: { onPerfil?: () => void }) {
  const { correo, rol, salir } = useAuth()
  const { preferencia, setPreferencia } = useTema()
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', tecla) }
  }, [abierto])

  const enlace = 'flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold hover:bg-fondo'
  return (
    <div ref={caja} className="relative">
      <button className="flota grid h-12 w-12 place-items-center rounded-full" aria-haspopup="menu" aria-expanded={abierto} aria-label={correo ? `Cuenta de ${correo}` : 'Cuenta'} onClick={() => setAbierto(!abierto)}>
        <I.usuario size={22} aria-hidden />
      </button>
      {abierto && (
        <div role="menu" className="flota absolute right-0 top-14 z-[900] w-64 p-2">
          <div className="px-2 pb-2 pt-1">
            <p className="px-1 pb-1 text-xs font-bold uppercase tracking-wide text-apagado">Apariencia</p>
            <div className="segmentos" role="radiogroup" aria-label="Apariencia">
              {([['claro', 'Modo claro', I.sol], ['oscuro', 'Modo oscuro', I.luna], ['sistema', 'Predeterminado del sistema', I.dispositivo]] as const).map(([id, t, Icono]) => (
                <button key={id} role="radio" aria-checked={preferencia === id} aria-label={t} title={t} className="segmento !min-h-11" onClick={() => setPreferencia(id)}><Icono size={18} aria-hidden /></button>
              ))}
            </div>
          </div>
          {onPerfil
            ? <button role="menuitem" className={`${enlace} w-full`} onClick={() => { setAbierto(false); onPerfil() }}><I.usuario size={18} aria-hidden />Perfil y apariencia</button>
            : <Link role="menuitem" to="/perfil" className={enlace} onClick={() => setAbierto(false)}><I.usuario size={18} aria-hidden />Perfil y apariencia</Link>}
          {correo ? (
            <>
              <p className="truncate px-3 py-1 text-xs text-apagado">{correo} · {rol === 'admin' ? 'Administrador' : rol === 'analista' ? 'Analista' : 'Ciudadano'}</p>
              {(rol === 'admin' || rol === 'analista') && <Link role="menuitem" to="/gestion" className={enlace} onClick={() => setAbierto(false)}><I.escudo size={18} aria-hidden />Emitir boletines</Link>}
              {(rol === 'admin' || rol === 'analista') && <Link role="menuitem" to="/soporte" className={enlace} onClick={() => setAbierto(false)}><I.auriculares size={18} aria-hidden />Solicitudes de soporte</Link>}
              {rol === 'admin' && <Link role="menuitem" to="/destinatarios" className={enlace} onClick={() => setAbierto(false)}><I.correo size={18} aria-hidden />Destinatarios</Link>}
              <button role="menuitem" className={`${enlace} w-full`} onClick={() => { setAbierto(false); void salir() }}><I.salir size={18} aria-hidden />Salir</button>
            </>
          ) : (
            <Link role="menuitem" to="/ingresar" className={enlace} onClick={() => setAbierto(false)}><I.entrar size={18} aria-hidden />Ingresar o crear cuenta</Link>
          )}
        </div>
      )}
    </div>
  )
}
