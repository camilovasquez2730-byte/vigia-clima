import type { HoraPronostico, Metricas } from './tipos.js'

const HORA_MS = 3600_000

/**
 * Acumulado de las próximas `ventanaH` horas desde `desde`.
 * - Cada hora cuenta una sola vez (se descartan duplicados).
 * - Horas sin dato NO se tratan como cero.
 * - Si falta alguna hora de la ventana, devuelve null (dato incompleto).
 */
export function acumulado(
  horas: HoraPronostico[],
  desde: Date,
  ventanaH: number,
): number | null {
  const inicio = Math.floor(desde.getTime() / HORA_MS) * HORA_MS
  const porHora = new Map<number, number | null>()
  for (const h of horas) {
    const t = Math.floor(new Date(h.tiempo).getTime() / HORA_MS) * HORA_MS
    if (!porHora.has(t)) porHora.set(t, h.precipitacionMm)
  }
  let total = 0
  for (let i = 0; i < ventanaH; i++) {
    const v = porHora.get(inicio + i * HORA_MS)
    if (v === null || v === undefined) return null
    total += v
  }
  return Math.round(total * 10) / 10
}

/** Máxima probabilidad horaria. Nunca suma ni combina probabilidades. */
export function maxProbabilidadHoraria(
  horas: HoraPronostico[],
  desde: Date,
  ventanaH: number,
): number | null {
  const fin = desde.getTime() + ventanaH * HORA_MS
  const vals = horas
    .filter((h) => {
      const t = new Date(h.tiempo).getTime()
      return t >= desde.getTime() - HORA_MS + 1 && t < fin
    })
    .map((h) => h.probabilidadPrecipitacion)
    .filter((v): v is number => v !== null)
  return vals.length ? Math.max(...vals) : null
}

export function intensidadMaxima(
  horas: HoraPronostico[],
  desde: Date,
  ventanaH: number,
): number | null {
  const fin = desde.getTime() + ventanaH * HORA_MS
  const vals = horas
    .filter((h) => {
      const t = new Date(h.tiempo).getTime()
      return t >= desde.getTime() - HORA_MS + 1 && t < fin
    })
    .map((h) => h.precipitacionMm)
    .filter((v): v is number => v !== null)
  return vals.length ? Math.max(...vals) : null
}

export function calcularMetricas(horas: HoraPronostico[], desde: Date): Metricas {
  return {
    acumulado_24h_mm: acumulado(horas, desde, 24),
    acumulado_48h_mm: acumulado(horas, desde, 48),
    acumulado_72h_mm: acumulado(horas, desde, 72),
    intensidad_max_mm_h: intensidadMaxima(horas, desde, 24),
    maxProbabilidadHorariaPct: maxProbabilidadHoraria(horas, desde, 24),
  }
}
