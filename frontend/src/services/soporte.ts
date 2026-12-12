import { pedir } from './http'

export type TipoSolicitud = 'error' | 'informacion_incorrecta' | 'sugerencia' | 'contacto'
export type EstadoSolicitud = 'nuevo' | 'en_revision' | 'resuelto' | 'descartado'

export const TIPOS: { id: TipoSolicitud; titulo: string; ayuda: string }[] = [
  { id: 'error', titulo: 'Reportar un error', ayuda: 'Algo no funciona o se ve mal.' },
  { id: 'informacion_incorrecta', titulo: 'Información incorrecta', ayuda: 'Un dato del mapa, un teléfono o un lugar está mal.' },
  { id: 'sugerencia', titulo: 'Enviar una sugerencia', ayuda: 'Una idea para mejorar la aplicación.' },
  { id: 'contacto', titulo: 'Contactar a soporte', ayuda: 'Otra consulta sobre la aplicación.' },
]

export const ESTADOS: Record<EstadoSolicitud, string> = { nuevo: 'Recibida', en_revision: 'En revisión', resuelto: 'Resuelta', descartado: 'Cerrada sin cambios' }

export interface Contexto { pantalla: string; version: string; dispositivo: string; enLinea: boolean }

export interface SolicitudEnviada { codigo: string; token: string; creadoEn: string }

export const VERSION_APP = '1.3'

export function contextoActual(pantalla: string): Contexto {
  return { pantalla, version: VERSION_APP, dispositivo: `${navigator.platform || 'dispositivo'} · ${window.innerWidth}x${window.innerHeight}`, enLinea: navigator.onLine }
}

export function enviarSolicitud(d: { tipo: TipoSolicitud; asunto: string; mensaje: string; correo: string; web: string; contexto: Contexto }): Promise<SolicitudEnviada> {
  return pedir<SolicitudEnviada>('/soporte', { cuerpo: d, limiteMs: 20_000 })
}

/** Sube capturas a una solicitud ya creada. Devuelve cuántas se aceptaron y los errores que haya. */
export async function subirCapturas(codigo: string, token: string, capturas: Blob[]): Promise<{ subidas: number; errores: string[] }> {
  const { permisos } = await pedir<{ permisos: { clave: string; url: string; campos: Record<string, string> }[] }>(`/soporte/${codigo}/capturas/solicitar`, { cuerpo: { token, cantidad: capturas.length }, limiteMs: 20_000 })
  const errores: string[] = []
  const claves: string[] = []
  await Promise.all(permisos.map(async (p, i) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(p.campos)) f.append(k, v)
    f.append('file', capturas[i]) // el archivo va siempre al final
    try {
      const r = await fetch(p.url, { method: 'POST', body: f })
      if (r.ok) claves.push(p.clave); else errores.push('Una captura no se pudo subir.')
    } catch { errores.push('Una captura no se pudo subir. Revisa tu conexión.') }
  }))
  if (!claves.length) return { subidas: 0, errores }
  const r = await pedir<{ aceptadas: number }>(`/soporte/${codigo}/capturas/confirmar`, { cuerpo: { token, claves }, limiteMs: 20_000 })
  if (r.aceptadas < claves.length) errores.push('El servidor rechazó alguna captura.')
  return { subidas: r.aceptadas, errores }
}

export interface Seguimiento { codigo: string; tipo: TipoSolicitud; estado: EstadoSolicitud; creadoEn: string; actualizadoEn: string; respuesta: string | null }
export const consultarSeguimiento = (codigo: string) => pedir<Seguimiento>(`/soporte/seguimiento?codigo=${encodeURIComponent(codigo.trim().toUpperCase())}`)

// ─── Administración (requiere sesión de administrador o analista) ───

import { fetchAuthSession } from 'aws-amplify/auth'

export interface SolicitudAdmin {
  codigo: string; tipo: TipoSolicitud; asunto: string; mensaje: string; correo: string | null; estado: EstadoSolicitud
  creadoEn: string; actualizadoEn: string; respuesta?: string; capturas: string[]
  contexto: { pantalla: string; version: string; dispositivo: string; enLinea: boolean | null }
}

async function conSesion<T>(ruta: string, cuerpo?: unknown): Promise<T> {
  const token = (await fetchAuthSession()).tokens?.idToken?.toString()
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ''}${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`)
  return j as T
}

export const listarSolicitudes = () => conSesion<{ solicitudes: SolicitudAdmin[] }>('/gestion/soporte')
export const cambiarEstado = (codigo: string, estado: EstadoSolicitud, respuesta?: string) => conSesion<{ ok: true }>(`/gestion/soporte/${codigo}/estado`, { estado, respuesta })
