import { pedir } from './http'

export interface ResumenClima {
  ahora: { t: number; temp: number | null; sens: number | null } | null
  hoy: { max: number | null; min: number | null } | null
  acumulado: { h24: number | null; h48: number | null; h72: number | null }
  maxProb: { h24: number | null; h48: number | null; h72: number | null }
  horasDisponibles: number
}

export interface ClimaPuntoApi {
  solicitado: { lat: number; lon: number }
  puntoModelo: { lat: number; lon: number }
  proveedor: string
  consultadoEn: string
  edadMin: number
  estado: 'vigente' | 'desactualizado'
  resumen: ResumenClima
  horas: { inicio: number; mm: (number | null)[]; prob: (number | null)[]; temp: (number | null)[]; sens: (number | null)[] }
}

export interface RejillaApi {
  consultadoEn: string
  edadMin: number
  estado: 'vigente' | 'desactualizado'
  inicio: number
  horas: number
  paso: number
  unidad: 'decimas_mm_por_hora'
  caja: { latMin: number; latMax: number; lonMin: number; lonMax: number }
  /** Lluvia por hora en décimas de mm. -1 = el proveedor no entregó el dato. */
  celdas: { lat: number; lon: number; dmm: number[] }[]
}

export const climaDe = (lat: number, lon: number) => pedir<ClimaPuntoApi>(`/clima?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`)
export const rejilla = () => pedir<RejillaApi>('/clima/rejilla', { limiteMs: 25_000 })

export type Periodo = 'hora' | '24' | '48' | '72'


/**
 * Valor de una celda para lo que se muestra: lluvia de una hora, o acumulado de N horas contando la actual.
 * Si falta una sola hora devuelve null: no se inventa el total.
 */
export function valorCelda(mm: (number | null)[], desde: number, periodo: Periodo, hora: number): number | null {
  if (desde < 0) return null
  if (periodo === 'hora') {
    const v = mm[desde + hora]
    return typeof v === 'number' ? v : null
  }
  const n = Number(periodo)
  let total = 0
  for (let i = 0; i < n; i++) {
    const v = mm[desde + i]
    if (typeof v !== 'number') return null
    total += v
  }
  return Math.round(total * 10) / 10
}

/** Máxima probabilidad horaria del período. No se suma ni se combina. */
export function probabilidadMaxima(prob: (number | null)[], desde: number, periodo: Periodo, hora: number): number | null {
  if (desde < 0) return null
  const ini = periodo === 'hora' ? desde + hora : desde
  const n = periodo === 'hora' ? 1 : Number(periodo)
  const v = prob.slice(ini, ini + n).filter((x): x is number => typeof x === 'number')
  return v.length ? Math.max(...v) : null
}


export const num = (v: number | null | undefined, dec = 1) => (typeof v === 'number' ? v.toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: dec }) : null)
