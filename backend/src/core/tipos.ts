export type NivelPeligro =
  | 'bajo'
  | 'vigilancia'
  | 'peligro_alto'
  | 'peligro_muy_alto'
  | 'sin_datos'

export interface HoraPronostico {
  tiempo: string // ISO 8601 UTC, inicio del intervalo de 1 hora
  probabilidadPrecipitacion: number | null // 0-100
  precipitacionMm: number | null // mm caídos en la hora
}

export interface Pronostico {
  proveedor: string
  horaConsulta: string // ISO UTC
  horas: HoraPronostico[]
}

/** Una condición compara una métrica con un umbral. */
export type Metrica =
  | 'acumulado_24h_mm'
  | 'acumulado_48h_mm'
  | 'acumulado_72h_mm'
  | 'intensidad_max_mm_h'

export interface Condicion {
  metrica: Metrica
  umbral: number
}

export interface ReglaNivel {
  nivel: Exclude<NivelPeligro, 'bajo' | 'sin_datos'>
  /** Todas las condiciones deben cumplirse (Y). */
  condiciones: Condicion[]
}

export interface Regla {
  nombre: string
  version: number
  /** UBIGEO de prefijo (ej. "14" = Lambayeque) o "*" */
  zonas: string[]
  temporada: 'lluviosa' | 'seca' | 'todo'
  /** Regla de demostración: no activa envíos operativos. */
  esSimulada: boolean
  niveles: ReglaNivel[]
  modificadaPor: string
  modificadaEn: string
}

export interface Metricas {
  acumulado_24h_mm: number | null
  acumulado_48h_mm: number | null
  acumulado_72h_mm: number | null
  intensidad_max_mm_h: number | null
  maxProbabilidadHorariaPct: number | null
}

export interface Clasificacion {
  nivel: NivelPeligro
  motivo: string
  reglaNombre?: string
  reglaVersion?: number
  esSimulada: boolean
  /** Solo true si la regla está validada (no simulada) y los datos son vigentes. */
  permiteEnvioOperativo: boolean
  metricas: Metricas
}
