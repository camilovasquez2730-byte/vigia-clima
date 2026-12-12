/**
 * Validación comunitaria de reportes ciudadanos (al estilo Waze). Solo para reportes de personas:
 * los avisos oficiales nunca se tocan con votos.
 *
 * - Una verificación por cuenta y por reporte. Quien reportó no puede verificar el suyo.
 * - Solo cuenta si quien verifica está cerca, según el GPS del teléfono (no un punto elegido a mano).
 * - Cada "sigue ocurriendo" válido suma 3 horas al vencimiento VIGENTE (acumulativo).
 * - Retiro anticipado por consenso: nunca por un solo voto, y más exigente si la gravedad es alta.
 * - La gravedad original no cambia por los votos.
 * El GPS se puede falsear: esto reduce la manipulación, no la elimina.
 */
import { distanciaMetros, type Reporte, type TipoReporte } from './logica.js'

export type Respuesta = 'sigue' | 'ya_no' | 'incorrecta'
export interface Verificacion { u: string; v: Respuesta; t: string; dist: number; prec: number }

export const CONFIG = {
  extensionH: 3,
  radioM: 200 as number,
  /** Los peligros que se observan de lejos (un río, un huaico) admiten un poco más de distancia: no hay que acercarse. */
  radioPorTipo: { rio_crecido: 300, huaico_deslizamiento: 300 } as Partial<Record<TipoReporte, number>>,
  precisionMaxM: 100,
  /** Una lectura de GPS más vieja que esto no prueba presencia. */
  lecturaMaxS: 120,
  /** Sin una confirmación positiva en este tiempo, el reporte pide verificarse de nuevo. */
  pideVerificacionH: 2,
  /** Sin confirmación positiva en este tiempo, deja de mostrarse aunque tenga horas acumuladas. */
  maxSinConfirmarH: 6,
  /** Votos negativos que cuentan para el consenso: solo los recientes. */
  ventanaNegativosH: 3,
  maxVerificacionesPorHora: 20,
}

export type EstadoComunidad = 'pendiente' | 'confirmada' | 'cuestionada' | 'requiere_verificacion' | 'solucionada' | 'incorrecta' | 'vencida'

export type R = Reporte & { verificaciones?: Verificacion[]; resuelto?: { motivo: 'solucionado' | 'incorrecto'; en: string }; ultimaVerificacion?: string; ultimaConfirmacion?: string }

const ms = (h: number) => h * 3600_000
const verifs = (r: R) => r.verificaciones ?? []

export interface Presencia { lat: number; lon: number; precision: number; t: number }

/** ¿La lectura del GPS prueba que la persona está cerca? Devuelve la distancia o el motivo del rechazo. */
export function comprobarPresencia(r: Pick<Reporte, 'lat' | 'lon' | 'tipo'>, p: Presencia, ahora: Date): { ok: true; dist: number } | { ok: false; motivo: string } {
  if (![p.lat, p.lon, p.precision, p.t].every((x) => typeof x === 'number' && Number.isFinite(x))) return { ok: false, motivo: 'Necesitamos la ubicación de tu GPS para verificar.' }
  if (p.precision > CONFIG.precisionMaxM) return { ok: false, motivo: `Tu GPS no es lo bastante preciso ahora (±${Math.round(p.precision)} m). Espera unos segundos al aire libre.` }
  if (Math.abs(ahora.getTime() - p.t) > CONFIG.lecturaMaxS * 1000) return { ok: false, motivo: 'La lectura de tu GPS es antigua. Vuelve a intentarlo.' }
  const radio = CONFIG.radioPorTipo[r.tipo] ?? CONFIG.radioM
  const dist = distanciaMetros(r, p)
  // la incertidumbre del GPS se descuenta, como mucho 50 m
  if (dist - Math.min(p.precision, 50) > radio) return { ok: false, motivo: `Solo puede verificar quien está a menos de ${radio} m. Estás a unos ${Math.round(dist)} m.` }
  return { ok: true, dist: Math.round(dist) }
}

