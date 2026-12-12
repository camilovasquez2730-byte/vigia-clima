import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { infoGrado, infoTipo, type ReporteApi } from '../types/reporte'
import type { ObstaculoApi } from '../services/ruta'
import { svgIcono } from '../ui/iconos'

interface Props {
  map: L.Map | null
  reportes: ReporteApi[]
  restricciones: ObstaculoApi[]
  seleccionado: string | null
  onSeleccion: (id: string) => void
}

/**
 * Pines de reportes: anillo con el color del grado, número del grado y trazo.
 * - Anillo continuo + marca de verificado = verificado por un emisor o una autoridad.
 * - Anillo cortado = reporte ciudadano sin verificar.
 * Así la gravedad y la verificación no dependen solo del color.
 */
function pin(r: ReporteApi, elegido: boolean) {
  const t = infoTipo(r.tipo)
  const g = infoGrado(r.grado)
  const verificado = r.verificado || r.perfil === 'autoridad'
  return L.divIcon({
    className: '',
    iconSize: [52, 52],
    iconAnchor: [26, 26],
    html: `<div style="position:relative;width:52px;height:52px;display:grid;place-items:center;${elegido ? 'transform:scale(1.18)' : ''}" role="img" aria-label="${t.etiqueta}, grado ${g.grado} ${g.etiqueta}${verificado ? ', verificado' : ', sin verificar'}">
      <div style="width:44px;height:44px;border-radius:50%;background:#fff;border:4px ${verificado ? 'solid' : 'dashed'} ${g.color};display:grid;place-items:center;color:#0f1b2d;box-shadow:0 2px 8px rgba(15,27,45,.35)">${svgIcono(t.icono, 22)}</div>
      <span style="position:absolute;right:0;bottom:0;min-width:20px;height:20px;border-radius:10px;background:${g.color};color:#fff;font:800 12px/20px system-ui;text-align:center;border:2px solid #fff">${g.grado}</span>
      ${verificado ? `<span style="position:absolute;left:0;top:0;width:20px;height:20px;border-radius:10px;background:#0c7a52;color:#fff;display:grid;place-items:center;border:2px solid #fff">${svgIcono('ok', 12, '#fff')}</span>` : ''}
    </div>`,
  })
}

export function CapaAlertas({ map, reportes, restricciones, seleccionado, onSeleccion }: Props) {
  const grupo = useRef<L.LayerGroup | null>(null)
  const alSel = useRef(onSeleccion)
  alSel.current = onSeleccion

  useEffect(() => {
    if (!map) return
    const g = L.layerGroup().addTo(map)
    grupo.current = g
    return () => { g.remove(); grupo.current = null }
  }, [map])

  useEffect(() => {
    const g = grupo.current
    if (!g) return
    g.clearLayers()
    for (const o of restricciones) {
      L.circle([o.lat, o.lon], { radius: o.radioM, color: '#c8261b', weight: 3, fillColor: '#c8261b', fillOpacity: 0.16 })
        .bindTooltip('Restricción oficial vigente', { direction: 'top' }).addTo(g)
    }
    for (const r of reportes) {
      L.marker([r.lat, r.lon], { icon: pin(r, r.id === seleccionado), keyboard: true, title: `${infoTipo(r.tipo).etiqueta}, grado ${r.grado}` })
        .on('click', (ev) => { L.DomEvent.stopPropagation(ev); alSel.current(r.id) })
        .addTo(g)
    }
  }, [reportes, restricciones, seleccionado])

  return null
}
