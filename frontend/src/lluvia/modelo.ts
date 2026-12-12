/**
 * Modelo de la capa de precipitación PREVISTA.
 * - Los datos son un pronóstico de modelo en puntos regulares; no hay radar ni estaciones.
 * - La superficie se obtiene interpolando entre esos puntos. Donde falta un dato, no se pinta nada.
 */
export type PeriodoLluvia = 'hora' | '24' | '48' | '72'

export interface RejillaDatos {
  inicio: number
  horas: number
  paso: number
  caja: { latMin: number; latMax: number; lonMin: number; lonMax: number }
  celdas: { lat: number; lon: number; dmm: number[] }[]
}

export interface Malla { lats: number[]; lons: number[]; dmm: number[][][]; paso: number; caja: RejillaDatos['caja']; inicio: number; horas: number }

const HORA = 3600

/** Ordena las celdas en una matriz [lat][lon] -> horas. Los huecos quedan como null. */
export function armarMalla(r: RejillaDatos): Malla {
  const lats = [...new Set(r.celdas.map((c) => c.lat))].sort((a, b) => a - b)
  const lons = [...new Set(r.celdas.map((c) => c.lon))].sort((a, b) => a - b)
  const dmm: number[][][] = lats.map(() => lons.map(() => null as unknown as number[]))
  for (const c of r.celdas) dmm[lats.indexOf(c.lat)][lons.indexOf(c.lon)] = c.dmm
  return { lats, lons, dmm, paso: r.paso, caja: r.caja, inicio: r.inicio, horas: r.horas }
}

/** Hora de la malla que corresponde a "ahora". */
export const indiceAhora = (m: { inicio: number }, ahoraMs = Date.now()) => Math.floor((Math.floor(ahoraMs / 1000 / HORA) * HORA - m.inicio) / HORA)

/**
 * Valor de una celda en mm: lluvia de una hora o acumulado de N horas contando la actual.
 * Si falta una sola hora devuelve null: nunca se inventa un total ni se cuenta como cero.
 */
export function valorMm(dmm: number[] | null, desde: number, periodo: PeriodoLluvia, hora: number): number | null {
  if (!dmm || desde < 0) return null
  if (periodo === 'hora') {
    const v = dmm[desde + hora]
    return typeof v === 'number' && v >= 0 ? v / 10 : null
  }
  const n = Number(periodo)
  let t = 0
  for (let i = 0; i < n; i++) {
    const v = dmm[desde + i]
    if (typeof v !== 'number' || v < 0) return null
    t += v
  }
  return Math.round(t) / 10
}

/** Un valor por celda para lo que se está mostrando (null donde falta dato). */
export function valoresMalla(m: Malla, desde: number, periodo: PeriodoLluvia, hora: number): (number | null)[][] {
  return m.dmm.map((fila) => fila.map((dmm) => valorMm(dmm, desde, periodo, hora)))
}

/**
 * Interpolación bilineal entre los cuatro puntos más cercanos.
 * Devuelve null fuera de la cobertura o si falta alguno de los cuatro: no se rellena.
 */
export function muestrear(m: Pick<Malla, 'lats' | 'lons'>, v: (number | null)[][], lat: number, lon: number): number | null {
  const { lats, lons } = m
  if (lats.length < 2 || lons.length < 2) return null
  if (lat < lats[0] || lat > lats[lats.length - 1] || lon < lons[0] || lon > lons[lons.length - 1]) return null
  let i = lats.findIndex((x) => x > lat) - 1
  let j = lons.findIndex((x) => x > lon) - 1
  if (i < 0) i = lats.length - 2
  if (j < 0) j = lons.length - 2
  const a = v[i][j], b = v[i][j + 1], c = v[i + 1][j], d = v[i + 1][j + 1]
  if (a === null || b === null || c === null || d === null) return null
  const ty = (lat - lats[i]) / (lats[i + 1] - lats[i])
  const tx = (lon - lons[j]) / (lons[j + 1] - lons[j])
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
}

/** Qué tan adentro de la cobertura está un punto (0 en el borde, 1 desde `margen` grados hacia adentro). Suaviza el borde. */
export function opacidadBorde(caja: Malla['caja'], lat: number, lon: number, margen = 0.3): number {
  const d = Math.min(lat - caja.latMin, caja.latMax - lat, lon - caja.lonMin, caja.lonMax - lon)
  if (d <= 0) return 0
  const t = Math.min(1, d / margen)
  return t * t * (3 - 2 * t)
}

