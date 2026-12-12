import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './leafletGlobal'
import 'leaflet-rotate'

const CENTRO_INICIAL: [number, number] = [-6.4, -79.4] // norte del Perú: donde hay datos de precipitación
const CLAVE_VISTA = 'vigia:vista'

interface Props {
  onListo: (m: L.Map) => void
  onClick?: (p: { lat: number; lon: number }) => void
  /** Mantener presionado sobre el mapa (o clic derecho). */
  onPresionar?: (p: { lat: number; lon: number }) => void
}

/**
 * Crea el mapa UNA sola vez. Abrir o cerrar paneles no lo recrea ni lo redimensiona.
 * El mapa es siempre el de OpenStreetMap en su versión clara: no depende del tema de la interfaz.
 * La atribución de OpenStreetMap la dibuja la pantalla del mapa (componente Atribucion), para que no choque con los paneles.
 * Recuerda la última vista.
 */
export function MapaBase({ onListo, onClick, onPresionar }: Props) {
  const caja = useRef<HTMLDivElement>(null)
  const clic = useRef(onClick)
  const presion = useRef(onPresionar)
  clic.current = onClick
  presion.current = onPresionar

  useEffect(() => {
    if (!caja.current) return
    let vista: { c: [number, number]; z: number } | null = null
    try { vista = JSON.parse(sessionStorage.getItem(CLAVE_VISTA) ?? 'null') } catch { vista = null }
    // Rotación con dos dedos (leaflet-rotate): gira el mapa de verdad, no con CSS sobre el contenedor.
    // Los marcadores y textos se quedan derechos; la brújula propia de la app reemplaza al control de la biblioteca.
    const m = L.map(caja.current, {
      center: vista?.c ?? CENTRO_INICIAL, zoom: vista?.z ?? 8, zoomControl: false, attributionControl: false, minZoom: 5, maxZoom: 18,
      rotate: true, touchRotate: true, rotateControl: false, shiftKeyRotate: true, compassBearing: false, bearing: 0,
    } as L.MapOptions)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, detectRetina: true }).addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => clic.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }))
    m.on('contextmenu', (e: L.LeafletMouseEvent) => presion.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }))
    m.on('moveend', () => { const c = m.getCenter(); sessionStorage.setItem(CLAVE_VISTA, JSON.stringify({ c: [c.lat, c.lng], z: m.getZoom() })) })
    // Safari en iOS: el gesto de dos dedos sobre el mapa no debe ampliar toda la página
    const sinZoomDePagina = (e: Event) => e.preventDefault()
    const el = caja.current
    el.addEventListener('gesturestart', sinZoomDePagina)
    el.addEventListener('gesturechange', sinZoomDePagina)
    onListo(m)
    return () => { el.removeEventListener('gesturestart', sinZoomDePagina); el.removeEventListener('gesturechange', sinZoomDePagina); m.remove() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div ref={caja} className="vg-mapa absolute inset-0" role="application" aria-label="Mapa interactivo. Usa los botones de zoom o las flechas del teclado." />
}
