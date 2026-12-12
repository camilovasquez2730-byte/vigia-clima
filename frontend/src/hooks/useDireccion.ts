import { useEffect, useState } from 'react'

export interface Direccion {
  texto: string
  distrito: string | null
  departamento: string | null
  /** Nombres posibles del distrito, para buscar su serenazgo. */
  candidatos: string[]
}

export type EstadoDireccion = 'inactivo' | 'cargando' | 'listo' | 'error'

const CACHE = 'vigia:dir:'
const redondear = (n: number) => Math.round(n * 1000) / 1000 // ~110 m: puntos cercanos comparten la consulta

/**
 * Dirección aproximada con Nominatim (OpenStreetMap). Una consulta por lugar, guardada en el dispositivo,
 * y solo cuando hay conexión. Es una dirección aproximada: no se presenta como exacta.
 */
export function useDireccion(punto: { lat: number; lon: number } | null) {
  const [dir, setDir] = useState<Direccion | null>(null)
  const [estado, setEstado] = useState<EstadoDireccion>('inactivo')
  const lat = punto ? redondear(punto.lat) : null
  const lon = punto ? redondear(punto.lon) : null

  useEffect(() => {
    if (lat === null || lon === null) { setDir(null); setEstado('inactivo'); return }
    const clave = `${CACHE}${lat},${lon}`
    try { const g = localStorage.getItem(clave); if (g) { setDir(JSON.parse(g) as Direccion); setEstado('listo'); return } } catch { /* sin caché */ }
    if (!navigator.onLine) { setEstado('error'); return }
    const c = new AbortController()
    setEstado('cargando')
    fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&addressdetails=1&accept-language=es&lat=${lat}&lon=${lon}`, { signal: AbortSignal.any([c.signal, AbortSignal.timeout(10_000)]) })
      .then((r) => { if (!r.ok) throw new Error('fallo'); return r.json() as Promise<{ display_name?: string; address?: Record<string, string> }> })
      .then((j) => {
        const a = j.address ?? {}
        const candidatos = [a.city_district, a.suburb, a.town, a.village, a.city, a.municipality, a.hamlet].filter((x): x is string => !!x)
        const d: Direccion = { texto: (j.display_name ?? '').split(',').slice(0, 4).join(',').trim(), distrito: candidatos[0] ?? null, departamento: a.state ?? null, candidatos: [...new Set(candidatos)] }
        try { localStorage.setItem(clave, JSON.stringify(d)) } catch { /* sin espacio */ }
        setDir(d); setEstado('listo')
      })
      .catch((e: Error) => { if (e.name !== 'AbortError') setEstado('error') })
    return () => c.abort()
  }, [lat, lon])

  return { dir, estado }
}
