import { useEffect } from 'react'
import L from 'leaflet'
import type { DetalleOficial } from '../services/oficiales'
import { COLOR_NIVEL } from '../components/oficiales/TarjetaOficial'

/**
 * Áreas oficiales de un aviso, con el color de su nivel. Se dibujan semitransparentes para no tapar calles ni nombres.
 * Los polígonos vienen simplificados (~1 km): son una referencia, no un límite exacto.
 */
export function CapaOficial({ map, detalle }: { map: L.Map | null; detalle: DetalleOficial | undefined }) {
  useEffect(() => {
    if (!map || !detalle) return
    const grupo = L.featureGroup().addTo(map)
    // los niveles más altos se dibujan encima de los bajos
    const ordenadas = [...detalle.areas.features].sort((a, b) => a.properties.nivelOrden - b.properties.nivelOrden)
    for (const f of ordenadas) {
      const c = COLOR_NIVEL[f.properties.nivelOrden]?.bg ?? '#1565ff'
      L.geoJSON(f as unknown as GeoJSON.Feature, { style: { color: c, weight: 2, opacity: 0.95, fillColor: c, fillOpacity: 0.28 }, interactive: false }).addTo(grupo)
    }
    const p = detalle.boletin.punto
    if (p) L.circleMarker([p.lat, p.lon], { radius: 9, color: '#ffffff', weight: 3, fillColor: COLOR_NIVEL[detalle.boletin.nivelOrden]?.bg ?? '#1565ff', fillOpacity: 1 }).bindTooltip(`Estación ${p.nombre}`).addTo(grupo)
    return () => { grupo.remove() }
  }, [map, detalle])
  return null
}
