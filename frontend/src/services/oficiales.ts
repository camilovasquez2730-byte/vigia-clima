import { pedir } from './http'

export type Alcance = 'zona' | 'region' | 'pais'
export type Coincidencia = 'dentro_del_area' | 'distrito_afectado' | 'estacion_en_distrito' | 'region' | 'sin_cobertura' | 'fuera'
export type EstadoOficial = 'vigente' | 'programado' | 'actualizado' | 'cancelado' | 'vencido' | 'sin_vigencia'

export interface BoletinOficial {
  id: string
  fuente: 'senamhi_met' | 'phisis' | 'indeci_coen'
  idOficial: string
  institucion: string
  tipoDocumento: 'aviso' | 'boletin_informativo' | 'reporte_emergencia'
  titulo: string
  fenomeno: string
  nivelOficial: string | null
  nivelOrden: number
  estado: EstadoOficial
  motivoEstado?: string
  version: number
  emitidoEn: string
  inicioEn: string | null
  finEn: string | null
  cambioEn: string
  sincronizadoEn: string
  ambito: { tipo: string; texto: string }
  departamentos: string[]
  distritosAfectados: number
  tieneAreas: boolean
  cuenca?: string
  punto?: { lat: number; lon: number; nombre: string }
  incompleto: boolean
  descripcion: string
  peligro?: string
  recomendaciones: string[]
  url: string
  urlDocumento: string | null
  coincidencia: Coincidencia
  nivelAqui?: { nivelOficial: string; nivelOrden: number; desde: string; hasta: string }
}

export interface UbicacionOficial {
  ubigeo: string
  distrito: string
  provincia: string
  departamento: string
  codDepartamento: string
  aproximada: boolean
  caja: [number, number, number, number]
}

export interface FuenteEstado { id: string; nombre: string; ultimoExito: string | null; errores: number; ultimoError: string | null }

export interface RespuestaOficiales {
  generadoEn: string
  ubicacion: UbicacionOficial | null
  ubicacionNecesaria: boolean
  fueraDelPeru: boolean
  total: number
  items: BoletinOficial[]
  estado: { fuentesConFallas: string[]; sinCoberturaGeografica: number; ultimaActualizacion: string | null }
  fuentes: FuenteEstado[]
}

export interface Consulta {
  alcance: Alcance
  vista: 'vigentes' | 'historicos'
  /** Punto exacto (GPS o lugar buscado). Se redondea a ~110 m antes de enviarse. */
  punto?: { lat: number; lon: number } | null
  /** Distrito guardado (lugar favorito): no lleva coordenadas. */
  ubigeo?: string | null
  inst?: string[]
  fenomeno?: string[]
  nivelMin?: number
}

const redondear = (v: number) => Math.round(v * 1000) / 1000

export function listarOficiales(c: Consulta, señal?: AbortSignal) {
  const q = new URLSearchParams({ alcance: c.alcance, vista: c.vista, limite: '80' })
  if (c.punto) { q.set('lat', String(redondear(c.punto.lat))); q.set('lon', String(redondear(c.punto.lon))) } else if (c.ubigeo) q.set('ubigeo', c.ubigeo)
  if (c.inst?.length) q.set('inst', c.inst.join(','))
  if (c.fenomeno?.length) q.set('fenomeno', c.fenomeno.join(','))
  if (c.nivelMin) q.set('nivelMin', String(c.nivelMin))
  return pedir<RespuestaOficiales>(`/oficiales?${q}`, { señal })
}

export interface AreaGeo { type: 'FeatureCollection'; features: { type: 'Feature'; properties: { nivelOficial: string; nivelOrden: number; desde: string; hasta: string }; geometry: { type: 'MultiPolygon'; coordinates: number[][][][] } }[] }
export interface DetalleOficial { boletin: BoletinOficial; distritos: string[]; caja: [number, number, number, number] | null; areas: AreaGeo; geometriaSimplificada: string }

export function detalleOficial(id: string, punto?: { lat: number; lon: number } | null) {
  const q = new URLSearchParams({ id })
  if (punto) { q.set('lat', String(redondear(punto.lat))); q.set('lon', String(redondear(punto.lon))) }
  return pedir<DetalleOficial>(`/oficiales/detalle?${q}`)
}

export const ubicacionDe = (punto: { lat: number; lon: number }) =>
  pedir<{ ubicacion: UbicacionOficial | null; fueraDelPeru: boolean }>(`/oficiales/ubicacion?lat=${redondear(punto.lat)}&lon=${redondear(punto.lon)}`)

export interface CruceRuta { id: string; institucion: string; titulo: string; fenomeno: string; nivelOficial: string; nivelOrden: number; url: string }
export const cruzarRuta = (puntos: [number, number][]) => pedir<{ cruces: CruceRuta[]; nota: string }>('/oficiales/ruta', { cuerpo: { puntos } })

export const claveVapid = () => pedir<{ publica: string }>('/oficiales/push/clave')
export const guardarSuscripcion = (cuerpo: unknown) => pedir<{ ok: boolean }>('/oficiales/suscripciones', { cuerpo })
export const borrarSuscripcion = (endpoint: string) => pedir<{ ok: boolean }>('/oficiales/suscripciones/baja', { cuerpo: { endpoint } })

export const FENOMENOS: Record<string, string> = {
  lluvia: 'Lluvia y precipitaciones', temperatura: 'Temperatura', viento: 'Viento', nevada_granizo: 'Nevada y granizo', rio_inundacion: 'Ríos e inundaciones',
  quebradas: 'Quebradas', movimiento_masa: 'Huaicos y deslizamientos', sismo: 'Sismos', volcan: 'Volcanes', incendio: 'Incendios', oleaje: 'Oleaje', general: 'Monitoreo general', otro: 'Otros',
}
export const INSTITUCIONES = ['SENAMHI', 'SENAMHI · PHISIS', 'INDECI · COEN'] as const
export const ESTADOS: Record<EstadoOficial, string> = { vigente: 'Vigente', programado: 'Programado', actualizado: 'Actualizado', cancelado: 'Cancelado', vencido: 'Vencido', sin_vigencia: 'Sin vigencia especificada' }

export const TEXTO_COINCIDENCIA: Record<Coincidencia, string> = {
  dentro_del_area: 'Tu ubicación está dentro del área oficial del aviso.',
  distrito_afectado: 'Tu distrito figura entre las zonas del aviso.',
  estacion_en_distrito: 'Hay una estación con aviso en tu distrito. Afecta al río y a sus orillas.',
  region: 'El aviso es de tu departamento. No sabemos si alcanza tu distrito.',
  sin_cobertura: 'El documento no trae una cobertura geográfica que podamos leer. Revisa el documento original.',
  fuera: 'No alcanza tu ubicación.',
}
