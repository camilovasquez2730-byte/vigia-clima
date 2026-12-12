import { decodificarPolilinea6, type Punto } from './geo.js'

export interface Paso { instruccion: string; calle: string; distanciaM: number; duracionS: number; desde: number }

export interface RutaCalculada {
  geometria: Punto[]
  distanciaM: number
  duracionS: number
  pasos: Paso[]
}

export interface FuenteRed {
  proveedor: string
  motor: string
  /** Fecha de los datos de la red vial (OpenStreetMap) que usa el motor, si la informa. */
  datosDe?: string
  licencia: string
}

export type ModoViaje = 'vehiculo' | 'a_pie' | 'silla_ruedas'
export interface OpcionesRuta { modo?: ModoViaje }
export interface TiempoDestino { distanciaM: number; duracionS: number }

/**
 * Cualquier motor de rutas se enchufa aquí (Valhalla propio, Amazon Location, etc.)
 * sin tocar el resto del sistema. `calcularVarias` y `matriz` son opcionales.
 */
export interface ProveedorRutas {
  calcular(desde: Punto, hasta: Punto, excluir: [number, number][][], opciones?: OpcionesRuta): Promise<RutaCalculada | null>
  /** Ruta principal primero, luego hasta `alternativas` caminos distintos. */
  calcularVarias?(desde: Punto, hasta: Punto, excluir: [number, number][][], opciones?: OpcionesRuta, alternativas?: number): Promise<RutaCalculada[]>
  /** Tiempo y distancia por calles reales, desde un origen hacia varios destinos. null = no hay recorrido. */
  matriz?(desde: Punto, destinos: Punto[], excluir: [number, number][][], opciones?: OpcionesRuta): Promise<(TiempoDestino | null)[]>
  fuente(): Promise<FuenteRed>
}

interface Viaje {
  summary: { length: number; time: number }
  legs: { shape: string; maneuvers: { instruction: string; street_names?: string[]; length: number; time: number; begin_shape_index: number }[] }[]
}

function leerViaje(t: Viaje): RutaCalculada {
  const leg = t.legs[0]
  return {
    geometria: decodificarPolilinea6(leg.shape),
    distanciaM: Math.round(t.summary.length * 1000),
    duracionS: Math.round(t.summary.time),
    pasos: leg.maneuvers.map((m) => ({
      instruccion: m.instruction,
      calle: m.street_names?.[0] ?? '',
      distanciaM: Math.round(m.length * 1000),
      duracionS: Math.round(m.time),
      desde: m.begin_shape_index,
    })),
  }
}

function costing(modo: ModoViaje = 'vehiculo') {
  if (modo === 'vehiculo') return { costing: 'auto' }
  if (modo === 'a_pie') return { costing: 'pedestrian' }
  return { costing: 'pedestrian', costing_options: { pedestrian: { type: 'wheelchair' } } }
}

/** Motor Valhalla sobre datos de OpenStreetMap. Por defecto, el servidor de demostración de OSM Alemania. */
export function valhalla(base = 'https://valhalla1.openstreetmap.de', fetchFn: typeof fetch = fetch): ProveedorRutas {
  const cab = { 'content-type': 'application/json', 'user-agent': 'VigiaClimaPeru/0.2 (herramienta de apoyo; contacto en el repositorio)' }
  let cache: { t: number; f: FuenteRed } | null = null

  async function post(ruta: string, cuerpo: unknown, intentos = 3): Promise<Response> {
    for (let i = 0; ; i++) {
      const r = await fetchFn(`${base}${ruta}`, { method: 'POST', headers: cab, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(20000) })
      if ((r.status === 429 || r.status >= 500) && i < intentos - 1) {
        await new Promise((ok) => setTimeout(ok, 800 * (i + 1)))
        continue
      }
      return r
    }
  }

  async function varias(desde: Punto, hasta: Punto, excluir: [number, number][][], o: OpcionesRuta | undefined, alternativas: number): Promise<RutaCalculada[]> {
    const r = await post('/route', {
      locations: [{ lat: desde.lat, lon: desde.lon }, { lat: hasta.lat, lon: hasta.lon }],
      ...costing(o?.modo),
      ...(excluir.length ? { exclude_polygons: excluir } : {}),
      ...(alternativas > 0 ? { alternates: alternativas } : {}),
      directions_options: { language: 'es-ES', units: 'kilometers' },
    })
    // 400 con "No path could be found" = no existe recorrido. Otros errores sí se propagan.
    if (r.status === 400) return []
    if (!r.ok) throw new Error(`Motor de rutas respondió ${r.status}`)
    const j = (await r.json()) as { trip: Viaje; alternates?: { trip: Viaje }[] }
    return [leerViaje(j.trip), ...(j.alternates ?? []).map((a) => leerViaje(a.trip))]
  }

  return {
    async calcular(desde, hasta, excluir, o) {
      return (await varias(desde, hasta, excluir, o, 0))[0] ?? null
    },
    calcularVarias: (desde, hasta, excluir, o, alternativas = 2) => varias(desde, hasta, excluir, o, alternativas),

    async matriz(desde, destinos, excluir, o) {
      if (destinos.length === 0) return []
      const r = await post('/sources_to_targets', {
        sources: [{ lat: desde.lat, lon: desde.lon }],
        targets: destinos.map((d) => ({ lat: d.lat, lon: d.lon })),
        ...costing(o?.modo),
        ...(excluir.length ? { exclude_polygons: excluir } : {}),
      })
      if (r.status === 400) return destinos.map(() => null)
      if (!r.ok) throw new Error(`Motor de rutas respondió ${r.status}`)
      const j = (await r.json()) as { sources_to_targets: { distance: number | null; time: number | null; to_index: number }[][] }
      const fila = j.sources_to_targets[0] ?? []
      return destinos.map((_, i) => {
        const c = fila.find((x) => x.to_index === i)
        return c && typeof c.time === 'number' && typeof c.distance === 'number' ? { distanciaM: Math.round(c.distance * 1000), duracionS: Math.round(c.time) } : null
      })
    },

    async fuente() {
      if (cache && Date.now() - cache.t < 3600_000) return cache.f
      let datosDe: string | undefined
      let motor = 'Valhalla'
      try {
        const r = await fetchFn(`${base}/status`, { headers: cab, signal: AbortSignal.timeout(10000) })
        const s = (await r.json()) as { version?: string; tileset_last_modified?: number }
        if (s.version) motor = `Valhalla ${s.version}`
        if (s.tileset_last_modified) datosDe = new Date(s.tileset_last_modified * 1000).toISOString().slice(0, 10)
      } catch { /* sin datos de estado: se informa sin fecha */ }
      const f: FuenteRed = { proveedor: 'OpenStreetMap vía servidor de demostración de OSM Alemania', motor, datosDe, licencia: '© colaboradores de OpenStreetMap (ODbL)' }
      cache = { t: Date.now(), f }
      return f
    },
  }
}
