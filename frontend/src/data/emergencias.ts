/**
 * Números de emergencia del Estado peruano. Se guardan dentro de la aplicación, así se pueden consultar sin internet.
 * Fuente: Presidencia del Consejo de Ministros, "Teléfonos de emergencia" (gob.pe). Última actualización de la fuente: 14 de enero de 2024.
 * Si una institución cambia un número, hay que actualizar este archivo con la fuente oficial.
 */
import type { NombreIcono } from '../ui/iconos'

export const FUENTE_EMERGENCIAS = {
  nombre: 'Presidencia del Consejo de Ministros, gob.pe',
  url: 'https://www.gob.pe/547-telefonos-de-emergencia',
  actualizada: '14 de enero de 2024',
} as const

export interface Servicio { id: string; nombre: string; numero: string; detalle: string; icono: NombreIcono }

export const SERVICIOS_NACIONALES: Servicio[] = [
  { id: 'pnp', nombre: 'Policía Nacional del Perú', numero: '105', detalle: 'Central policial', icono: 'escudo' },
  { id: 'samu', nombre: 'SAMU, emergencias médicas', numero: '106', detalle: 'Atención médica móvil de urgencia', icono: 'salud' },
  { id: 'bomberos', nombre: 'Bomberos', numero: '116', detalle: 'Incendios, rescates y emergencias', icono: 'fuego' },
  { id: 'defensa-civil', nombre: 'Defensa Civil', numero: '115', detalle: 'Desastres y gestión del riesgo', icono: 'megafono' },
  { id: 'carreteras', nombre: 'Policía de Carreteras', numero: '110', detalle: 'Emergencias en carreteras', icono: 'auto' },
]

/** Regiones donde la fuente oficial indica que funciona el SAMU 106. */
const SAMU_REGIONES = ['amazonas', 'ancash', 'ayacucho', 'huancavelica', 'huanuco', 'junin', 'la libertad', 'loreto', 'madre de dios', 'piura', 'lima', 'tacna', 'tumbes', 'ucayali', 'lambayeque', 'pasco']

export const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

/** 'si' = figura en la lista oficial; 'no_figura' = otra región; 'desconocido' = no sabemos la región. */
export function samuCubre(departamento?: string | null): 'si' | 'no_figura' | 'desconocido' {
  if (!departamento) return 'desconocido'
  return SAMU_REGIONES.includes(sinTildes(departamento)) ? 'si' : 'no_figura'
}

/** Serenazgo de distritos de Lima y Callao, tal como publica la misma fuente oficial. Otros distritos: ver el registro del servidor. */
export const SERENAZGO_LIMA: Record<string, string[]> = {
  'ate vitarte': ['014941210'], barranco: ['012470366'], bellavista: ['014535109'], brena: ['014239492'], 'carmen de la legua': ['014643747'],
  'cercado callao': ['014299520'], chaclacayo: ['013582415'], chorrillos: ['012517001'], 'jesus maria': ['014611070'], 'la victoria': ['014313000'],
  'la molina': ['013134455'], 'la perla': ['014205604'], 'la punta': ['014534979'], 'lima cercado': ['013185050'], 'cercado de lima': ['013185050'],
  lince: ['014716389', '012658783'], 'los olivos': ['016138210', '016138270', '016138280', '016138290'],
  miraflores: ['016177281', '016177578', '016177532'], 'pueblo libre': ['013193160'], rimac: ['015004040', '015004044'], 'santa anita': ['013630396'],
  'san borja': ['016311000'], 'san isidro': ['013190450'], 'san martin de porres': ['017146000'], 'san miguel': ['013133003'],
  'santiago de surco': ['014115555'], surquillo: ['014481680'],
}

/** Serenazgo publicado en la fuente oficial para un distrito de Lima o Callao. */
export function serenazgoLima(departamento: string | null | undefined, candidatos: string[]): string[] | null {
  const d = sinTildes(departamento ?? '')
  if (d !== 'lima' && d !== 'callao' && d !== 'lima metropolitana') return null
  for (const c of candidatos) { const r = SERENAZGO_LIMA[sinTildes(c)]; if (r) return r }
  return null
}

/** "014941210" -> "01 494 1210" (solo para mostrar; la llamada usa el número tal como se publica). */
export const verTelefono = (n: string) => (/^01\d{7}$/.test(n) ? `01 ${n.slice(2, 5)} ${n.slice(5)}` : n)
