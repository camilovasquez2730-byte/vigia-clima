import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useTema, type Preferencia } from '../hooks/useTema'
import { I } from '../ui/iconos'
import { InstalarApp } from '../components/perfil/InstalarApp'
import { NotificacionesOficiales } from '../components/oficiales/NotificacionesOficiales'

const OPCIONES: { id: Preferencia; titulo: string; ayuda: string; icono: typeof I.sol }[] = [
  { id: 'claro', titulo: 'Modo claro', ayuda: 'El diseño de siempre.', icono: I.sol },
  { id: 'oscuro', titulo: 'Modo oscuro', ayuda: 'Fondos oscuros, más cómodo de noche.', icono: I.luna },
  { id: 'sistema', titulo: 'Predeterminado del sistema', ayuda: 'Cambia solo según tu dispositivo.', icono: I.dispositivo },
]

/** Perfil: tu cuenta y la apariencia de la aplicación. Sirve dentro del mapa (panel) y como página. */
export function PanelPerfil({ onNavegar }: { onNavegar?: () => void }) {
  const { correo, rol, salir } = useAuth()
  const { preferencia, tema, setPreferencia } = useTema()
  const rolTxt = rol === 'admin' ? 'Administrador' : rol === 'analista' ? 'Analista' : 'Ciudadano'

  return (
    <div className="space-y-5">
      <section aria-label="Cuenta" className="tarjeta space-y-2 p-3">
        {correo ? (
          <>
            <p className="text-xs font-bold uppercase tracking-wide text-apagado">Cuenta</p>
            <p className="break-all font-bold">{correo}</p>
            <p className="text-sm text-apagado">{rolTxt}</p>
            <button className="btn" onClick={() => void salir()}><I.salir size={16} aria-hidden />Salir</button>
          </>
        ) : (
          <>
            <p className="text-sm">No has ingresado. Puedes usar el mapa, el SOS y el centro de ayuda sin cuenta. Para reportar necesitas una.</p>
            <Link to="/ingresar" onClick={onNavegar} className="btn btn-ruta"><I.entrar size={16} aria-hidden />Ingresar o crear cuenta</Link>
          </>
        )}
      </section>

      <InstalarApp />
      <NotificacionesOficiales />

      <section aria-label="Apariencia" className="space-y-2">
        <h3 className="titulo text-base font-extrabold">Apariencia</h3>
        <div role="radiogroup" aria-label="Apariencia de la aplicación" className="grid gap-2">
          {OPCIONES.map(({ id, titulo, ayuda, icono: Icono }) => {
            const activo = preferencia === id
            return (
              <button key={id} role="radio" aria-checked={activo} onClick={() => setPreferencia(id)}
                className={`flex min-h-16 items-center gap-3 rounded-2xl border-2 p-3 text-left transition-colors ${activo ? 'border-ruta bg-ruta-suave' : 'border-linea bg-papel hover:bg-fondo'}`}>
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${activo ? 'bg-ruta text-white' : 'bg-fondo text-ruta-oscuro'}`}><Icono size={22} aria-hidden /></span>
                <span className="min-w-0 flex-1"><span className="titulo block font-extrabold leading-tight">{titulo}</span><span className="block text-xs text-apagado">{ayuda}</span></span>
                {activo && <I.ok size={20} className="shrink-0 text-ruta-oscuro" aria-hidden />}
              </button>
            )
          })}
        </div>
        <p role="status" className="text-xs text-apagado">
          Ahora se ve en modo {tema === 'oscuro' ? 'oscuro' : 'claro'}{preferencia === 'sistema' ? ', según tu dispositivo' : ''}. La elección se guarda en este dispositivo.
        </p>
      </section>
    </div>
  )
}
