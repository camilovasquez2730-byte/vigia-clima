import { coordenadasValidas } from '../reportes/logica.js'
import type { PuntoAtencion } from './planificar.js'

const TIPOS = ['hospital', 'centro_salud', 'punto_evacuacion', 'refugio', 'asistencia', 'distribucion', 'servicio'] as const
const ESTADOS = ['abierto', 'cerrado', 'desconocido'] as const
const VERIFICACIONES = ['oficial', 'corroborada', 'ciudadana'] as const
const PELIGROS = ['inundacion', 'huaico_deslizamiento', 'lluvia_intensa', 'otro', 'todos']

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const triestado = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null)

/**
 * Registro de un punto de ayuda. Exige la fuente. Lo que no se informa queda en "no se sabe" (null):
 * nunca se rellena con un valor supuesto.
 */
export function validarPunto(e: Record<string, unknown>, id: string, ahora: Date): PuntoAtencion | string {
  const nombre = txt(e.nombre, 120)
  const fuente = txt(e.fuente, 300)
  if (!nombre) return 'Falta el nombre.'
  if (!fuente) return 'Indica la fuente del dato (de dónde sale este punto).'
  if (!(TIPOS as readonly string[]).includes(e.tipo as string)) return 'Tipo inválido.'
  if (!coordenadasValidas(e.lat, e.lon)) return 'La ubicación debe estar dentro del Perú.'
  const verificacion = (VERIFICACIONES as readonly string[]).includes(e.verificacion as string) ? (e.verificacion as PuntoAtencion['verificacion']) : 'ciudadana'
  if (verificacion === 'oficial' && !/https:\/\/\S+/.test(fuente)) return 'Un punto oficial necesita el enlace (https) del documento o aviso que lo respalda.'
  const estado = (ESTADOS as readonly string[]).includes(e.estado as string) ? (e.estado as PuntoAtencion['estado']) : 'desconocido'
  const peligros = Array.isArray(e.peligros) ? e.peligros.filter((x): x is string => typeof x === 'string' && PELIGROS.includes(x)) : []
  if ((e.tipo === 'punto_evacuacion' || e.tipo === 'refugio') && peligros.length === 0) return 'Indica para qué peligros está designado (o "todos").'
  const suministro = Array.isArray(e.suministro) ? e.suministro.filter((x): x is 'alimentos' | 'agua' => x === 'alimentos' || x === 'agua') : []
  if (e.tipo === 'distribucion' && suministro.length === 0) return 'Indica qué entrega: alimentos, agua o ambos.'
  const capacidad = typeof e.capacidad === 'number' && Number.isInteger(e.capacidad) && e.capacidad >= 0 && e.capacidad <= 100000 ? e.capacidad : null
  return {
    id, nombre, tipo: e.tipo as PuntoAtencion['tipo'], lat: e.lat as number, lon: e.lon as number, estado, fuente, verificacion,
    actualizadoEn: ahora.toISOString(),
    verificadoEn: estado === 'desconocido' ? undefined : ahora.toISOString(), // solo si alguien confirmó el estado ahora
    accesible: triestado(e.accesible), mascotas: triestado(e.mascotas), capacidad, suministro, peligros,
    atencion: e.atencion === 'emergencia' || e.atencion === 'general' ? e.atencion : null,
    servicios: Array.isArray(e.servicios) ? e.servicios.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 60)).slice(0, 10) : [],
    detalle: txt(e.detalle, 300) || undefined,
  }
}
export interface RestriccionNueva { id: string; titulo: string; lat: number; lon: number; radioM: number; fuenteUrl: string; creadoEn: string; venceEn: string }

/** Restricción oficial: exige enlace a la fuente y fecha de vencimiento (máximo 7 días; se renueva a mano). */
export function validarRestriccion(e: Record<string, unknown>, id: string, ahora: Date): RestriccionNueva | string {
  const titulo = txt(e.titulo, 160)
  const fuenteUrl = txt(e.fuenteUrl, 500)
  if (!titulo) return 'Falta el título.'
  if (!/^https:\/\/[^\s]+$/.test(fuenteUrl)) return 'Indica el enlace oficial (https) de la restricción.'
  if (!coordenadasValidas(e.lat, e.lon)) return 'La ubicación debe estar dentro del Perú.'
  const radioM = Number(e.radioM)
  if (!Number.isFinite(radioM) || radioM < 30 || radioM > 5000) return 'El radio debe estar entre 30 y 5000 metros.'
  const vence = new Date(String(e.venceEn))
  if (Number.isNaN(vence.getTime()) || vence <= ahora) return 'La fecha de vencimiento debe ser futura.'
  if (vence.getTime() - ahora.getTime() > 7 * 86400_000) return 'El vencimiento no puede pasar de 7 días.'
  return { id, titulo, lat: e.lat as number, lon: e.lon as number, radioM, fuenteUrl, creadoEn: ahora.toISOString(), venceEn: vence.toISOString() }
}
