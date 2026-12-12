import { useEffect, useState } from 'react'
import type L from 'leaflet'
import { alNorte, rumboMapa } from './rotacion'

/**
 * Brújula: aparece cuando el mapa está girado y apunta al norte. Un toque vuelve el mapa al norte.
 * La aguja gira; el botón y el resto de la interfaz no.
 */
export function Brujula({ map }: { map: L.Map | null }) {
  const [rumbo, setRumbo] = useState(0)
  useEffect(() => {
    if (!map) return
    const f = () => setRumbo(rumboMapa(map))
    f()
    map.on('rotate', f)
    return () => { map.off('rotate', f) }
  }, [map])

  const girado = Math.abs(((rumbo + 180) % 360) - 180) > 0.5
  if (!girado) return null
  const grados = Math.round((360 - rumbo) % 360)
  return (
    <button
      className="pointer-events-auto grid h-12 w-12 place-items-center rounded-full bg-papel shadow-flota"
      aria-label={`Brújula: el norte está girado ${grados} grados. Toca para orientar el mapa al norte.`}
      title="Orientar al norte"
      onClick={() => alNorte(map)}
    >
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden style={{ transform: `rotate(${rumbo}deg)` }}>
        <path d="M12 2.5 15.2 12H8.8Z" fill="#dc2626" />
        <path d="M12 21.5 8.8 12h6.4Z" fill="currentColor" opacity="0.45" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
    </button>
  )
}
