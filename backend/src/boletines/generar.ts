import type { Clasificacion, NivelPeligro } from '../core/tipos.js'
import type { Boletin } from './tipos.js'

/**
 * Recomendaciones de PLANTILLA genérica. Deben ser revisadas por la institución
 * responsable antes de uso operativo. No son texto oficial de SENAMHI ni de INDECI.
 */
const RECOMENDACIONES: Partial<Record<NivelPeligro, string[]>> = {
  vigilancia: [
    'Mantener seguimiento de las actualizaciones del pronóstico.',
    'Verificar el estado de drenajes y canales de la zona.',
  ],
  peligro_alto: [
    'Activar la coordinación con los responsables locales de gestión de riesgo.',
    'Revisar rutas de evacuación y puntos de reunión.',
    'Consultar los avisos oficiales vigentes de SENAMHI.',
  ],
  peligro_muy_alto: [
    'Coordinar de inmediato con los responsables locales de gestión de riesgo.',
    'Preparar la atención de posibles afectados según los protocolos de la institución.',
    'Consultar los avisos oficiales vigentes de SENAMHI.',
  ],
}

const RANGO: Record<NivelPeligro, number> = { sin_datos: -1, bajo: 0, vigilancia: 1, peligro_alto: 2, peligro_muy_alto: 3 }

export interface Entrada {
  clasificacion: Clasificacion
  ubigeo: string
  localidad: string
  /** Hora de la consulta del pronóstico usado. */
  horaConsulta: string
  proveedor: string
  secuencia: number
  usuario: string
  ahora: Date
  avisosRelacionados?: string[]
}

/**
 * Crea un borrador solo si hay datos válidos y el nivel amerita vigilancia.
 * Devuelve null si no corresponde.
 */
export function generarBorrador(e: Entrada): Boletin | null {
  const c = e.clasificacion
  if (c.nivel === 'sin_datos' || RANGO[c.nivel] < RANGO.vigilancia) return null

  const año = e.ahora.getUTCFullYear()
  const fin = new Date(e.ahora.getTime() + 24 * 3600_000)
  return {
    codigo: `VCP-${año}-${String(e.secuencia).padStart(3, '0')}`,
    version: 1,
    titulo: `Boletín preventivo por lluvias — ${e.localidad}`,
    emision: e.ahora.toISOString(),
    inicioVigencia: e.ahora.toISOString(),
    finVigencia: fin.toISOString(),
    ubigeo: e.ubigeo,
    localidad: e.localidad,
    nivel: c.nivel,
    motivo: c.motivo,
    reglaNombre: c.reglaNombre,
    reglaVersion: c.reglaVersion,
    esSimulado: c.esSimulada,
    metricas: c.metricas,
    periodoProbabilidad: 'máxima probabilidad horaria de las próximas 24 h',
    fuentes: [`${e.proveedor} (pronóstico de modelo, consultado ${e.horaConsulta})`],
    avisosRelacionados: e.avisosRelacionados ?? [],
    recomendaciones: RECOMENDACIONES[c.nivel] ?? [],
    estado: 'borrador',
    historial: [{ estado: 'borrador', usuario: e.usuario, fecha: e.ahora.toISOString() }],
  }
}

export interface PoliticaCambio {
  /** Horas mínimas entre versiones del mismo evento. */
  enfriamientoHoras: number
  /** Subida relativa del acumulado de 24 h que cuenta como cambio relevante. */
  cambioRelevantePct: number
}
export const POLITICA_DEFECTO: PoliticaCambio = { enfriamientoHoras: 6, cambioRelevantePct: 30 }

/**
 * ¿Hay que emitir una nueva versión? Una actualización horaria normal NO la genera.
 * Sí la genera: subida de nivel (siempre), o cambio relevante tras el enfriamiento.
 */
export function requiereNuevaVersion(
  actual: Boletin,
  nueva: Clasificacion,
  ahora: Date,
  politica: PoliticaCambio = POLITICA_DEFECTO,
): boolean {
  if (nueva.nivel === 'sin_datos') return false
  if (RANGO[nueva.nivel] > RANGO[actual.nivel]) return true
  const horas = (ahora.getTime() - new Date(actual.emision).getTime()) / 3600_000
  if (horas < politica.enfriamientoHoras) return false
  const antes = actual.metricas.acumulado_24h_mm
  const ahoraMm = nueva.metricas.acumulado_24h_mm
  if (antes === null || ahoraMm === null || antes <= 0) return false
  return ((ahoraMm - antes) / antes) * 100 >= politica.cambioRelevantePct
}
