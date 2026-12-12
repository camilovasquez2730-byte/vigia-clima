export interface Pt { lat: number; lon: number }

/** Caja aproximada del territorio peruano. */
const CAJA = { latMin: -18.5, latMax: 0.1, lonMin: -81.5, lonMax: -68.5 }
export const enPeru = (p: Pt) => p.lat >= CAJA.latMin && p.lat <= CAJA.latMax && p.lon >= CAJA.lonMin && p.lon <= CAJA.lonMax

/**
 * Lee coordenadas escritas por una persona: "-6.77, -79.84", "-6,77; -79,84" o "-6.77 -79.84".
 * Devuelve el punto o un texto que explica qué corregir. No adivina signos ni cambia el orden.
 */
export function leerCoordenadas(texto: string): Pt | string {
  const limpio = texto.replace(/[\u2212\u2013]/g, '-').replace(/[°ºNSEWOnsewo]/g, ' ')
  const nums = limpio.match(/-?\d+(?:[.,]\d+)?/g)
  if (!nums || nums.length !== 2) return 'Escribe dos números: latitud y longitud. Por ejemplo: -6.77, -79.84'
  const [lat, lon] = nums.map((n) => Number(n.replace(',', '.')))
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 'Los números no son válidos.'
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return 'La latitud va de -90 a 90 y la longitud de -180 a 180.'
  if (lon > 0 && lat < 0) return 'En el Perú la longitud es negativa (oeste). Prueba con el signo menos, por ejemplo -79.84.'
  const p = { lat, lon }
  if (!enPeru(p)) return 'Esas coordenadas quedan fuera del Perú.'
  return p
}

export const formatoCoord = (p: Pt, decimales = 5) => `${p.lat.toFixed(decimales)}, ${p.lon.toFixed(decimales)}`

/** Cuánto confiar en una lectura de GPS. Una ubicación aproximada no se presenta como exacta. */
export function precisionDe(metros: number | null | undefined): { texto: string; nivel: 'buena' | 'media' | 'baja' | 'desconocida' } {
  if (typeof metros !== 'number' || !Number.isFinite(metros)) return { texto: 'Precisión desconocida', nivel: 'desconocida' }
  const m = Math.round(metros)
  if (m <= 30) return { texto: `Precisa, ±${m} m`, nivel: 'buena' }
  if (m <= 100) return { texto: `Aproximada, ±${m} m`, nivel: 'media' }
  return { texto: `Poco precisa, ±${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`}`, nivel: 'baja' }
}

/** Enlace a un punto en OpenStreetMap, para compartir sin depender de una cuenta. */
export const enlacePunto = (p: Pt) => `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(6)}&mlon=${p.lon.toFixed(6)}#map=17/${p.lat.toFixed(6)}/${p.lon.toFixed(6)}`

export const haceCuanto = (t: number, ahora = Date.now()) => {
  const s = Math.max(0, Math.round((ahora - t) / 1000))
  return s < 5 ? 'ahora' : s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`
}
