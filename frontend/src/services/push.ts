import { pedir } from './http'
import { conSesion } from './api'
import { borrarSuscripcion, claveVapid, guardarSuscripcion } from './oficiales'
import type { LugarGuardado } from '../hooks/useLugares'
import { esIOS, esStandalone } from '../utils/plataforma'

export const TIPOS_AVISO = [
  { id: 'oficiales', texto: 'Boletines oficiales de las autoridades (INDECI)' },
  { id: 'meteorologicas', texto: 'Alertas meteorológicas (SENAMHI)' },
  { id: 'lluvia', texto: 'Precipitaciones intensas' },
  { id: 'inundacion', texto: 'Inundaciones y quebradas' },
  { id: 'caudal', texto: 'Incremento del caudal de ríos (PHISIS)' },
  { id: 'reportes', texto: 'Reportes de personas cerca (sin verificar)' },
  { id: 'ruta', texto: 'Incidentes sobre mi recorrido activo' },
  { id: 'actualizaciones', texto: 'Cambios importantes en alertas que ya recibí' },
  { id: 'cancelaciones', texto: 'Cancelación o fin de alertas oficiales' },
] as const
export type TipoAviso = (typeof TIPOS_AVISO)[number]['id']

const CLAVE_PREFS = 'vigia:push'
export interface PrefsPush { nivelMin: 2 | 3 | 4; region: boolean; tipos: TipoAviso[]; cerca: boolean; radioKm: 2 | 5 | 10 | 25 }
const POR_DEFECTO: PrefsPush = { nivelMin: 2, region: false, tipos: TIPOS_AVISO.map((t) => t.id), cerca: false, radioKm: 5 }

export const prefsPush = (): PrefsPush => {
  try { const p = JSON.parse(localStorage.getItem(CLAVE_PREFS) ?? 'null') as Partial<PrefsPush> | null; if (p) return { ...POR_DEFECTO, ...p } } catch { /* sin preferencias */ }
  return POR_DEFECTO
}
export const guardarPrefs = (p: PrefsPush) => { try { localStorage.setItem(CLAVE_PREFS, JSON.stringify(p)) } catch { /* sin almacenamiento */ } }

/** Estado real, tal como lo informan el navegador y el servidor. Nada se da por activado sin comprobarlo. */
export type EstadoNotif = 'activadas' | 'desactivadas' | 'pendiente' | 'denegado' | 'no_compatible' | 'no_instalada' | 'solo_publicada'
export interface InfoPush { estado: EstadoNotif; endpoint: string | null; registradaEnServidor: boolean }

export async function estadoPush(): Promise<InfoPush> {
  const sinNada = { endpoint: null, registradaEnServidor: false }
  // En iPhone, las notificaciones web solo existen en la app instalada en la pantalla de inicio (iOS 16.4 o posterior)
  if (esIOS() && !esStandalone()) return { estado: 'no_instalada', ...sinNada }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { estado: 'no_compatible', ...sinNada }
  if (!import.meta.env.PROD) return { estado: 'solo_publicada', ...sinNada }
  if (Notification.permission === 'denied') return { estado: 'denegado', ...sinNada }
  if (Notification.permission === 'default') return { estado: 'pendiente', ...sinNada }
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return { estado: 'desactivadas', ...sinNada }
  const r = await pedir<{ registrada: boolean }>('/oficiales/suscripciones/estado', { cuerpo: { endpoint: sub.endpoint } }).catch(() => ({ registrada: false }))
  return { estado: r.registrada ? 'activadas' : 'desactivadas', endpoint: sub.endpoint, registradaEnServidor: r.registrada }
}

const aBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export interface Contexto { lugares: LugarGuardado[]; prefs: PrefsPush; ubicacion: { lat: number; lon: number } | null; rutaId: string | null }

function cuerpo(sub: PushSubscription, c: Contexto) {
  return {
    suscripcion: sub.toJSON(), lugares: c.lugares.map((l) => ({ etiqueta: l.etiqueta, ubigeo: l.ubigeo })),
    nivelMin: c.prefs.nivelMin, region: c.prefs.region, tipos: c.prefs.tipos,
    // la ubicación se redondea a ~1 km antes de salir del dispositivo
    ...(c.prefs.cerca && c.ubicacion ? { cerca: { lat: Math.round(c.ubicacion.lat * 100) / 100, lon: Math.round(c.ubicacion.lon * 100) / 100, radioKm: c.prefs.radioKm } } : {}),
    ...(c.rutaId ? { ruta: { id: c.rutaId } } : {}),
  }
}

/** Pide el permiso del sistema (solo desde un toque de la persona), crea la suscripción y la registra en el servidor. */
export async function activarPush(c: Contexto): Promise<'ok' | 'denegado' | 'sin_lugares' | 'no_instalada'> {
  if (esIOS() && !esStandalone()) return 'no_instalada'
  if (!c.lugares.length && !(c.prefs.cerca && c.ubicacion)) return 'sin_lugares'
  const permiso = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permiso !== 'granted') return 'denegado'
  const reg = await navigator.serviceWorker.ready
  const { publica } = await claveVapid()
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(publica) }))
  await guardarSuscripcion(cuerpo(sub, c))
  guardarPrefs(c.prefs)
  return 'ok'
}

/** Si ya hay suscripción, vuelve a enviar lugares, tipos, ubicación y recorrido. */
export async function sincronizarPush(c: Contexto): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub || Notification.permission !== 'granted') return false
  if (!c.lugares.length && !(c.prefs.cerca && c.ubicacion)) return false
  await guardarSuscripcion(cuerpo(sub, c))
  guardarPrefs(c.prefs)
  return true
}

export async function desactivarPush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await borrarSuscripcion(sub.endpoint).catch(() => undefined)
  await sub.unsubscribe()
}

/** Pide al servidor una notificación de prueba para este dispositivo. */
export async function probarPush(endpoint: string): Promise<string> {
  const r = await conSesion<{ mensaje: string }>('/oficiales/push/prueba', { endpoint }) // exige sesión iniciada
  return r.mensaje
}
