/**
 * Geometría mínima, sin dependencias: punto dentro de un polígono, simplificación y cajas.
 * Coordenadas en grados [longitud, latitud] (WGS84), como GeoJSON.
 */
export type Par = [number, number]
export type Anillo = Par[]
/** Un polígono: el primer anillo es el exterior; los demás son huecos. */
export type Poligono = Anillo[]
export type Caja = [number, number, number, number] // minX, minY, maxX, maxY

export function cajaDe(polis: Poligono[]): Caja {
  let c: Caja = [180, 90, -180, -90]
  for (const p of polis) for (const [x, y] of p[0]) c = [Math.min(c[0], x), Math.min(c[1], y), Math.max(c[2], x), Math.max(c[3], y)]
  return c
}
export const enCaja = (c: Caja, x: number, y: number) => x >= c[0] && x <= c[2] && y >= c[1] && y <= c[3]

function enAnillo(a: Anillo, x: number, y: number): boolean {
  let dentro = false
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i], [xj, yj] = a[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro
  }
  return dentro
}
/** Punto dentro de un polígono con huecos. Los bordes cuentan según el algoritmo de rayos (sin garantía exacta sobre el borde). */
export const enPoligono = (p: Poligono, x: number, y: number) => enAnillo(p[0], x, y) && !p.slice(1).some((h) => enAnillo(h, x, y))
export const enPoligonos = (ps: Poligono[], x: number, y: number) => ps.some((p) => enPoligono(p, x, y))

/** Distancia aproximada en metros entre dos puntos (suficiente para distancias cortas). */
export function distanciaM(ax: number, ay: number, bx: number, by: number): number {
  const kx = 111_320 * Math.cos((((ay + by) / 2) * Math.PI) / 180), ky = 110_540
  return Math.hypot((bx - ax) * kx, (by - ay) * ky)
}

/** Distancia en metros de un punto al borde exterior más cercano de un polígono. */
export function distanciaAlBordeM(p: Poligono, x: number, y: number): number {
  let min = Infinity
  const a = p[0]
  const kx = 111_320 * Math.cos((y * Math.PI) / 180), ky = 110_540
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [ax, ay] = [(a[j][0] - x) * kx, (a[j][1] - y) * ky], [bx, by] = [(a[i][0] - x) * kx, (a[i][1] - y) * ky]
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2))
    min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return min
}

/** Douglas-Peucker. Mantiene siempre los extremos. */
export function simplificar(pts: Anillo, tol: number): Anillo {
  if (pts.length <= 4) return pts
  const n = pts.length, mantener = new Uint8Array(n)
  mantener[0] = mantener[n - 1] = 1
  const pila: [number, number][] = [[0, n - 1]]
  while (pila.length) {
    const [a, b] = pila.pop()!
    let max = 0, idx = -1
    const [ax, ay] = pts[a], [bx, by] = pts[b]
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]
      let d: number
      if (l2 === 0) d = Math.hypot(px - ax, py - ay)
      else { const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)); d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) }
      if (d > max) { max = d; idx = i }
    }
    if (max > tol && idx > 0) { mantener[idx] = 1; pila.push([a, idx], [idx, b]) }
  }
  return pts.filter((_, i) => mantener[i])
}

const redondear = (v: number, dec: number) => { const k = 10 ** dec; return Math.round(v * k) / k }

/** GeoJSON (Polygon o MultiPolygon) a polígonos simplificados y redondeados (4 decimales ≈ 11 m). */
export function poligonosDeGeoJson(g: { type: string; coordinates: unknown } | null | undefined, tolerancia: number, decimales = 4): Poligono[] {
  if (!g) return []
  const lista = (g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : []) as number[][][][]
  const salida: Poligono[] = []
  for (const p of lista) {
    const anillos: Poligono = []
    p.forEach((r, i) => {
      const s = simplificar(r as Anillo, tolerancia).map(([x, y]) => [redondear(x, decimales), redondear(y, decimales)] as Par)
      if (s.length >= 4 && (i === 0 || areaAnillo(s) > tolerancia * tolerancia)) anillos.push(s)
    })
    if (anillos.length) salida.push(anillos)
  }
  return salida
}
export function areaAnillo(r: Anillo): number {
  let s = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1])
  return Math.abs(s / 2)
}

export const aGeoJson = (ps: Poligono[]) => ({ type: 'MultiPolygon' as const, coordinates: ps })