/** Aplica una verificación válida. Lanza un Error con texto para la persona si no se puede. */
export function aplicarVerificacion(r: R, usuario: string, v: Respuesta, dist: number, prec: number, ahora: Date): R {
  if (r.usuario === usuario) throw new Error('No puedes verificar tu propio reporte.')
  if (verifs(r).some((x) => x.u === usuario) || r.confirman.includes(usuario) || r.niegan.includes(usuario)) throw new Error('Ya verificaste este reporte.')
  const t = ahora.toISOString()
  const nueva: Verificacion = { u: usuario, v, t, dist, prec: Math.round(prec) }
  const lista = [...verifs(r), nueva]
  let venceEn = r.venceEn
  if (v === 'sigue') venceEn = new Date(new Date(r.venceEn).getTime() + ms(CONFIG.extensionH)).toISOString() // +3 h sobre el vencimiento vigente
  const sig: R = {
    ...r, verificaciones: lista, venceEn, ultimaVerificacion: t,
    ...(v === 'sigue' ? { ultimaConfirmacion: t } : {}),
    confirman: v === 'sigue' ? [...r.confirman, usuario] : r.confirman,
    niegan: v !== 'sigue' ? [...r.niegan, usuario] : r.niegan,
  }
  const res = consenso(sig, ahora)
  return res ? { ...sig, resuelto: { motivo: res, en: t } } : sig
}

/**
 * ¿Hay evidencia suficiente para retirar el reporte antes de tiempo? Cuentan solo los votos recientes.
 * Gravedad 1-2: 2 negativos y más negativos que positivos. Gravedad 3-4: 3 negativos y el doble que positivos.
 */
export function consenso(r: R, ahora: Date): 'solucionado' | 'incorrecto' | null {
  if (r.verificado) return null // un reporte verificado por una autoridad no se retira por votos
  const desde = ahora.getTime() - ms(CONFIG.ventanaNegativosH)
  const recientes = verifs(r).filter((x) => Date.parse(x.t) >= desde)
  const neg = recientes.filter((x) => x.v !== 'sigue')
  const pos = recientes.filter((x) => x.v === 'sigue').length
  const alto = r.grado >= 3
  const minimo = alto ? 3 : 2
  if (neg.length < minimo || neg.length <= (alto ? pos * 2 : pos)) return null
  const incorrectas = neg.filter((x) => x.v === 'incorrecta').length
  return incorrectas > neg.length / 2 ? 'incorrecto' : 'solucionado'
}

/** Estado que se muestra. "Requiere verificación" no se presenta como dato actualizado. */
export function estadoComunidad(r: R, ahora: Date): EstadoComunidad {
  if (r.resuelto) return r.resuelto.motivo === 'incorrecto' ? 'incorrecta' : 'solucionada'
  const ultimaPositiva = Date.parse(r.ultimaConfirmacion ?? r.creadoEn)
  if (Date.parse(r.venceEn) <= ahora.getTime() || ahora.getTime() - ultimaPositiva > ms(CONFIG.maxSinConfirmarH)) return 'vencida'
  const lista = verifs(r)
  const pos = lista.filter((x) => x.v === 'sigue').length + (lista.length ? 0 : r.confirman.length)
  const neg = lista.filter((x) => x.v !== 'sigue').length + (lista.length ? 0 : r.niegan.length)
  if (neg > 0 && neg >= pos) return 'cuestionada'
  if (ahora.getTime() - ultimaPositiva > ms(CONFIG.pideVerificacionH)) return 'requiere_verificacion'
  if (pos >= 1) return 'confirmada'
  return 'pendiente'
}

export const activo = (r: R, ahora: Date) => !r.oculto && !['solucionada', 'incorrecta', 'vencida'].includes(estadoComunidad(r, ahora))
