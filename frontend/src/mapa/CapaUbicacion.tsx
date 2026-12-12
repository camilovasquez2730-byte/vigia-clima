import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Fix } from '../hooks/useUbicacion'
import { svgIcono } from '../ui/iconos'
import { rumboMapa } from './rotacion'

const reducido = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const ICONO_YO = L.divIcon({
  className: '',
  iconSize: [48, 48],
  iconAnchor: [24, 24],
  html: `<div class="vg-yo" role="img" aria-label="Tu ubicación">
    <span class="vg-halo"></span>
    <svg class="vg-cono" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" style="display:none"><path d="M24 24 L10 3 A28 28 0 0 1 38 3 Z" fill="#1565ff" fill-opacity="0.35"/></svg>
    <span class="vg-punto"></span>
  </div>`,
})

interface PropsYo {
  map: L.Map | null
  fix: Fix | null
  seguir: boolean
  onSeguir: (v: boolean) => void
  onPulsar: () => void
}

/**
 * Tu ubicación: punto azul con borde blanco, círculo de precisión y, si el dispositivo lo informa, hacia dónde miras.
 * Es distinta de un reporte (anillo con icono) y de una ubicación elegida a mano (pin oscuro).
 */
export function CapaYo({ map, fix, seguir, onSeguir, onPulsar }: PropsYo) {
  const marca = useRef<L.Marker | null>(null)
  const circulo = useRef<L.Circle | null>(null)
  const anim = useRef<number | null>(null)
  const actual = useRef<{ lat: number; lon: number } | null>(null)
  const alPulsar = useRef(onPulsar)
  alPulsar.current = onPulsar

  useEffect(() => {
    if (!map) return
    const c = L.circle([0, 0], { radius: 1, color: '#1565ff', weight: 1, opacity: 0.45, fillColor: '#1565ff', fillOpacity: 0.12, interactive: false })
    const m = L.marker([0, 0], { icon: ICONO_YO, keyboard: true, title: 'Tu ubicación', zIndexOffset: 900, opacity: 0 })
    m.on('click', (e) => { L.DomEvent.stopPropagation(e); alPulsar.current() })
    marca.current = m; circulo.current = c
    return () => { if (anim.current) cancelAnimationFrame(anim.current); c.remove(); m.remove(); marca.current = null; circulo.current = null; actual.current = null }
  }, [map])

  // Mover el punto con una animación breve y suave
  useEffect(() => {
    const m = marca.current, c = circulo.current
    if (!map || !m || !c) return
    if (!fix) { m.remove(); c.remove(); actual.current = null; return }
    if (!map.hasLayer(m)) { c.addTo(map); m.addTo(map) }
    m.setOpacity(1)
    c.setRadius(Math.min(Math.max(fix.precision, 3), 3000))
    const el = m.getElement()?.querySelector('.vg-cono') as SVGElement | null
    if (el) {
      const vaMoviendo = fix.rumbo !== null && (fix.velocidad ?? 0) > 0.8 // el rumbo del GPS solo es fiable en movimiento
      el.style.display = vaMoviendo ? 'block' : 'none'
      if (vaMoviendo) el.style.transform = `rotate(${(fix.rumbo ?? 0) + rumboMapa(map)}deg)` // el punto no gira con el mapa: se suma su giro
    }
    const desde = actual.current ?? { lat: fix.lat, lon: fix.lon }
    const hasta = { lat: fix.lat, lon: fix.lon }
    if (anim.current) cancelAnimationFrame(anim.current)
    if (reducido() || !actual.current) {
      m.setLatLng([hasta.lat, hasta.lon]); c.setLatLng([hasta.lat, hasta.lon]); actual.current = hasta
    } else {
      const t0 = performance.now()
      const paso = (t: number) => {
        const k = Math.min(1, (t - t0) / 700)
        const e = 1 - (1 - k) ** 3
        const p = { lat: desde.lat + (hasta.lat - desde.lat) * e, lon: desde.lon + (hasta.lon - desde.lon) * e }
        m.setLatLng([p.lat, p.lon]); c.setLatLng([p.lat, p.lon]); actual.current = p
        if (k < 1) anim.current = requestAnimationFrame(paso)
      }
      anim.current = requestAnimationFrame(paso)
    }
    if (seguir) map.panTo([fix.lat, fix.lon], { animate: !reducido(), duration: 0.6 })
  }, [map, fix, seguir])

  // Al girar el mapa, el cono de orientación se ajusta para seguir apuntando a donde va la persona
  useEffect(() => {
    if (!map) return
    const f = () => {
      const el = marca.current?.getElement()?.querySelector('.vg-cono') as SVGElement | null
      if (el && fix?.rumbo != null && el.style.display !== 'none') el.style.transform = `rotate(${fix.rumbo + rumboMapa(map)}deg)`
    }
    map.on('rotate', f)
    return () => { map.off('rotate', f) }
  }, [map, fix])

  // Mover el mapa con el dedo apaga el seguimiento; se recupera con el botón de GPS
  useEffect(() => {
    if (!map) return
    const f = () => onSeguir(false)
    map.on('dragstart', f)
    return () => { map.off('dragstart', f) }
  }, [map, onSeguir])

  return null
}

interface PropsSel {
  map: L.Map | null
  punto: { lat: number; lon: number } | null
  /** Si se puede arrastrar el marcador para afinar el lugar. */
  editable: boolean
  etiqueta?: string
  onMover?: (p: { lat: number; lon: number }) => void
}

/** Ubicación elegida a mano: pin oscuro con bandera y etiqueta. No se confunde con tu ubicación (punto azul). */
export function CapaElegida({ map, punto, editable, etiqueta = 'Ubicación elegida', onMover }: PropsSel) {
  const marca = useRef<L.Marker | null>(null)
  const mover = useRef(onMover)
  mover.current = onMover

  useEffect(() => {
    marca.current?.remove(); marca.current = null
    if (!map || !punto) return
    const m = L.marker([punto.lat, punto.lon], {
      draggable: editable, keyboard: editable, title: editable ? `${etiqueta}. Arrástrala para moverla.` : etiqueta, zIndexOffset: 800,
      icon: L.divIcon({
        className: '', iconSize: [44, 62], iconAnchor: [22, 52],
        html: `<div style="position:relative;width:44px;height:62px;display:flex;flex-direction:column;align-items:center">
          <div style="width:40px;height:40px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0f1b2d;border:3px solid #fff;box-shadow:0 3px 10px rgba(15,27,45,.45);display:grid;place-items:center"><span style="transform:rotate(45deg);display:grid;place-items:center">${svgIcono('bandera', 18, '#fff')}</span></div>
          <span style="margin-top:6px;white-space:nowrap;font:700 11px/1 system-ui;background:#0f1b2d;color:#fff;padding:4px 7px;border-radius:8px">${etiqueta}</span></div>`,
      }),
    }).addTo(map)
    if (editable) m.on('dragend', () => { const l = m.getLatLng(); mover.current?.({ lat: l.lat, lon: l.lng }) })
    marca.current = m
    return () => { m.remove() }
  }, [map, punto?.lat, punto?.lon, editable, etiqueta])

  return null
}
