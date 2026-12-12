import type { NivelPeligro } from '../core/tipos.js'
import type { Destinatario } from './tipos.js'

const CORREO = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/
const NIVELES_VALIDOS: NivelPeligro[] = ['vigilancia', 'peligro_alto', 'peligro_muy_alto']

export interface EntradaDestinatario {
  institucion?: unknown
  cargo?: unknown
  correo?: unknown
  ubigeos?: unknown
  niveles?: unknown
  esPrueba?: unknown
}

/** Valida y limpia lo que llega del navegador. Devuelve un texto de error o el destinatario. */
export function validarDestinatario(e: EntradaDestinatario, id: string): Destinatario | string {
  const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const institucion = txt(e.institucion, 120)
  const cargo = txt(e.cargo, 120)
  const correo = txt(e.correo, 254).toLowerCase()
  if (!institucion) return 'Falta la institución.'
  if (!CORREO.test(correo)) return 'El correo no es válido.'
  if (!Array.isArray(e.ubigeos) || e.ubigeos.length === 0 || e.ubigeos.length > 50) return 'Indica al menos una jurisdicción (UBIGEO).'
  const ubigeos = e.ubigeos.map((u) => String(u).trim())
  if (!ubigeos.every((u) => /^\d{2}(\d{2}(\d{2})?)?$/.test(u))) return 'Cada UBIGEO debe tener 2, 4 o 6 dígitos.'
  if (!Array.isArray(e.niveles) || e.niveles.length === 0) return 'Indica al menos un nivel de interés.'
  const niveles = e.niveles as NivelPeligro[]
  if (!niveles.every((n) => NIVELES_VALIDOS.includes(n))) return 'Nivel de interés inválido.'
  return {
    id, institucion, cargo, correo,
    correoVerificado: false, // el administrador lo confirma después
    ubigeos, niveles, activo: true, esPrueba: e.esPrueba === true,
  }
}

export type EstadoEnvio = 'en_cola' | 'enviando' | 'aceptado_ses' | 'entregado' | 'rebote' | 'queja' | 'error'

/** Estados que significan "ya se mandó": no se vuelve a enviar. */
export const ENVIO_TERMINADO: EstadoEnvio[] = ['aceptado_ses', 'entregado', 'rebote', 'queja']

/**
 * Traduce un evento de SES al estado de nuestro envío.
 * "Aceptado por SES" NO es "entregado": solo el evento Delivery lo confirma.
 */
export function estadoDesdeEventoSes(evento: { eventType?: string; bounce?: { bounceType?: string } }):
  { estado: EstadoEnvio; detalle?: string } | null {
  switch (evento.eventType) {
    case 'Delivery': return { estado: 'entregado' }
    case 'Bounce': return { estado: 'rebote', detalle: evento.bounce?.bounceType }
    case 'Complaint': return { estado: 'queja' }
    default: return null
  }
}

/** Oculta parte del correo en las pantallas: j***@ejemplo.pe */
export function enmascararCorreo(c: string): string {
  const [u, d] = c.split('@')
  return d ? `${u.slice(0, 1)}***@${d}` : '***'
}
