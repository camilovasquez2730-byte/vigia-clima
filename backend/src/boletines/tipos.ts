import type { Metricas, NivelPeligro } from '../core/tipos.js'

export type EstadoBoletin = 'borrador' | 'en_revision' | 'aprobado' | 'enviado' | 'vencido' | 'cancelado'
export type Rol = 'visitante' | 'analista' | 'admin'

export interface Boletin {
  codigo: string // VCP-2026-001
  version: number
  titulo: string
  emision: string
  inicioVigencia: string
  finVigencia: string
  ubigeo: string
  localidad: string
  nivel: NivelPeligro
  motivo: string
  reglaNombre?: string
  reglaVersion?: number
  /** Si viene de una regla simulada, nunca se envía a autoridades reales. */
  esSimulado: boolean
  metricas: Metricas
  periodoProbabilidad: string
  fuentes: string[]
  avisosRelacionados: string[]
  recomendaciones: string[]
  estado: EstadoBoletin
  responsableRevision?: string
  historial: { estado: EstadoBoletin; usuario: string; fecha: string; nota?: string }[]
}

export interface Destinatario {
  id: string
  institucion: string
  cargo: string
  correo: string
  correoVerificado: boolean
  /** Prefijos UBIGEO de su jurisdicción. Ej. "14" = Lambayeque, "1401" = Chiclayo. */
  ubigeos: string[]
  niveles: NivelPeligro[]
  activo: boolean
  esPrueba: boolean
}
