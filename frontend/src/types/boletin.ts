import type { NivelPeligro } from '../utils/nivel'

export type EstadoBoletin = 'borrador' | 'en_revision' | 'aprobado' | 'enviado' | 'vencido' | 'cancelado'

export interface BoletinApi {
  codigo: string
  version: number
  titulo: string
  emision: string
  inicioVigencia: string
  finVigencia: string
  ubigeo: string
  localidad: string
  nivel: NivelPeligro
  motivo: string
  esSimulado: boolean
  metricas: {
    acumulado_24h_mm: number | null
    acumulado_48h_mm: number | null
    acumulado_72h_mm: number | null
    intensidad_max_mm_h: number | null
    maxProbabilidadHorariaPct: number | null
  }
  periodoProbabilidad: string
  fuentes: string[]
  recomendaciones: string[]
  estado: EstadoBoletin
  responsableRevision?: string
  historial: { estado: EstadoBoletin; usuario: string; fecha: string; nota?: string }[]
}

export const ETIQUETA_ESTADO: Record<EstadoBoletin, string> = {
  borrador: 'Borrador',
  en_revision: 'En revisión',
  aprobado: 'Aprobado',
  enviado: 'Enviado',
  vencido: 'Vencido',
  cancelado: 'Cancelado',
}
