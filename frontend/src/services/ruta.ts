import { pedir } from './http'

export interface ObstaculoApi {
  id: string
  origen: 'reporte' | 'oficial'
  tipo: string
  grado: number
  lat: number
  lon: number
  radioM: number
  severidad: 'bloqueo' | 'evitar' | 'informativo'
  sinVerificar: boolean
  confirman: number
  fuenteUrl?: string
}

export interface ContextoApi {
  calculadoEn: string
  versionAlertas: string
  versionReglas: string
  fuenteRed: { proveedor: string; motor: string; datosDe?: string; licencia: string }
}

export interface DestinoApi {
  id: string
  nombre: string
  tipo: string
  lat: number
  lon: number
  estado: 'abierto' | 'cerrado' | 'desconocido'
  fuente: string
}

export interface PasoApi { instruccion: string; calle: string; distanciaM: number; duracionS: number; desde: number }

export interface AlternativaApi { indice: number; geometria: [number, number][]; distanciaM: number; duracionS: number; razon: string; cruzadas: number }

export type ModoApi = 'vehiculo' | 'a_pie' | 'silla_ruedas'

export interface RutaOk {
  estado: 'ok'
  id: string
  contexto: ContextoApi
  destino: DestinoApi
  modo: ModoApi
  razon: string
  alternativas: AlternativaApi[]
  distanciaM: number
  duracionS: number
  geometria: [number, number][]
  pasos: PasoApi[]
  advertencias: string[]
  cruzados: ObstaculoApi[]
  cercanos: ObstaculoApi[]
  restriccionesAplicadas: ObstaculoApi[]
}

export interface RutaSinAlternativa {
  estado: 'sin_alternativa'
  id: string
  motivo: string
  contexto: ContextoApi
  bloqueosCercanos: ObstaculoApi[]
}

export type RespuestaRuta = RutaOk | RutaSinAlternativa

export type RespuestaReevaluar =
  | { cambio: 'sin_cambios'; versionAlertas: string; comprobadoEn: string }
  | ({ cambio: 'nueva' | 'sin_alternativa'; motivo: string } & RespuestaRuta)

export const calcularRuta = (origen: { lat: number; lon: number }, opciones: { destinoId?: string; modo?: string } = {}) =>
  pedir<RespuestaRuta>('/ruta/calcular', { cuerpo: { origen, ...opciones }, limiteMs: 28_000 })

export const reevaluarRuta = (rutaId: string, posicion?: { lat: number; lon: number }) =>
  pedir<RespuestaReevaluar>('/ruta/reevaluar', { cuerpo: { rutaId, ...(posicion ? { posicion } : {}) }, limiteMs: 28_000 })

export const elegirAlternativa = (rutaId: string, indice: number) =>
  pedir<{ id: string; geometria: [number, number][]; distanciaM: number; duracionS: number; pasos: PasoApi[]; razon: string }>('/ruta/elegir', { cuerpo: { rutaId, indice } })

/** Distancia en metros entre dos puntos. */
export function distanciaM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371000
  const r = (g: number) => (g * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Distancia mínima de un punto a una línea (proyección local, válida en distancias cortas). */
export function distanciaALineaM(p: { lat: number; lon: number }, linea: [number, number][]): number {
  const k = Math.cos((p.lat * Math.PI) / 180)
  const R = 6371000
  const x = (lon: number) => ((lon * Math.PI) / 180) * R * k
  const y = (lat: number) => ((lat * Math.PI) / 180) * R
  let min = Infinity
  for (let i = 0; i < linea.length - 1; i++) {
    const [ax, ay, bx, by, px, py] = [x(linea[i][1]), y(linea[i][0]), x(linea[i + 1][1]), y(linea[i + 1][0]), x(p.lon), y(p.lat)]
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy
    const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
    min = Math.min(min, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)))
  }
  return min
}

/** Punto de la ruta más cercano a la persona, el tramo que falta y cuál es la próxima indicación. */
export function progreso(ruta: Pick<RutaOk, 'geometria' | 'pasos' | 'distanciaM' | 'duracionS'>, pos: { lat: number; lon: number } | null) {
  const g = ruta.geometria
  let idx = 0
  if (pos) {
    let min = Infinity
    g.forEach((p, i) => { const d = distanciaM(pos, { lat: p[0], lon: p[1] }); if (d < min) { min = d; idx = i } })
  }
  let falta = 0
  for (let i = idx; i < g.length - 1; i++) falta += distanciaM({ lat: g[i][0], lon: g[i][1] }, { lat: g[i + 1][0], lon: g[i + 1][1] })
  const total = Math.max(1, ruta.distanciaM)
  const fraccion = Math.min(1, falta / total)
  const siguiente = ruta.pasos.find((p) => p.desde > idx) ?? ruta.pasos[ruta.pasos.length - 1] ?? null
  return { faltaM: Math.round(falta), faltaS: Math.round(ruta.duracionS * fraccion), siguiente, enRuta: !!pos }
}
