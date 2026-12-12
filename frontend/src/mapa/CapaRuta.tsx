import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { iconoNecesidad } from '../data/necesidades'
import type { ResultadoAyuda } from '../services/ayuda'
import type { ObstaculoApi, RutaOk, RutaSinAlternativa } from '../services/ruta'
import { infoTipo, type TipoReporte } from '../types/reporte'
import { svgIcono } from '../ui/iconos'

const COLOR_OBSTACULO = { bloqueo: '#c8261b', evitar: '#e0620d', informativo: '#c28a00' } as const

export const nombreObstaculo = (o: ObstaculoApi) => (o.tipo === 'restriccion_oficial' ? 'Restricción oficial' : infoTipo(o.tipo as TipoReporte).etiqueta)

function rumbo(a: [number, number], b: [number, number]) {
  const r = (g: number) => (g * Math.PI) / 180
  const y = Math.sin(r(b[1] - a[1])) * Math.cos(r(b[0]))
  const x = Math.cos(r(a[0])) * Math.sin(r(b[0])) - Math.sin(r(a[0])) * Math.cos(r(b[0])) * Math.cos(r(b[1] - a[1]))
  return (Math.atan2(y, x) * 180) / Math.PI
}

interface Props {
  map: L.Map | null
  ruta: RutaOk | null
  sinAlternativa: RutaSinAlternativa | null
  pos: { lat: number; lon: number } | null
  /** Resultados de "Buscar ayuda": se ven mientras no haya una ruta activa. */
  resultados: ResultadoAyuda[]
  resultadoElegido: string | null
  onResultado: (id: string) => void
  /** Indica la alternativa que se está mirando. */
  alternativaVista: number | null
}

/**
 * La ruta se dibuja en azul de navegación con borde blanco y flechas.
 * Las alertas que afectan el trayecto llevan el color de peligro; nada más usa esos colores aquí.
 */
export function CapaRuta({ map, ruta, sinAlternativa, pos, resultados, resultadoElegido, onResultado, alternativaVista }: Props) {
  const grupo = useRef<L.LayerGroup | null>(null)
  const idEncuadre = useRef<string | null>(null)
  const alRes = useRef(onResultado)
  alRes.current = onResultado

  useEffect(() => {
    if (!map) return
    const g = L.layerGroup().addTo(map)
    grupo.current = g
    return () => { g.remove(); grupo.current = null }
  }, [map])

  useEffect(() => {
    const g = grupo.current
    if (!g || !map) return
    g.clearLayers()

    const circulos = (obs: ObstaculoApi[]) => {
      for (const o of obs) {
        L.circle([o.lat, o.lon], { radius: o.radioM, color: COLOR_OBSTACULO[o.severidad], weight: 3, fillColor: COLOR_OBSTACULO[o.severidad], fillOpacity: 0.18, dashArray: o.sinVerificar ? '7 6' : undefined })
          .bindTooltip(`${nombreObstaculo(o)}${o.sinVerificar ? ' (sin verificar)' : ''}`, { direction: 'top' }).addTo(g)
      }
    }

    if (sinAlternativa) { circulos(sinAlternativa.bloqueosCercanos); return }

    if (!ruta) {
      // Resultados de la búsqueda: un pin por lugar
      for (const r of resultados) {
        const elegido = r.id === resultadoElegido
        L.marker([r.lat, r.lon], {
          title: r.nombre, keyboard: true,
          icon: L.divIcon({ className: '', iconSize: [44, 44], iconAnchor: [22, 22], html: `<div style="width:${elegido ? 48 : 40}px;height:${elegido ? 48 : 40}px;border-radius:50%;background:${elegido ? '#1565ff' : '#fff'};color:${elegido ? '#fff' : '#0a45c2'};border:3px solid #1565ff;display:grid;place-items:center;box-shadow:0 2px 8px rgba(15,27,45,.35)" role="img" aria-label="${r.nombre}">${svgIcono(iconoNecesidad(r.categoria), elegido ? 24 : 20)}</div>` }),
        }).on('click', (e) => { L.DomEvent.stopPropagation(e); alRes.current(r.id) }).addTo(g)
      }
      return
    }

    circulos(ruta.cercanos)
    // Alternativas: más finas y cortadas, para que la principal destaque
    ruta.alternativas.forEach((a) => {
      L.polyline(a.geometria, { color: '#6d97f5', weight: alternativaVista === a.indice ? 7 : 4, opacity: alternativaVista === a.indice ? 0.95 : 0.7, dashArray: '2 9', lineCap: 'round' })
        .bindTooltip(`Alternativa ${a.indice + 1}`, { sticky: true }).addTo(g)
    })
    const pts = ruta.geometria
    L.polyline(pts, { color: '#ffffff', weight: 12, opacity: 0.97, lineJoin: 'round' }).addTo(g)
    L.polyline(pts, { color: '#1565ff', weight: 7, opacity: 1, lineJoin: 'round', lineCap: 'round' }).addTo(g)

    let acum = 0
    for (let i = 1; i < pts.length; i++) {
      acum += L.latLng(pts[i - 1]).distanceTo(L.latLng(pts[i]))
      if (acum >= 220) {
        acum = 0
        L.marker(pts[i], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], html: `<div style="width:22px;height:22px;transform:rotate(${rumbo(pts[i - 1], pts[i])}deg);color:#fff;display:grid;place-items:center;filter:drop-shadow(0 0 2px #0a45c2)">${svgIcono('flecha', 18, '#fff')}</div>` }) }).addTo(g)
      }
    }
    const o = pos ?? { lat: pts[0][0], lon: pts[0][1] }
    L.circleMarker([o.lat, o.lon], { radius: 10, color: '#fff', weight: 4, fillColor: '#1565ff', fillOpacity: 1 }).bindTooltip('Tu posición').addTo(g)
    const d = ruta.destino
    L.marker([d.lat, d.lon], {
      title: d.nombre,
      icon: L.divIcon({ className: '', iconSize: [44, 44], iconAnchor: [22, 22], html: `<div style="width:44px;height:44px;border-radius:50%;background:#0f1b2d;color:#fff;border:3px solid #fff;display:grid;place-items:center;box-shadow:0 2px 8px rgba(15,27,45,.45)">${svgIcono('senal', 22, '#fff')}</div>` }),
    }).bindTooltip(d.nombre, { direction: 'top', permanent: true, offset: [0, -24] }).addTo(g)

    // Encuadra la ruta solo cuando es una ruta nueva, no en cada actualización menor
    if (idEncuadre.current !== ruta.destino.id + ruta.id.slice(0, 0)) {
      idEncuadre.current = ruta.destino.id
      map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 150], paddingBottomRight: [40, 220], maxZoom: 17 })
    }
  }, [map, ruta, sinAlternativa, pos, resultados, resultadoElegido, alternativaVista])

  useEffect(() => { if (!ruta && !sinAlternativa) idEncuadre.current = null }, [ruta, sinAlternativa])

  return null
}