/* ─── Escalas ─── */
export interface Clase { id: 'sin' | 'ligera' | 'moderada' | 'intensa' | 'muy_intensa' | 'extrema'; nombre: string; color: string }
export const CLASES: Clase[] = [
  { id: 'sin', nombre: 'Sin precipitación', color: 'transparent' },
  { id: 'ligera', nombre: 'Ligera', color: '#7dd3fc' },
  { id: 'moderada', nombre: 'Moderada', color: '#3f5de8' },
  { id: 'intensa', nombre: 'Intensa', color: '#facc15' },
  { id: 'muy_intensa', nombre: 'Muy intensa', color: '#f97316' },
  { id: 'extrema', nombre: 'Extrema', color: '#dc2626' },
]

/**
 * Cortes entre clases. Por hora (mm/h): ligera hasta 2,5, moderada hasta 7,5 e intensa desde 7,5 siguen la clasificación
 * habitual de intensidad horaria; los cortes de 15 y 30 mm/h para "muy intensa" y "extrema" son referenciales.
 * No son umbrales oficiales de SENAMHI. Acumulados: cortes referenciales según las horas del período.
 */
export const CORTES: Record<PeriodoLluvia, [number, number, number, number, number]> = {
  hora: [0.1, 2.5, 7.5, 15, 30],
  '24': [0.5, 10, 30, 60, 100],
  '48': [1, 20, 50, 100, 150],
  '72': [1.5, 30, 70, 130, 200],
}
export const UNIDAD: Record<PeriodoLluvia, string> = { hora: 'mm/h', '24': 'mm en 24 h', '48': 'mm en 48 h', '72': 'mm en 72 h' }

/** Clase (0 a 5) de un valor. */
export function claseDe(v: number, periodo: PeriodoLluvia): number {
  const c = CORTES[periodo]
  return v < c[0] ? 0 : v < c[1] ? 1 : v < c[2] ? 2 : v < c[3] ? 3 : v < c[4] ? 4 : 5
}

/** Posición continua de 0 a 5: cada clase ocupa un tramo de 1, así los colores se mezclan sin saltos. */
export function posicionContinua(v: number, periodo: PeriodoLluvia): number {
  const c = CORTES[periodo]
  if (v < c[0]) return 0
  const tramos = [c[0], c[1], c[2], c[3], c[4], c[4] * 2]
  for (let i = 0; i < 5; i++) if (v < tramos[i + 1]) return i + (v - tramos[i]) / (tramos[i + 1] - tramos[i])
  return 5
}

const PARADAS: [number, [number, number, number], number][] = [
  [0, [125, 211, 252], 0],
  [0.08, [125, 211, 252], 0.28],
  [0.5, [125, 211, 252], 0.62],
  [1.5, [63, 93, 232], 0.74],
  [2.5, [250, 204, 21], 0.8],
  [3.5, [249, 115, 22], 0.84],
  [4.5, [220, 38, 38], 0.88],
  [5, [185, 28, 28], 0.9],
]

/** Color RGBA (alfa 0 a 1) para una posición continua. */
export function colorEn(u: number): [number, number, number, number] {
  const x = Math.max(0, Math.min(5, u))
  for (let i = 0; i < PARADAS.length - 1; i++) {
    const [u0, c0, a0] = PARADAS[i]
    const [u1, c1, a1] = PARADAS[i + 1]
    if (x <= u1) {
      const t = u1 === u0 ? 0 : (x - u0) / (u1 - u0)
      return [Math.round(c0[0] + (c1[0] - c0[0]) * t), Math.round(c0[1] + (c1[1] - c0[1]) * t), Math.round(c0[2] + (c1[2] - c0[2]) * t), a0 + (a1 - a0) * t]
    }
  }
  return [185, 28, 28, 0.9]
}

/** Textos de rango para la leyenda, con la unidad que corresponde al período. */
export function rangosLeyenda(periodo: PeriodoLluvia): { clase: Clase; rango: string }[] {
  const c = CORTES[periodo]
  const f = (n: number) => String(n).replace('.', ',') // coma decimal, igual en cualquier dispositivo
  const r = [`menos de ${f(c[0])}`, `${f(c[0])} a ${f(c[1])}`, `${f(c[1])} a ${f(c[2])}`, `${f(c[2])} a ${f(c[3])}`, `${f(c[3])} a ${f(c[4])}`, `más de ${f(c[4])}`]
  return CLASES.map((clase, i) => ({ clase, rango: r[i] }))
}
