/**
 * Clima normalizado. Todo viene de un PRONÓSTICO de modelo (Open-Meteo), nunca de una medición.
 * Los tiempos son segundos Unix (UTC). Un dato que falta es null: jamás se convierte en cero.
 */
export interface HoraClima {
  t: number
  mm: number | null // precipitación prevista en esa hora
  prob: number | null // probabilidad de precipitación de esa hora, 0 a 100
  temp: number | null // °C
  sens: number | null // sensación térmica °C (campo apparent_temperature del proveedor)
}

export interface DiaClima { t: number; max: number | null; min: number | null }

export interface ClimaPunto {
  lat: number // punto del modelo que respondió
  lon: number
  consultadoEn: string
  proveedor: 'Open-Meteo'
  horas: HoraClima[]
  dias: DiaClima[]
}

interface RespuestaOpenMeteo {
  latitude: number
  longitude: number
  hourly?: {
    time: number[]
    precipitation?: (number | null)[]
    precipitation_probability?: (number | null)[]
    temperature_2m?: (number | null)[]
    apparent_temperature?: (number | null)[]
  }
  daily?: { time: number[]; temperature_2m_max?: (number | null)[]; temperature_2m_min?: (number | null)[] }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function normalizar(r: RespuestaOpenMeteo, consultadoEn: Date): ClimaPunto {
  const h = r.hourly
  if (!h || !Array.isArray(h.time) || h.time.length === 0) throw new Error('El proveedor no devolvió horas')
  return {
    lat: r.latitude,
    lon: r.longitude,
    consultadoEn: consultadoEn.toISOString(),
    proveedor: 'Open-Meteo',
    horas: h.time.map((t, i) => ({
      t,
      mm: num(h.precipitation?.[i]),
      prob: normalizarProbabilidad(h.precipitation_probability?.[i]),
      temp: num(h.temperature_2m?.[i]),
      sens: num(h.apparent_temperature?.[i]),
    })),
    dias: (r.daily?.time ?? []).map((t, i) => ({ t, max: num(r.daily?.temperature_2m_max?.[i]), min: num(r.daily?.temperature_2m_min?.[i]) })),
  }
}

/** La probabilidad se guarda de 0 a 100. Un proveedor que use 0 a 1 se convierte aquí. */
export function normalizarProbabilidad(v: unknown): number | null {
  const n = num(v)
  if (n === null || n < 0) return null
  return Math.min(100, Math.round(n <= 1 && !Number.isInteger(n) ? n * 100 : n))
}

const HORA = 3600

/** Inicio de la hora actual (segundos Unix). */
export const horaActual = (ahora: Date) => Math.floor(ahora.getTime() / 1000 / HORA) * HORA

/**
 * Lluvia prevista de las próximas `n` horas contando la actual.
 * Si falta una sola hora, el total no se calcula (null): no se inventa.
 */
export function acumulado(horas: HoraClima[], desde: number, n: number): number | null {
  const por = new Map(horas.map((h) => [h.t, h.mm]))
  let total = 0
  for (let i = 0; i < n; i++) {
    const v = por.get(desde + i * HORA)
    if (v === null || v === undefined) return null
    total += v
  }
  return Math.round(total * 10) / 10
}

/** Máxima probabilidad horaria del período. Las probabilidades no se suman ni se combinan. */
export function maxProbabilidad(horas: HoraClima[], desde: number, n: number): number | null {
  const v = horas.filter((h) => h.t >= desde && h.t < desde + n * HORA).map((h) => h.prob).filter((x): x is number => x !== null)
  return v.length ? Math.max(...v) : null
}

export type Antiguedad = 'vigente' | 'desactualizado'
/** Más de 90 minutos desde la consulta: se avisa que el dato es viejo. */
export const MINUTOS_VIGENTE = 90

export function edadMin(consultadoEn: string, ahora: Date): number {
  return Math.max(0, Math.floor((ahora.getTime() - new Date(consultadoEn).getTime()) / 60000))
}

export interface ResumenClima {
  ahora: { t: number; temp: number | null; sens: number | null } | null
  hoy: { max: number | null; min: number | null } | null
  acumulado: { h24: number | null; h48: number | null; h72: number | null }
  /** Máxima probabilidad horaria dentro de cada período (no es la probabilidad del período entero). */
  maxProb: { h24: number | null; h48: number | null; h72: number | null }
  horasDisponibles: number
}

/** `diaLima`: inicio (Unix) del día de Lima en curso, para elegir máxima y mínima de HOY. */
export function resumir(c: ClimaPunto, ahora: Date, inicioDiaLima: number): ResumenClima {
  const t0 = horaActual(ahora)
  const actual = c.horas.find((h) => h.t === t0) ?? null
  const dia = c.dias.find((d) => d.t === inicioDiaLima) ?? null
  return {
    // Temperatura y sensación son de la MISMA hora y del MISMO punto
    ahora: actual ? { t: actual.t, temp: actual.temp, sens: actual.sens } : null,
    hoy: dia ? { max: dia.max, min: dia.min } : null,
    acumulado: { h24: acumulado(c.horas, t0, 24), h48: acumulado(c.horas, t0, 48), h72: acumulado(c.horas, t0, 72) },
    maxProb: { h24: maxProbabilidad(c.horas, t0, 24), h48: maxProbabilidad(c.horas, t0, 48), h72: maxProbabilidad(c.horas, t0, 72) },
    horasDisponibles: c.horas.filter((h) => h.t >= t0).length,
  }
}

/** Inicio del día de Lima (UTC-5, sin horario de verano) para un instante dado. */
export function inicioDiaLima(ahora: Date): number {
  const OFFSET = 5 * HORA
  const local = Math.floor(ahora.getTime() / 1000) - OFFSET
  return Math.floor(local / 86400) * 86400 + OFFSET
}

/** Celda de 0,1° (~11 km) que comparten puntos cercanos para no repetir consultas. */
export function claveCelda(lat: number, lon: number): { clave: string; lat: number; lon: number } {
  const la = Math.round(lat * 10) / 10
  const lo = Math.round(lon * 10) / 10
  return { clave: `p:${la.toFixed(1)}:${lo.toFixed(1)}`, lat: la, lon: lo }
}
