/** Geometría básica para rutas. Coordenadas como { lat, lon } en grados. */
export interface Punto { lat: number; lon: number }

const R = 6371000
const rad = (g: number) => (g * Math.PI) / 180

export function distanciaM(a: Punto, b: Punto): number {
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Decodifica una polilínea de Valhalla (precisión 6 decimales). */
export function decodificarPolilinea6(texto: string): Punto[] {
  const out: Punto[] = []
  let i = 0, lat = 0, lon = 0
  const siguiente = () => {
    let r = 0, s = 0, b: number
    do {
      b = texto.charCodeAt(i++) - 63
      r |= (b & 0x1f) << s
      s += 5
    } while (b >= 0x20)
    return r & 1 ? ~(r >> 1) : r >> 1
  }
  while (i < texto.length) {
    lat += siguiente()
    lon += siguiente()
    out.push({ lat: lat / 1e6, lon: lon / 1e6 })
  }
  return out
}

/** Distancia en metros de un punto a un segmento (proyección local, válida en distancias cortas). */
export function distanciaPuntoSegmentoM(p: Punto, a: Punto, b: Punto): number {
  const k = Math.cos(rad(p.lat))
  const mx = (q: Punto) => rad(q.lon) * R * k
  const my = (q: Punto) => rad(q.lat) * R
  const [px, py, ax, ay, bx, by] = [mx(p), my(p), mx(a), my(a), mx(b), my(b)]
  const dx = bx - ax, dy = by - ay
  const L2 = dx * dx + dy * dy
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Distancia mínima de un punto a una línea. */
export function distanciaALineaM(p: Punto, linea: Punto[]): number {
  if (linea.length === 0) return Infinity
  if (linea.length === 1) return distanciaM(p, linea[0])
  let min = Infinity
  for (let i = 0; i < linea.length - 1; i++) min = Math.min(min, distanciaPuntoSegmentoM(p, linea[i], linea[i + 1]))
  return min
}

/**
 * Anillo [lon, lat] que CONTIENE al círculo (sus vértices quedan un poco más lejos).
 * Así, si el motor respeta el anillo, la ruta nunca entra al círculo real.
 */
export function circuloAAnillo(c: Punto, radioM: number, lados = 12): [number, number][] {
  const anillo: [number, number][] = []
  const radioV = radioM / Math.cos(Math.PI / lados)
  for (let i = 0; i < lados; i++) {
    const ang = (2 * Math.PI * i) / lados
    const dLat = (radioV * Math.cos(ang)) / R
    const dLon = (radioV * Math.sin(ang)) / (R * Math.cos(rad(c.lat)))
    anillo.push([c.lon + (dLon * 180) / Math.PI, c.lat + (dLat * 180) / Math.PI])
  }
  anillo.push(anillo[0])
  return anillo
}

export function longitudM(linea: Punto[]): number {
  let t = 0
  for (let i = 0; i < linea.length - 1; i++) t += distanciaM(linea[i], linea[i + 1])
  return t
}
