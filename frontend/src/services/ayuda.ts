import { pedir } from './http'
import type { ContextoApi } from './ruta'

export type Necesidad = 'atencion_medica' | 'alimentos_agua' | 'evacuacion' | 'refugio' | 'asistencia_rescate' | 'servicios_esenciales'
export type Modo = 'vehiculo' | 'a_pie' | 'silla_ruedas'
export type Peligro = 'inundacion' | 'huaico_deslizamiento' | 'lluvia_intensa' | 'otro'
export type Verificacion = 'oficial' | 'corroborada' | 'ciudadana'

export interface FiltrosAyuda {
  origen: { lat: number; lon: number }
  necesidad: Necesidad
  extras?: Necesidad[]
  modo: Modo
  radioKm?: number
  accesible?: boolean
  grupo?: number
  peligro?: Peligro
  atencion?: 'emergencia' | 'general'
  suministro?: 'alimentos' | 'agua' | 'ambos'
  mascotas?: boolean
}

export interface ResultadoAyuda {
  id: string
  nombre: string
  tipo: string
  categoria: Necesidad
  lat: number
  lon: number
  estado: 'abierto' | 'cerrado' | 'desconocido'
  verificacion: Verificacion
  verificadoEn: string | null
  fuente: string
  accesible: boolean | null
  capacidad: number | null
  mascotas: boolean | null
  suministro: string[]
  atencion: 'emergencia' | 'general' | null
  servicios: string[]
  detalle: string | null
  distanciaM: number
  duracionS: number
  avisos: string[]
  razones: string[]
  trayecto: { cruzadas: number; advertencias: string[]; alertasCerca: number } | null
}

export interface RespuestaAyuda {
  resultados: ResultadoAyuda[]
  limitantes: string[]
  peligro: { sugerido: Peligro | null; usado: Peligro | null }
  radioKm: number
  puedeAmpliar: boolean
  modo: Modo
  contexto: ContextoApi
}

export const buscarAyuda = (f: FiltrosAyuda, señal?: AbortSignal) => pedir<RespuestaAyuda>('/ayuda/buscar', { cuerpo: f, limiteMs: 28_000, señal })
