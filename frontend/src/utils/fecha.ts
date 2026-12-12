/**
 * Utilidades de fecha/hora en zona horaria America/Lima (UTC-5)
 */
import { format, formatDistanceToNow } from 'date-fns'
import { toZonedTime, fromZonedTime } from 'date-fns-tz'
import { es } from 'date-fns/locale'

const ZONA = 'America/Lima'

/** Formatea una fecha ISO UTC para mostrar en hora Lima */
export function formatearFechaLima(isoUtc: string, patron = 'dd/MM/yyyy HH:mm'): string {
  const zonada = toZonedTime(new Date(isoUtc), ZONA)
  return format(zonada, patron, { locale: es })
}

/** Devuelve "hace X minutos" usando la hora Lima */
export function tiempoTranscurrido(isoUtc: string): string {
  return formatDistanceToNow(new Date(isoUtc), { addSuffix: true, locale: es })
}

/** Edad en minutos de un dato */
export function antiguedadMinutos(isoUtc: string): number {
  return Math.floor((Date.now() - new Date(isoUtc).getTime()) / 60000)
}

/** Clasifica un dato según su antigüedad */
export type EstadoDato = 'vigente' | 'desactualizado' | 'vencido'

export function estadoDato(isoConsulta: string): EstadoDato {
  const mins = antiguedadMinutos(isoConsulta)
  if (mins < 90) return 'vigente'
  if (mins < 180) return 'desactualizado'
  return 'vencido'
}

/** Convierte hora UTC a hora Lima */
export function utcALima(isoUtc: string): Date {
  return toZonedTime(new Date(isoUtc), ZONA)
}

/** Convierte hora Lima a UTC para guardar */
export function limaAUtc(fecha: Date): Date {
  return fromZonedTime(fecha, ZONA)
}
