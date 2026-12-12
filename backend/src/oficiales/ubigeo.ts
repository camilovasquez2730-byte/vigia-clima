import { normalizar } from '../soporte/logica.js'
import { cajaDe, distanciaAlBordeM, enCaja, enPoligono, enPoligonos, type Caja, type Poligono } from './geo.js'

export interface Distrito { u: string; n: string; b: Caja; g: Poligono[] }
export interface DatosUbigeo {
  fuente?: string
  generado?: string
  deps: Record<string, string>
  provs: Record<string, string>
  dists: Distrito[]
}
export interface Ubicacion {
  ubigeo: string
  distrito: string
  provincia: string
  departamento: string
  codDepartamento: string
  codProvincia: string
  /** Verdadero si el punto cayó fuera de todo límite simplificado y se tomó el distrito más cercano (hasta 2 km). */
  aproximada: boolean
  caja: Caja
}

/** A partir de este margen se considera que el punto no pertenece a ningún distrito (mar, otro país). */
const MARGEN_CERCANO_M = 2000

/** Límites administrativos oficiales (INEI) simplificados: de un punto a su departamento, provincia, distrito y UBIGEO. */
export class Ubigeo {
  private porCodigo = new Map<string, Distrito>()
  private porNombre = new Map<string, string[]>() // "dep|distrito" -> ubigeos
  constructor(private d: DatosUbigeo) {
    for (const x of d.dists) {
      this.porCodigo.set(x.u, x)
      const k = `${normalizar(d.deps[x.u.slice(0, 2)] ?? '')}|${normalizar(x.n)}`
      this.porNombre.set(k, [...(this.porNombre.get(k) ?? []), x.u])
    }
  }

  get total() { return this.d.dists.length }
  get generado() { return this.d.generado }

  private armar(x: Distrito, aproximada: boolean): Ubicacion {
    return {
      ubigeo: x.u, distrito: x.n, provincia: this.d.provs[x.u.slice(0, 4)] ?? '', departamento: this.d.deps[x.u.slice(0, 2)] ?? '',
      codDepartamento: x.u.slice(0, 2), codProvincia: x.u.slice(0, 4), aproximada, caja: x.b,
    }
  }

  /** Ubica un punto. Devuelve null si está fuera del Perú (según los límites cargados). */
  ubicar(lat: number, lon: number): Ubicacion | null {
    let cercano: { x: Distrito; m: number } | null = null
    for (const x of this.d.dists) {
      const margen = 0.02 // ~2 km, por si el límite simplificado deja el punto apenas afuera
      if (!enCaja([x.b[0] - margen, x.b[1] - margen, x.b[2] + margen, x.b[3] + margen], lon, lat)) continue
      if (enPoligonos(x.g, lon, lat)) return this.armar(x, false)
      const m = Math.min(...x.g.map((p) => distanciaAlBordeM(p, lon, lat)))
      if (m <= MARGEN_CERCANO_M && (!cercano || m < cercano.m)) cercano = { x, m }
    }
    return cercano ? this.armar(cercano.x, true) : null
  }

  nombre(ubigeo: string): string | null {
    const x = this.porCodigo.get(ubigeo)
    return x ? `${x.n}, ${this.d.provs[ubigeo.slice(0, 4)] ?? ''}, ${this.d.deps[ubigeo.slice(0, 2)] ?? ''}` : null
  }
  nombreDepartamento(codigo: string): string | null { return this.d.deps[codigo] ?? null }
  distrito(ubigeo: string): Ubicacion | null { const x = this.porCodigo.get(ubigeo); return x ? this.armar(x, false) : null }

  /** Un nombre de departamento ("LIMA", "La Libertad") a su código de 2 dígitos. */
  codDepartamento(nombre: string): string | null {
    const n = normalizar(nombre)
    for (const [c, v] of Object.entries(this.d.deps)) if (normalizar(v) === n) return c
    return null
  }
  /** Departamento + distrito escritos como texto, a su UBIGEO. Solo si el nombre es único dentro del departamento. */
  porTexto(departamento: string, distrito: string): string | null {
    const r = this.porNombre.get(`${normalizar(departamento)}|${normalizar(distrito)}`)
    return r && r.length === 1 ? r[0] : null
  }
  /** Igual, con provincia para desempatar nombres repetidos dentro del departamento. */
  porTextoProv(departamento: string, provincia: string, distrito: string): string | null {
    const r = this.porNombre.get(`${normalizar(departamento)}|${normalizar(distrito)}`) ?? []
    if (r.length === 1) return r[0]
    const p = normalizar(provincia)
    const f = r.filter((u) => normalizar(this.d.provs[u.slice(0, 4)] ?? '') === p)
    return f.length === 1 ? f[0] : null
  }

  /**
   * Distritos con al menos un punto de referencia dentro de las áreas indicadas.
   * Los puntos de referencia son el centro de la caja, un promedio de vértices y vértices repartidos del contorno.
   * Un distrito apenas rozado por el área puede no aparecer: la ubicación exacta de una persona se decide con el polígono.
   */
  distritosEn(areas: Poligono[]): string[] {
    if (!areas.length) return []
    const caja = cajaDe(areas)
    const salida: string[] = []
    for (const x of this.d.dists) {
      if (x.b[2] < caja[0] || x.b[0] > caja[2] || x.b[3] < caja[1] || x.b[1] > caja[3]) continue
      const pts: [number, number][] = [[(x.b[0] + x.b[2]) / 2, (x.b[1] + x.b[3]) / 2]]
      const ext = x.g[0]?.[0] ?? []
      if (ext.length) {
        let sx = 0, sy = 0
        for (const [a, b] of ext) { sx += a; sy += b }
        pts.push([sx / ext.length, sy / ext.length])
        const paso = Math.max(1, Math.floor(ext.length / 10))
        for (let i = 0; i < ext.length; i += paso) pts.push(ext[i])
      }
      const dentroDeDistrito = (px: number, py: number) => enPoligonos(x.g, px, py)
      if (pts.some(([px, py]) => enPoligonos(areas, px, py))) { salida.push(x.u); continue }
      // área pequeña dentro de un distrito grande: algún vértice del área cae en el distrito
      if (areas.some((p) => p[0].some(([px, py]) => enCaja(x.b, px, py) && dentroDeDistrito(px, py)))) salida.push(x.u)
    }
    return salida
  }
}

export { enPoligono }
