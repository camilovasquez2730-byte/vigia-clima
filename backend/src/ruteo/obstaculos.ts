import { createHash } from 'node:crypto'
import type { Reporte } from '../reportes/logica.js'

/**
 * Qué hace el sistema con cada alerta al calcular una ruta.
 * - bloqueo: el tramo se excluye siempre. Si por eso no hay camino, se dice que no hay camino.
 * - evitar: se excluye si existe una alternativa razonable; si no, la ruta puede pasar con una advertencia.
 * - informativo: solo se muestra.
 */
export type Severidad = 'bloqueo' | 'evitar' | 'informativo'

export interface Obstaculo {
  id: string
  origen: 'reporte' | 'oficial'
  tipo: string
  grado: number
  lat: number
  lon: number
  radioM: number
  severidad: Severidad
  /** Reporte ciudadano que nadie verificó ni confirmó. Se avisa en pantalla. */
  sinVerificar: boolean
  confirman: number
  creadoEn: string
  venceEn: string
  fuenteUrl?: string
}

export const VERSION_REGLAS_RUTA = 'rutas-v1'

/** Frase para explicar el cambio de ruta. Va después de "Recorrido actualizado por". */
export const FRASE_MOTIVO: Record<string, string> = {
  via_bloqueada: 'una vía bloqueada reportada',
  calle_inundada: 'una inundación reportada',
  rio_crecido: 'un río crecido reportado',
  huaico_deslizamiento: 'un huaico o deslizamiento reportado',
  lluvia_fuerte: 'lluvia fuerte reportada',
  restriccion_oficial: 'una restricción oficial vigente',
}

type ReporteRuta = Pick<Reporte, 'id' | 'tipo' | 'grado' | 'lat' | 'lon' | 'creadoEn' | 'venceEn' | 'perfil' | 'verificado' | 'confirman'>

/**
 * Reglas de demostración, sin validar por una autoridad. Radios y gravedades son supuestos del proyecto.
 * Documentadas y versionadas (VERSION_REGLAS_RUTA). Deben revisarse con gestión del riesgo antes de uso real.
 */
export function desdeReporte(r: ReporteRuta): Obstaculo {
  let severidad: Severidad
  let radioM: number
  switch (r.tipo) {
    case 'via_bloqueada': severidad = 'bloqueo'; radioM = 50; break
    case 'huaico_deslizamiento': severidad = 'bloqueo'; radioM = 250; break
    case 'calle_inundada': severidad = r.grado >= 3 ? 'bloqueo' : 'evitar'; radioM = r.grado >= 3 ? 80 : 60; break
    case 'rio_crecido': severidad = r.grado >= 3 ? 'bloqueo' : 'evitar'; radioM = r.grado >= 3 ? 150 : 120; break
    default: severidad = r.grado >= 3 ? 'evitar' : 'informativo'; radioM = 400 // lluvia_fuerte
  }
  const respaldado = r.verificado || r.perfil === 'autoridad' || r.confirman.length >= 2
  // Una inundación o río crecido de grado 2 o más, respaldado por otras personas o por un emisor, pasa a bloqueo.
  if (severidad === 'evitar' && respaldado && r.grado >= 2 && (r.tipo === 'calle_inundada' || r.tipo === 'rio_crecido')) severidad = 'bloqueo'
  return {
    id: r.id, origen: 'reporte', tipo: r.tipo, grado: r.grado, lat: r.lat, lon: r.lon, radioM, severidad,
    sinVerificar: !r.verificado && r.perfil !== 'autoridad',
    confirman: r.confirman.length, creadoEn: r.creadoEn, venceEn: r.venceEn,
  }
}

export interface Restriccion {
  id: string; titulo: string; lat: number; lon: number; radioM: number
  fuenteUrl: string; creadoEn: string; venceEn: string
}

/** Restricción oficial registrada por un administrador con su enlace. Siempre bloquea. */
export function desdeRestriccion(x: Restriccion): Obstaculo {
  return {
    id: x.id, origen: 'oficial', tipo: 'restriccion_oficial', grado: 4, lat: x.lat, lon: x.lon,
    radioM: Math.min(Math.max(x.radioM, 30), 5000), severidad: 'bloqueo',
    sinVerificar: false, confirman: 0, creadoEn: x.creadoEn, venceEn: x.venceEn, fuenteUrl: x.fuenteUrl,
  }
}

/** Huella corta del conjunto de alertas. Cambia si una alerta aparece, desaparece, se confirma o cambia de gravedad. */
export function versionAlertas(obs: Obstaculo[]): string {
  const base = [...obs]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((o) => `${o.id}|${o.severidad}|${o.radioM}|${o.confirman}|${o.sinVerificar ? 1 : 0}`)
    .join(';')
  return createHash('sha1').update(base).digest('hex').slice(0, 12)
}
