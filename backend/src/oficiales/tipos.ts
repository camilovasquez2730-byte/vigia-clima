import type { Poligono } from './geo.js'

export type Fuente = 'senamhi_met' | 'phisis' | 'indeci_coen'
export type Estado = 'vigente' | 'programado' | 'actualizado' | 'cancelado' | 'vencido' | 'sin_vigencia'
export type TipoDocumento = 'aviso' | 'boletin_informativo' | 'reporte_emergencia'
export type Fenomeno =
  | 'lluvia' | 'temperatura' | 'viento' | 'nevada_granizo' | 'rio_inundacion' | 'quebradas' | 'movimiento_masa'
  | 'sismo' | 'volcan' | 'incendio' | 'oleaje' | 'general' | 'otro'

/** Un área oficial con su nivel y los días en que rige. Los polígonos vienen simplificados (~1 km). */
export interface Area {
  nivelOficial: string
  nivelOrden: number
  desde: string
  hasta: string
  poligonos: Poligono[]
}

export type TipoAmbito = 'poligono' | 'distritos' | 'departamentos' | 'estacion' | 'sin_cobertura'

/**
 * Un documento oficial normalizado. Los niveles son los que publica cada institución; aquí solo se ordenan
 * (`nivelOrden`) para poder filtrar. Nada se reclasifica ni se rebaja.
 */
export interface Boletin {
  id: string // `${fuente}:${idOficial}`
  fuente: Fuente
  idOficial: string
  institucion: string
  tipoDocumento: TipoDocumento
  titulo: string
  fenomeno: Fenomeno
  /** Texto oficial del nivel ("AMARILLO", "ROJO"…). null si el documento no define nivel. */
  nivelOficial: string | null
  /** 0 = sin nivel; 2 amarillo, 3 naranja, 4 rojo. Solo sirve para ordenar y filtrar. */
  nivelOrden: number
  emitidoEn: string
  inicioEn: string | null
  finEn: string | null
  estado: Estado
  motivoEstado?: string
  version: number
  primeraVezEn: string
  cambioEn: string
  ambito: { tipo: TipoAmbito; texto: string }
  /** Departamentos que la fuente indica (códigos de 2 dígitos). */
  departamentos: string[]
  /** Distritos afectados: los que la fuente nombra, o los que tienen puntos de referencia dentro del polígono oficial. */
  ubigeos: string[]
  areas: Area[]
  punto?: { lat: number; lon: number; nombre: string }
  cuenca?: string
  descripcion: string
  peligro?: string
  recomendaciones: string[]
  url: string
  urlDocumento: string | null
  sincronizadoEn: string
  /** Resumen del contenido: si cambia, el boletín cambió. */
  huella: string
  /** Pendiente de completar (por ejemplo, el polígono no se pudo descargar todavía). */
  incompleto?: boolean
  /** Resumen de la fila del listado oficial: sirve para saber si hay que volver a descargar el detalle. */
  huellaFila?: string
  /** La institución marcó el aviso como cancelado. */
  canceladoPorFuente?: boolean
  /** Sincronizaciones seguidas en que la fuente no listó este aviso (PHISIS). */
  ausencias?: number
  /** Dónde está el archivo con los polígonos (S3). Los polígonos no viajan dentro del registro. */
  geoClave?: string
  tieneAreas?: boolean
  ttl: number
}

export interface EstadoFuente {
  id: Fuente
  nombre: string
  ultimoIntento: string | null
  ultimoExito: string | null
  ultimoError: string | null
  errores: number
  registros: number
}

export const NOMBRES_FUENTE: Record<Fuente, string> = {
  senamhi_met: 'SENAMHI · Avisos meteorológicos',
  phisis: 'SENAMHI · PHISIS avisos hidrológicos',
  indeci_coen: 'INDECI · COEN boletines y reportes',
}
