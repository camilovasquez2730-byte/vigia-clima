import { distanciaM, type Punto } from '../ruteo/geo.js'
import type { Obstaculo } from '../ruteo/obstaculos.js'
import type { ModoViaje } from '../ruteo/proveedor.js'
import type { PuntoAtencion } from '../ruteo/planificar.js'

export const NECESIDADES = ['atencion_medica', 'alimentos_agua', 'evacuacion', 'refugio', 'asistencia_rescate', 'servicios_esenciales'] as const
export type Necesidad = (typeof NECESIDADES)[number]
export type Peligro = 'inundacion' | 'huaico_deslizamiento' | 'lluvia_intensa' | 'otro'

export const NOMBRE_NECESIDAD: Record<Necesidad, string> = {
  atencion_medica: 'puntos de atención médica',
  alimentos_agua: 'puntos de alimentos y agua',
  evacuacion: 'puntos de evacuación',
  refugio: 'refugios temporales',
  asistencia_rescate: 'puntos de asistencia y rescate',
  servicios_esenciales: 'puntos de servicios esenciales',
}

/** Una categoría por tipo de punto. Un punto de reunión nunca se mezcla con un albergue. */
export function categoriaDe(p: PuntoAtencion): Necesidad {
  switch (p.tipo) {
    case 'hospital': case 'centro_salud': return 'atencion_medica'
    case 'punto_evacuacion': return 'evacuacion'
    case 'refugio': return 'refugio'
    case 'asistencia': return 'asistencia_rescate'
    case 'distribucion': return 'alimentos_agua'
    default: return 'servicios_esenciales'
  }
}

export interface Filtros {
  necesidad: Necesidad
  extras?: Necesidad[]
  modo: ModoViaje
  radioKm: number
  accesible?: boolean
  grupo?: number
  peligro?: Peligro
  atencion?: 'emergencia' | 'general'
  suministro?: 'alimentos' | 'agua' | 'ambos'
  mascotas?: boolean
}

export interface Candidato { punto: PuntoAtencion; categoria: Necesidad; avisos: string[]; rectaM: number }
export type Descartes = Record<'cerrado' | 'lejos' | 'sin_peligro' | 'accesibilidad' | 'capacidad' | 'mascotas' | 'suministro' | 'sin_distribucion', number>

const vacio = (): Descartes => ({ cerrado: 0, lejos: 0, sin_peligro: 0, accesibilidad: 0, capacidad: 0, mascotas: 0, suministro: 0, sin_distribucion: 0 })

/** Radio de búsqueda inicial según cómo se mueve la persona. */
export const radioInicialKm = (modo: ModoViaje) => (modo === 'vehiculo' ? 25 : 5)
export const RADIO_MAXIMO_KM = 80

/**
 * Deja solo los puntos pertinentes a la necesidad. Lo que no se sabe NO se supone:
 * se incluye con un aviso, o se excluye cuando la regla exige evidencia.
 */
export function filtrar(puntos: PuntoAtencion[], origen: Punto, f: Filtros): { candidatos: Candidato[]; descartes: Descartes; totalCategoria: number } {
  const categorias = new Set<Necesidad>([f.necesidad, ...(f.extras ?? [])])
  const descartes = vacio()
  const candidatos: Candidato[] = []
  let totalCategoria = 0

  for (const p of puntos) {
    const categoria = categoriaDe(p)
    if (!categorias.has(categoria)) continue
    totalCategoria++
    const avisos: string[] = []
    const rectaM = distanciaM(origen, p)

    if (p.estado === 'cerrado') { descartes.cerrado++; continue }
    if (rectaM > f.radioKm * 1000) { descartes.lejos++; continue }

    // Evacuación y refugio: solo si hay evidencia aplicable al peligro actual
    if (categoria === 'evacuacion' || categoria === 'refugio') {
      const designado = (p.peligros ?? []).some((x) => x === 'todos' || x === f.peligro)
      if (!designado) { descartes.sin_peligro++; continue }
    }

    // Alimentos y agua: solo distribución activa confirmada
    if (categoria === 'alimentos_agua') {
      if (p.estado !== 'abierto') { descartes.sin_distribucion++; continue }
      const tiene = p.suministro ?? []
      const pide = f.suministro
      if (pide === 'ambos' ? !(tiene.includes('alimentos') && tiene.includes('agua')) : pide && !tiene.includes(pide)) { descartes.suministro++; continue }
    }

    // Accesibilidad: lo que se sabe que NO sirve se descarta; lo desconocido se avisa
    if (f.accesible) {
      if (p.accesible === false) { descartes.accesibilidad++; continue }
      if (p.accesible !== true) avisos.push('Accesibilidad sin confirmar.')
    }

    if (categoria === 'refugio') {
      if (f.mascotas) {
        if (p.mascotas === false) { descartes.mascotas++; continue }
        if (p.mascotas !== true) avisos.push('No se sabe si admite mascotas.')
      }
      if (f.grupo && f.grupo > 0) {
        if (typeof p.capacidad === 'number' && p.capacidad < f.grupo) { descartes.capacidad++; continue }
        if (typeof p.capacidad !== 'number') avisos.push('Capacidad sin confirmar.')
      }
    }

    if (categoria === 'atencion_medica') {
      if (f.atencion === 'emergencia') {
        if (p.atencion === 'general') { descartes.sin_peligro += 0; continue }
        if (p.atencion !== 'emergencia') {
          if (p.tipo !== 'hospital') continue // un centro de salud sin dato de emergencia no se ofrece como urgencias
          avisos.push('Servicio de emergencia sin confirmar. Llama antes si puedes.')
        }
      }
    }

    if (p.estado === 'desconocido') avisos.push('No se confirmó que esté operando hoy.')
    candidatos.push({ punto: p, categoria, avisos, rectaM })
  }
  return { candidatos: candidatos.sort((a, b) => a.rectaM - b.rectaM), descartes, totalCategoria }
}

