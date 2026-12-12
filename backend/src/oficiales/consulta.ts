import { enPoligonos } from './geo.js'
import { esActivo } from './estado.js'
import type { Area, Boletin, Fenomeno, Fuente } from './tipos.js'
import type { Ubicacion } from './ubigeo.js'

/** Qué tan seguro es que el aviso alcance a la persona. Cada valor se dice con su límite en la pantalla. */
export type Coincidencia =
  | 'dentro_del_area' // el punto está dentro del polígono oficial
  | 'distrito_afectado' // la fuente nombra el distrito, o el polígono toca el distrito pero no se sabe si cubre el punto exacto
  | 'estacion_en_distrito' // hay una estación con aviso en el distrito (afecta el río y sus orillas)
  | 'region' // solo coincide el departamento
  | 'sin_cobertura' // el documento no trae cobertura territorial legible
  | 'fuera'

export interface Resultado {
  coincidencia: Coincidencia
  /** Nivel oficial que rige en el punto, si estaba dentro de un área. */
  nivelAqui?: { nivelOficial: string; nivelOrden: number; desde: string; hasta: string }
}

export type Alcance = 'zona' | 'region' | 'pais'

export function coincidir(b: Boletin, areas: Area[], u: Ubicacion | null, punto: { lat: number; lon: number } | null, ahora: Date): Resultado {
  if (areas.length && punto) {
    const dentro = areas.filter((a) => enPoligonos(a.poligonos, punto.lon, punto.lat))
    if (dentro.length) {
      const vigentes = dentro.filter((a) => Date.parse(a.desde) <= ahora.getTime() && ahora.getTime() <= Date.parse(a.hasta))
      const elegidas = vigentes.length ? vigentes : dentro
      const a = elegidas.reduce((m, x) => (x.nivelOrden > m.nivelOrden ? x : m))
      return { coincidencia: 'dentro_del_area', nivelAqui: { nivelOficial: a.nivelOficial, nivelOrden: a.nivelOrden, desde: a.desde, hasta: a.hasta } }
    }
  }
  if (!u) return { coincidencia: b.ambito.tipo === 'sin_cobertura' ? 'sin_cobertura' : 'fuera' }
  if (b.ambito.tipo === 'sin_cobertura') return { coincidencia: 'sin_cobertura' }
  // Con polígono oficial y un punto exacto, estar fuera del polígono es estar fuera del área: solo cuenta la región
  const precisoFuera = areas.length > 0 && punto !== null
  if (!precisoFuera && b.ubigeos.includes(u.ubigeo)) return { coincidencia: b.ambito.tipo === 'estacion' ? 'estacion_en_distrito' : 'distrito_afectado' }
  if (b.departamentos.includes(u.codDepartamento)) return { coincidencia: 'region' }
  return { coincidencia: 'fuera' }
}

export interface Filtros {
  alcance: Alcance
  instituciones?: string[]
  fenomenos?: Fenomeno[]
  nivelMin?: number
  fuentes?: Fuente[]
  vista: 'vigentes' | 'historicos'
}

const EN_ZONA: Coincidencia[] = ['dentro_del_area', 'distrito_afectado', 'estacion_en_distrito']
const EN_REGION: Coincidencia[] = [...EN_ZONA, 'region']

export function pasaFiltros(b: Boletin, c: Coincidencia, f: Filtros, ahora: Date): boolean {
  const activo = esActivo(b, ahora)
  if (f.vista === 'vigentes' ? !activo : activo) return false
  if (f.instituciones?.length && !f.instituciones.includes(b.institucion)) return false
  if (f.fuentes?.length && !f.fuentes.includes(b.fuente)) return false
  if (f.fenomenos?.length && !f.fenomenos.includes(b.fenomeno)) return false
  if (f.nivelMin && b.nivelOrden < f.nivelMin) return false
  if (f.alcance === 'zona') return EN_ZONA.includes(c)
  if (f.alcance === 'region') return EN_REGION.includes(c)
  return true
}

/** Primero lo que afecta más de cerca, luego el nivel oficial más alto, luego lo más reciente. */
const CERCANIA: Record<Coincidencia, number> = { dentro_del_area: 0, distrito_afectado: 1, estacion_en_distrito: 1, region: 2, sin_cobertura: 3, fuera: 4 }
export function ordenar<T extends { b: Boletin; c: Resultado }>(l: T[]): T[] {
  return l.sort((x, y) => CERCANIA[x.c.coincidencia] - CERCANIA[y.c.coincidencia] || (y.c.nivelAqui?.nivelOrden ?? y.b.nivelOrden) - (x.c.nivelAqui?.nivelOrden ?? x.b.nivelOrden) || y.b.emitidoEn.localeCompare(x.b.emitidoEn))
}

/** Tramos de una ruta (puntos muestreados) que cruzan áreas oficiales activas. */
export function cruzaAreas(areas: Area[], puntos: [number, number][], ahora: Date): { nivelOrden: number; nivelOficial: string; puntos: number } | null {
  let mejor: { nivelOrden: number; nivelOficial: string; puntos: number } | null = null
  for (const a of areas) {
    if (Date.parse(a.hasta) < ahora.getTime()) continue
    const n = puntos.filter(([lon, lat]) => enPoligonos(a.poligonos, lon, lat)).length
    if (n && (!mejor || a.nivelOrden > mejor.nivelOrden)) mejor = { nivelOrden: a.nivelOrden, nivelOficial: a.nivelOficial, puntos: n }
  }
  return mejor
}
