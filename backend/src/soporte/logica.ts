/**
 * Solicitudes de soporte de la aplicación. Esto NO atiende emergencias: para eso está el botón SOS.
 */
export const TIPOS_SOLICITUD = ['error', 'informacion_incorrecta', 'sugerencia', 'contacto'] as const
export type TipoSolicitud = (typeof TIPOS_SOLICITUD)[number]
export const ESTADOS_SOLICITUD = ['nuevo', 'en_revision', 'resuelto', 'descartado'] as const
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number]

export const MAX_CAPTURAS = 3
/** Minutos durante los cuales quien creó la solicitud puede adjuntar capturas con su clave. */
export const VENTANA_CAPTURAS_MIN = 15
export const MAX_SOLICITUDES_POR_HORA = 5

export interface SolicitudNueva {
  tipo: TipoSolicitud
  asunto: string
  mensaje: string
  correo: string | null
  contexto: { pantalla: string; version: string; dispositivo: string; enLinea: boolean | null }
}

const CORREO = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/
const corto = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '')

/** Valida lo que llega del navegador. Devuelve el texto de error o los datos limpios. */
export function validarSolicitud(e: Record<string, unknown>): SolicitudNueva | string {
  // Campo trampa: las personas no lo ven ni lo llenan; los programas automáticos sí.
  if (typeof e.web === 'string' && e.web.length > 0) return 'Solicitud no válida.'
  if (!(TIPOS_SOLICITUD as readonly string[]).includes(e.tipo as string)) return 'Elige qué tipo de solicitud es.'
  const asunto = corto(e.asunto, 120)
  const mensaje = corto(e.mensaje, 2000)
  if (asunto.length < 4) return 'Escribe un asunto de al menos 4 letras.'
  if (mensaje.length < 15) return 'Cuéntanos un poco más: el mensaje necesita al menos 15 letras.'
  const correoTxt = corto(e.correo, 254).toLowerCase()
  if (correoTxt && !CORREO.test(correoTxt)) return 'El correo no es válido. Puedes dejarlo vacío.'
  const c = (e.contexto ?? {}) as Record<string, unknown>
  return {
    tipo: e.tipo as TipoSolicitud, asunto, mensaje, correo: correoTxt || null,
    contexto: { pantalla: corto(c.pantalla, 120), version: corto(c.version, 40), dispositivo: corto(c.dispositivo, 200), enLinea: typeof c.enLinea === 'boolean' ? c.enLinea : null },
  }
}

export const codigoSeguimiento = (anio: number, n: number) => `SOP-${anio}-${String(n).padStart(6, '0')}`
export const esCodigo = (c: unknown): c is string => typeof c === 'string' && /^SOP-\d{4}-\d{6}$/.test(c)

/** Clave de una captura: solo dentro de la carpeta de esa solicitud. */
export function claveCaptura(codigo: string, uuid: string) { return `soporte/${codigo}/${uuid}.jpg` }
export function capturaValida(codigo: string, clave: unknown): clave is string {
  return typeof clave === 'string' && new RegExp(`^soporte/${codigo}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$`).test(clave)
}

/** Compara dos textos sin dejar ver cuánto coinciden (la clave de captura es secreta). */
export function iguales(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

export function dentroDeVentana(creadoEn: string, ahora: Date): boolean {
  return ahora.getTime() - new Date(creadoEn).getTime() <= VENTANA_CAPTURAS_MIN * 60_000
}

// ─── Contactos de serenazgo por distrito ─────────────────────────────

/** Sin tildes, en minúsculas y con espacios simples: "Ate Vitarte" = "ate vitarte". */
export const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
export const claveContacto = (departamento: string, distrito: string) => `${normalizar(departamento)}|${normalizar(distrito)}`

export interface ContactoNuevo { departamento: string; distrito: string; telefono: string; fuenteUrl: string; verificadoEn: string }

/** Un contacto solo se guarda con su fuente oficial (https) y la fecha en que se verificó. */
export function validarContacto(e: Record<string, unknown>, ahora: Date): ContactoNuevo | string {
  const departamento = corto(e.departamento, 40)
  const distrito = corto(e.distrito, 60)
  const telefono = corto(e.telefono, 30)
  const fuenteUrl = corto(e.fuenteUrl, 500)
  if (departamento.length < 3 || distrito.length < 3) return 'Indica el departamento y el distrito.'
  if (!/^[0-9 ()+-]{5,24}$/.test(telefono) || telefono.replace(/\D/g, '').length < 5) return 'El teléfono no es válido.'
  if (!/^https:\/\/\S+$/.test(fuenteUrl)) return 'Indica el enlace oficial (https) donde se publica este número.'
  const f = new Date(String(e.verificadoEn))
  if (Number.isNaN(f.getTime()) || f > ahora) return 'La fecha de verificación no es válida.'
  return { departamento, distrito, telefono, fuenteUrl, verificadoEn: f.toISOString().slice(0, 10) }
}
