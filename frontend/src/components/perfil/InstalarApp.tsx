import { useState } from 'react'
import { useInstalar } from '../../hooks/useInstalar'
import { I } from '../../ui/iconos'
import { esAndroid, esIOS, navegador, type Navegador } from '../../utils/plataforma'

/** Pasos para instalar a mano, según sistema y navegador. No se obliga a usar Safari si hay otra vía. */
function pasosManuales(ios: boolean, android: boolean, nav: Navegador): { titulo: string; lista: string[]; nota?: string } {
  const fin = ['Confirma con «Añadir».', 'Abre Vigía Clima desde su icono.']
  if (ios) {
    if (nav === 'safari') return { titulo: 'En iPhone con Safari', lista: ['Abre Vigía Clima desde Safari.', 'Presiona el botón Compartir (cuadrado con flecha hacia arriba).', 'Selecciona «Añadir a pantalla de inicio».', ...fin] }
    if (nav === 'chrome') return { titulo: 'En iPhone con Chrome', lista: ['Toca el botón Compartir, junto a la dirección.', 'Selecciona «Añadir a pantalla de inicio».', ...fin], nota: 'Necesita iOS 16.4 o posterior. Si no ves la opción, usa Safari.' }
    if (nav === 'edge') return { titulo: 'En iPhone con Edge', lista: ['Abre el menú (tres líneas) y toca «Compartir».', 'Selecciona «Añadir a pantalla de inicio».', ...fin], nota: 'Necesita iOS 16.4 o posterior. Si no ves la opción, usa Safari.' }
    if (nav === 'firefox') return { titulo: 'En iPhone con Firefox', lista: ['Abre el menú (tres líneas) y toca «Compartir».', 'Selecciona «Añadir a pantalla de inicio».', ...fin], nota: 'Necesita iOS 16.4 o posterior. Si no ves la opción, usa Safari.' }
    return { titulo: 'En iPhone', lista: ['Busca el botón Compartir de tu navegador.', 'Selecciona «Añadir a pantalla de inicio».', ...fin], nota: 'Si tu navegador no lo ofrece, abre esta página en Safari.' }
  }
  if (android) {
    if (nav === 'samsung') return { titulo: 'En Android con Samsung Internet', lista: ['Abre el menú (tres líneas).', 'Toca «Añadir página a» y luego «Pantalla de inicio».', 'Abre Vigía Clima desde su icono.'] }
    if (nav === 'firefox') return { titulo: 'En Android con Firefox', lista: ['Abre el menú (tres puntos).', 'Toca «Instalar» o «Añadir a la pantalla de inicio».', 'Abre Vigía Clima desde su icono.'] }
    return { titulo: 'En Android', lista: ['Abre el menú del navegador (tres puntos).', 'Toca «Instalar aplicación» o «Añadir a pantalla de inicio».', 'Abre Vigía Clima desde su icono.'] }
  }
  if (nav === 'firefox' || nav === 'safari') return { titulo: 'En la computadora', lista: [], nota: nav === 'safari' ? 'En Safari para Mac: menú Archivo › «Añadir al Dock».' : 'Firefox para computadora no permite instalar aplicaciones web. Puedes seguir usándola aquí, o instalarla desde Chrome o Edge.' }
  return { titulo: 'En la computadora', lista: ['Busca el icono de instalar en la barra de direcciones.', 'O abre el menú del navegador y elige «Instalar Vigía Clima».'] }
}

/** "Instalar Vigía Clima": instrucciones según el sistema. Si la app ya está instalada, no se muestra. */
export function InstalarApp() {
  const { disponible, instalada, instalar } = useInstalar()
  const [msg, setMsg] = useState('')
  if (instalada) return null
  const ios = esIOS(), android = esAndroid(), nav = navegador()
  const pasos = pasosManuales(ios, android, nav)

  return (
    <section aria-labelledby="t-inst" className="space-y-2">
      <h3 id="t-inst" className="titulo text-base font-extrabold">Instalar Vigía Clima</h3>
      <p className="text-sm text-apagado">Ábrela desde su icono, como una aplicación, sin las barras del navegador. En iPhone también hace falta para recibir notificaciones.</p>

      {/* Instalación directa: solo si el navegador la ofrece (Chrome, Edge, Samsung Internet y otros en Android y escritorio) */}
      {disponible && (
        <button className="btn btn-ruta w-full" onClick={() => void instalar().then((r) => setMsg(r === 'aceptada' ? 'Listo. Encontrarás Vigía Clima entre tus aplicaciones.' : r === 'cancelada' ? 'Instalación cancelada. Puedes hacerlo cuando quieras.' : ''))}>
          <I.descargar size={16} aria-hidden />Instalar Vigía Clima
        </button>
      )}
      {!disponible && (
        <div className="tarjeta space-y-2 p-3 text-sm">
          <p className="text-xs font-bold text-apagado">{pasos.titulo}</p>
          {pasos.lista.length > 0 && <ol className="list-decimal space-y-1 pl-5">{pasos.lista.map((p) => <li key={p}>{p}</li>)}</ol>}
          {pasos.nota && <p className="text-xs text-apagado">{pasos.nota}</p>}
        </div>
      )}
      {msg && <p role="status" className="text-xs font-semibold">{msg}</p>}
    </section>
  )
}
