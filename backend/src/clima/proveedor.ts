import { normalizar, type ClimaPunto } from './normalizar.js'

const BASE = 'https://api.open-meteo.com/v1/forecast'

/** Zona que cubre la capa de precipitación: norte del Perú. Un punto cada PASO grados. */
export const REJILLA = { latMin: -8.0, latMax: -3.5, lonMin: -81.5, lonMax: -77.5, paso: 0.25 } as const

async function pedir(url: string, intentos = 3): Promise<unknown> {
  let ultimo: unknown
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'VigiaClimaPeru/0.2' } })
      if (r.ok) return await r.json()
      ultimo = new Error(`Open-Meteo respondió ${r.status}`)
      if (r.status < 500 && r.status !== 429) break // un error del pedido no mejora al repetirlo
    } catch (e) {
      ultimo = e
    }
    await new Promise((ok) => setTimeout(ok, 700 * (i + 1)))
  }
  throw ultimo
}

/** Un punto: lluvia, probabilidad, temperatura, sensación térmica y máxima/mínima del día. */
export async function consultarPunto(lat: number, lon: number, ahora = new Date()): Promise<ClimaPunto> {
  const q = new URLSearchParams({
    latitude: String(lat), longitude: String(lon),
    hourly: 'precipitation,precipitation_probability,temperature_2m,apparent_temperature',
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'America/Lima', timeformat: 'unixtime', forecast_days: '4',
  })
  return normalizar((await pedir(`${BASE}?${q}`)) as Parameters<typeof normalizar>[0], ahora)
}

/**
 * Una celda guarda la lluvia por hora en DÉCIMAS de mm (entero) para que la rejilla pese poco.
 * -1 significa que el proveedor no entregó ese dato: nunca se convierte en cero.
 */
export interface CeldaRejilla { lat: number; lon: number; dmm: number[] }
export interface Rejilla {
  consultadoEn: string
  inicio: number
  horas: number
  paso: number
  unidad: 'decimas_mm_por_hora'
  /** Esquinas de la cobertura real del proveedor que se consultó. */
  caja: { latMin: number; latMax: number; lonMin: number; lonMax: number }
  celdas: CeldaRejilla[]
}

export const aDecimas = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 10) : -1)

export function puntosRejilla(): { lat: number; lon: number }[] {
  const out: { lat: number; lon: number }[] = []
  for (let la = REJILLA.latMin; la <= REJILLA.latMax + 1e-9; la += REJILLA.paso)
    for (let lo = REJILLA.lonMin; lo <= REJILLA.lonMax + 1e-9; lo += REJILLA.paso) out.push({ lat: Math.round(la * 100) / 100, lon: Math.round(lo * 100) / 100 })
  return out
}

/** Una sola consulta con todos los puntos. Se hace por tarea programada, no cuando alguien abre el mapa. */
export async function consultarRejilla(ahora = new Date()): Promise<Rejilla> {
  const pts = puntosRejilla()
  const q = new URLSearchParams({
    latitude: pts.map((p) => p.lat).join(','), longitude: pts.map((p) => p.lon).join(','),
    hourly: 'precipitation', timezone: 'UTC', timeformat: 'unixtime', forecast_days: '4',
  })
  const j = (await pedir(`${BASE}?${q}`)) as { hourly?: { time: number[]; precipitation?: (number | null)[] } }[]
  const lista = Array.isArray(j) ? j : [j]
  if (lista.length !== pts.length) throw new Error('El proveedor devolvió una cantidad distinta de puntos')
  const inicio = lista[0].hourly?.time?.[0]
  if (typeof inicio !== 'number') throw new Error('Sin horas en la rejilla')
  const horas = lista[0].hourly!.time.length
  return {
    consultadoEn: ahora.toISOString(), inicio, horas, paso: REJILLA.paso, unidad: 'decimas_mm_por_hora',
    caja: { latMin: REJILLA.latMin, latMax: REJILLA.latMax, lonMin: REJILLA.lonMin, lonMax: REJILLA.lonMax },
    celdas: lista.map((x, i) => {
      const mm = x.hourly?.precipitation ?? []
      return { ...pts[i], dmm: Array.from({ length: horas }, (_, h) => aDecimas(mm[h])) }
    }),
  }
}
