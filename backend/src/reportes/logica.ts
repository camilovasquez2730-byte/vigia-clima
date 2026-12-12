/**
 * Reglas de los reportes ciudadanos ("Waze del clima").
 * Un reporte es una observación SIN VERIFICAR. Nunca cambia el nivel de peligro
 * ni se presenta como aviso oficial.
 */

import { CONFIG, estadoComunidad } from './verificacion.js'

export const TIPOS = ['lluvia_fuerte', 'calle_inundada', 'rio_crecido', 'huaico_deslizamiento', 'via_bloqueada'] as const
export type TipoReporte = (typeof TIPOS)[number]

export type Perfil = 'ciudadano' | 'autoridad'

/** Grado de gravedad según QUIEN REPORTA (1 leve a 4 muy alto). No es el nivel de la plataforma ni un aviso oficial. */
export const GRADOS = [1, 2, 3, 4] as const
export type Grado = (typeof GRADOS)[number]
export const esGrado = (g: unknown): g is Grado => typeof g === 'number' && (GRADOS as readonly number[]).includes(g)

export interface Reporte {
  id: string
  tipo: TipoReporte
  grado: Grado
  lat: number
  lon: number
  creadoEn: string // ISO UTC
  venceEn: string // ISO UTC
  /** Identificador interno de quien reportó. No se muestra a otras personas. */
  usuario: string
  perfil: Perfil
  confirman: string[] // ids de usuario
  niegan: string[]
  /** Claves de las fotos (ya revisadas) guardadas en S3. */
  fotos?: string[]
  verificado: boolean
  oculto: boolean
}

export const DURACION_H = 3
export const MAXIMO_H = 6
export const MAX_REPORTES_POR_HORA = 5
export const RADIO_DUPLICADO_M = 150

/** Caja aproximada del territorio peruano. Rechaza coordenadas fuera del país. */
const CAJA = { latMin: -18.5, latMax: 0.1, lonMin: -81.5, lonMax: -68.5 }

export function coordenadasValidas(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === 'number' && typeof lon === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= CAJA.latMin && lat <= CAJA.latMax && lon >= CAJA.lonMin && lon <= CAJA.lonMax
  )
}

export function esTipo(t: unknown): t is TipoReporte {
  return typeof t === 'string' && (TIPOS as readonly string[]).includes(t)
}

export function distanciaMetros(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371000
  const rad = (g: number) => (g * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/**
 * Un reporte se ve si no venció, no fue ocultado, la comunidad no lo dio por resuelto y tuvo una confirmación
 * reciente (ver verificacion.ts). Las rutas usan esta misma regla.
 */
export function estaVigente(r: Reporte, ahora: Date): boolean {
  if (r.oculto) return false
  if (new Date(r.venceEn) <= ahora) return false
  const x = r as Reporte & { resuelto?: unknown; verificaciones?: unknown[]; ultimaConfirmacion?: string }
  if (x.resuelto) return false
  if (ahora.getTime() - Date.parse(x.ultimaConfirmacion ?? r.creadoEn) > CONFIG.maxSinConfirmarH * 3600_000) return false
  // reportes antiguos, anteriores a la verificación con GPS
  if (!x.verificaciones && !r.verificado && r.niegan.length >= 3 && r.niegan.length > r.confirman.length) return false
  return true
}

/** ¿Ya hay un reporte igual muy cerca? Entonces el nuevo cuenta como confirmación. */
export function buscarDuplicado(nuevo: { tipo: TipoReporte; lat: number; lon: number }, existentes: Reporte[], ahora: Date): Reporte | null {
  return existentes.find((r) => estaVigente(r, ahora) && r.tipo === nuevo.tipo && distanciaMetros(r, nuevo) <= RADIO_DUPLICADO_M) ?? null
}

/** Límite por persona para frenar falsas alarmas. */
export function superaLimite(usuario: string, existentes: Reporte[], ahora: Date): boolean {
  const desde = ahora.getTime() - 3600_000
  return existentes.filter((r) => r.usuario === usuario && new Date(r.creadoEn).getTime() >= desde).length >= MAX_REPORTES_POR_HORA
}

export function nuevoVencimiento(creadoEn: string): string {
  return new Date(new Date(creadoEn).getTime() + DURACION_H * 3600_000).toISOString()
}

/**
 * Registra un voto. Cada persona vota una sola vez (el último voto reemplaza al anterior).
 * Quien reportó no puede votar su propio reporte. Una confirmación alarga la vida
 * del reporte 1 hora, con tope de MAXIMO_H desde su creación.
 */
export function votar(r: Reporte, usuario: string, voto: 'confirma' | 'niega', ahora: Date): Reporte {
  if (r.usuario === usuario) return r
  const confirman = r.confirman.filter((u) => u !== usuario)
  const niegan = r.niegan.filter((u) => u !== usuario)
  // Este voto no prueba presencia (por ejemplo, un reporte duplicado hecho desde un punto elegido a mano):
  // se cuenta, pero no alarga la vigencia. Solo la verificación con GPS suma 3 horas (verificacion.ts).
  void ahora
  if (voto === 'confirma') confirman.push(usuario)
  else niegan.push(usuario)
  return { ...r, confirman, niegan }
}

/** Lo que se envía al navegador: sin identificadores de personas. */
export function publico(r: Reporte, miUsuario?: string) {
  return {
    id: r.id,
    tipo: r.tipo,
    grado: r.grado ?? 1,
    lat: Math.round(r.lat * 10000) / 10000, // ~11 m: suficiente para el mapa
    lon: Math.round(r.lon * 10000) / 10000,
    creadoEn: r.creadoEn,
    venceEn: r.venceEn,
    perfil: r.perfil,
    verificado: r.verificado,
    fotos: (r.fotos ?? []).length, // solo la cantidad; las direcciones se piden aparte y duran poco
    confirman: r.confirman.length,
    niegan: r.niegan.length,
    esMio: miUsuario !== undefined && r.usuario === miUsuario,
    yoVote: miUsuario ? (r.confirman.includes(miUsuario) ? 'confirma' : r.niegan.includes(miUsuario) ? 'niega' : null) : null,
    ...comunidad(r, miUsuario),
  }
}

/** Resumen de la validación comunitaria para la pantalla (sin datos de quién votó). */
function comunidad(r: Reporte, miUsuario?: string) {
  const x = r as Reporte & { verificaciones?: { u: string; v: string; t: string }[]; ultimaVerificacion?: string; ultimaConfirmacion?: string }
  const v = x.verificaciones ?? []
  return {
    estado: estadoComunidad(r as Parameters<typeof estadoComunidad>[0], new Date()),
    siguen: v.filter((y) => y.v === 'sigue').length + (v.length ? 0 : r.confirman.length),
    yaNo: v.filter((y) => y.v === 'ya_no').length,
    incorrectas: v.filter((y) => y.v === 'incorrecta').length,
    ultimaVerificacion: x.ultimaVerificacion ?? null,
    ultimaConfirmacion: x.ultimaConfirmacion ?? null,
    yoVerifique: miUsuario ? (v.find((y) => y.u === miUsuario)?.v ?? (r.confirman.includes(miUsuario) ? 'sigue' : r.niegan.includes(miUsuario) ? 'ya_no' : null)) : null,
    radioVerificacionM: CONFIG.radioPorTipo[r.tipo] ?? CONFIG.radioM,
  }
}