const PESO_VERIFICACION = { oficial: 0, corroborada: 120, ciudadana: 600 } as const

/**
 * Menor puntaje = más idóneo. Se parte del tiempo REAL por calles y se suma lo que resta confianza.
 * Nunca se ordena solo por distancia en línea recta.
 */
export function puntuar(c: Candidato, duracionS: number, f: Filtros): { puntaje: number; razones: string[] } {
  const razones: string[] = []
  let p = duracionS
  const v = c.punto.verificacion ?? 'ciudadana'
  p += PESO_VERIFICACION[v]
  if (c.punto.estado === 'desconocido') p += 300
  if (f.accesible) {
    if (c.punto.accesible === true) razones.push('Accesibilidad confirmada.')
    else p += 400
  }
  if (c.categoria === 'atencion_medica' && f.atencion === 'emergencia' && c.punto.atencion === 'emergencia') { p -= 300; razones.push('Emergencia confirmada.') }
  // Un hospital cuenta con más servicios que un consultorio: se prefiere salvo que quede mucho más lejos.
  if (c.punto.tipo === 'hospital') { p -= 240; razones.push('Hospital.') }
  if (v === 'oficial') razones.push('Información oficial.')
  return { puntaje: Math.max(0, p), razones }
}

/** Sugiere el peligro activo a partir de las alertas vigentes cerca de la persona. La persona puede corregirlo. */
export function peligroCercano(origen: Punto, obstaculos: Obstaculo[], radioKm = 15): Peligro | null {
  const orden: Peligro[] = ['huaico_deslizamiento', 'inundacion', 'lluvia_intensa']
  const hallados = new Set<Peligro>()
  for (const o of obstaculos) {
    if (distanciaM(origen, o) > radioKm * 1000) continue
    if (o.tipo === 'huaico_deslizamiento') hallados.add('huaico_deslizamiento')
    else if (o.tipo === 'calle_inundada' || o.tipo === 'rio_crecido') hallados.add('inundacion')
    else if (o.tipo === 'lluvia_fuerte') hallados.add('lluvia_intensa')
  }
  return orden.find((x) => hallados.has(x)) ?? null
}

/** Explica con palabras simples qué limita la búsqueda y qué se puede cambiar. */
export function explicarLimitantes(d: Descartes, totalCategoria: number, f: Filtros, sinRecorrido: number): string[] {
  const n = NOMBRE_NECESIDAD[f.necesidad]
  const m: string[] = []
  if (totalCategoria === 0) {
    m.push(`Todavía no hay ${n} registrados en la plataforma. No inventamos lugares: cuando una autoridad los registre, aparecerán aquí.`)
    return m
  }
  if (d.lejos) m.push(`${d.lejos} ${d.lejos === 1 ? 'lugar queda' : 'lugares quedan'} a más de ${f.radioKm} km. Puedes ampliar la búsqueda.`)
  if (d.sin_peligro) m.push(`${d.sin_peligro} ${d.sin_peligro === 1 ? 'lugar no está designado' : 'lugares no están designados'} para este peligro. Revisa si el peligro elegido es el correcto.`)
  if (d.accesibilidad) m.push(`${d.accesibilidad} ${d.accesibilidad === 1 ? 'lugar no tiene' : 'lugares no tienen'} acceso sin escaleras. Quita el filtro de accesibilidad para verlos.`)
  if (d.capacidad) m.push(`${d.capacidad} ${d.capacidad === 1 ? 'refugio tiene' : 'refugios tienen'} menos capacidad que tu grupo.`)
  if (d.mascotas) m.push(`${d.mascotas} ${d.mascotas === 1 ? 'refugio no admite' : 'refugios no admiten'} mascotas.`)
  if (d.suministro) m.push(`${d.suministro} ${d.suministro === 1 ? 'punto no entrega' : 'puntos no entregan'} lo que elegiste.`)
  if (d.sin_distribucion) m.push(`${d.sin_distribucion} ${d.sin_distribucion === 1 ? 'punto no tiene' : 'puntos no tienen'} distribución activa confirmada.`)
  if (d.cerrado) m.push(`${d.cerrado} ${d.cerrado === 1 ? 'lugar figura' : 'lugares figuran'} como cerrado${d.cerrado === 1 ? '' : 's'}.`)
  if (sinRecorrido) m.push(`${sinRecorrido} ${sinRecorrido === 1 ? 'lugar no tiene' : 'lugares no tienen'} un recorrido transitable con las alertas vigentes.`)
  return m
}
