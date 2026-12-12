/**
 * Cliente de la API backend (API Gateway)
 */
import { fetchAuthSession } from 'aws-amplify/auth'

const BASE = import.meta.env.VITE_API_URL ?? ''

async function getToken(): Promise<string | undefined> {
  try {
    const session = await fetchAuthSession()
    return session.tokens?.idToken?.toString()
  } catch {
    return undefined
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  // Tiempo límite: ninguna consulta queda esperando para siempre
  const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(15_000), ...options, headers })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`API ${res.status}: ${body}`)
  }
  return res.json()
}

// ─── Reportes y boletines ────────────────────────────────────

import type { BoletinApi } from '../types/boletin'
import type { Grado, ReporteApi, TipoReporte } from '../types/reporte'

export async function listarReportes(conSesion: boolean) {
  return request<{ reportes: ReporteApi[] }>(conSesion ? '/usuario/reportes' : '/reportes')
}

export function crearReporte(tipo: TipoReporte, grado: Grado, lat: number, lon: number) {
  return request<{ reporte: ReporteApi; duplicado: boolean }>('/usuario/reportes', {
    method: 'POST',
    body: JSON.stringify({ tipo, grado, lat, lon }),
  })
}

export type RespuestaVerificacion = 'sigue' | 'ya_no' | 'incorrecta'
/** Verificación comunitaria con la lectura del GPS (el servidor comprueba distancia, precisión y antigüedad). */
export async function verificarReporte(id: string, respuesta: RespuestaVerificacion, gps: { lat: number; lon: number; precision: number; t: number }) {
  const token = await getToken()
  const res = await fetch(`${BASE}/usuario/reportes/${id}/verificar`, {
    method: 'POST', signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ respuesta, ...gps }),
  })
  const j = (await res.json().catch(() => ({}))) as { error?: string; reporte?: ReporteApi; extendido?: boolean; retirado?: boolean }
  if (!res.ok) throw new Error(j.error ?? 'No pudimos registrar tu verificación.')
  return j as { reporte: ReporteApi; extendido: boolean; retirado: boolean }
}
/** Llamada con la sesión de la persona (para acciones protegidas fuera de /usuario). */
export async function conSesion<T>(ruta: string, cuerpo: unknown): Promise<T> {
  const token = await getToken()
  const res = await fetch(`${BASE}${ruta}`, { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(cuerpo) })
  const j = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new Error(j.error ?? 'No pudimos completar la acción.')
  return j as T
}

export function moderarReporte(id: string, accion: 'verificar' | 'ocultar') {
  return request<{ reporte: ReporteApi }>(`/usuario/reportes/${id}/moderar`, { method: 'POST', body: JSON.stringify({ accion }) })
}

export function boletinesPublicos() {
  return request<{ boletines: BoletinApi[] }>('/boletines')
}

export function boletinPublico(codigo: string) {
  return request<BoletinApi>(`/boletines/${codigo}`)
}

export function boletinesGestion() {
  return request<{ boletines: BoletinApi[]; rol: string }>('/gestion/boletines')
}

export function generarBoletin(ubigeo: string) {
  return request<BoletinApi>('/gestion/generar', { method: 'POST', body: JSON.stringify({ ubigeo }) })
}

export function accionBoletin(codigo: string, accion: string) {
  return request<BoletinApi>(`/gestion/boletines/${codigo}/accion`, {
    method: 'POST',
    body: JSON.stringify({ accion }),
  })
}

// ─── Directorio y envíos de correo (administrador) ───────────

export interface DestinatarioApi {
  id: string
  institucion: string
  cargo: string
  correo: string
  correoVerificado: boolean
  ubigeos: string[]
  niveles: string[]
  activo: boolean
  esPrueba: boolean
}

export interface EnvioApi {
  estado: 'en_cola' | 'enviando' | 'aceptado_ses' | 'entregado' | 'rebote' | 'queja' | 'error'
  version: number
  modo: string
  actualizadoEn: string
  detalle?: string
  correo: string
}

export const listarDestinatarios = () => request<{ destinatarios: DestinatarioApi[] }>('/gestion/destinatarios')

export const crearDestinatario = (d: Omit<DestinatarioApi, 'id' | 'correoVerificado' | 'activo'>) =>
  request<DestinatarioApi>('/gestion/destinatarios', { method: 'POST', body: JSON.stringify(d) })

export const accionDestinatario = (id: string, accion: 'verificar' | 'desactivar' | 'activar') =>
  request<{ ok: boolean }>(`/gestion/destinatarios/${id}/${accion}`, { method: 'POST', body: '{}' })

export const enviarBoletin = (codigo: string, modo: 'prueba' | 'operativo') =>
  request<{ encolados: number; yaEnviados: number; sinDestinatario: boolean }>(`/gestion/boletines/${codigo}/enviar`, {
    method: 'POST',
    body: JSON.stringify({ modo }),
  })

export const enviosDeBoletin = (codigo: string) => request<{ envios: EnvioApi[] }>(`/gestion/boletines/${codigo}/envios`)
