/**
 * Descarga los límites distritales oficiales (INEI, publicados por SENAMHI en IDESEP) y arma un archivo compacto
 * para ubicar un punto en su departamento, provincia y distrito (UBIGEO) sin llamar a un servicio externo.
 *
 *   node scripts/importar-ubigeo.mjs [salida.json] [carpeta-cache]
 *
 * Fuente: https://idesep.senamhi.gob.pe/geoserver/ows  capa g_carto_fundamento:distritos / provincias / departamentos
 * El servicio solo responde rápido a consultas por recuadro (bbox), por eso se recorre el país por cuadrículas.
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const SALIDA = process.argv[2] ?? 'data/ubigeo.json'
const CACHE = process.argv[3] ?? '.cache-ubigeo'
const BASE = 'https://idesep.senamhi.gob.pe/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json'
const TOLERANCIA = 0.0008 // ~90 m
const CAJA = { x0: -81.5, x1: -68.5, y0: -18.5, y1: 0.1 }
const PASO = 2

mkdirSync(CACHE, { recursive: true })
const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

async function pedir(url, intentos = 5) {
  for (let i = 1; i <= intentos; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180_000) })
      if (r.ok) return await r.json()
      throw new Error(`HTTP ${r.status}`)
    } catch (e) {
      console.error(`  reintento ${i}/${intentos}: ${e.message}`)
      await dormir(2000 * i)
    }
  }
  throw new Error('sin respuesta: ' + url)
}

// Douglas-Peucker iterativo
function simplificar(pts, tol) {
  if (pts.length <= 4) return pts
  const n = pts.length, mantener = new Uint8Array(n)
  mantener[0] = mantener[n - 1] = 1
  const pila = [[0, n - 1]]
  while (pila.length) {
    const [a, b] = pila.pop()
    let max = 0, idx = -1
    const [ax, ay] = pts[a], [bx, by] = pts[b]
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]
      let d
      if (l2 === 0) d = Math.hypot(px - ax, py - ay)
      else { const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)); d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) }
      if (d > max) { max = d; idx = i }
    }
    if (max > tol && idx > 0) { mantener[idx] = 1; pila.push([a, idx], [idx, b]) }
  }
  return pts.filter((_, i) => mantener[i])
}
const area = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(s / 2) }
const q = (v) => Math.round(v * 1e4) / 1e4

function anillo(r, esExterior) {
  let s = simplificar(r, TOLERANCIA).map(([x, y]) => [q(x), q(y)])
  if (s.length < 4) return null
  if (!esExterior && area(s) < 2e-7) return null // huecos diminutos
  return s
}
function poligonos(geom) {
  const lista = geom.type === 'MultiPolygon' ? geom.coordinates : geom.type === 'Polygon' ? [geom.coordinates] : []
  const salida = []
  for (const p of lista) {
    const ext = anillo(p[0], true)
    if (!ext) continue
    salida.push([ext, ...p.slice(1).map((h) => anillo(h, false)).filter(Boolean)])
  }
  return salida
}

const celdas = []
for (let x = CAJA.x0; x < CAJA.x1; x += PASO) for (let y = CAJA.y0; y < CAJA.y1; y += PASO) celdas.push([x, y, Math.min(x + PASO, CAJA.x1), Math.min(y + PASO, CAJA.y1)])

const distritos = new Map()
let hechas = 0
async function procesar([x0, y0, x1, y1]) {
  const f = `${CACHE}/c_${x0}_${y0}.json`
  let j
  if (existsSync(f)) j = JSON.parse(readFileSync(f, 'utf8'))
  else {
    j = await pedir(`${BASE}&typeName=g_carto_fundamento:distritos&propertyName=iddist,distrito,geom&bbox=${x0},${y0},${x1},${y1},EPSG:4326`)
    writeFileSync(f, JSON.stringify(j))
  }
  for (const ft of j.features) {
    const u = ft.properties.iddist
    if (distritos.has(u) || !ft.geometry) continue
    const g = poligonos(ft.geometry)
    if (!g.length) continue
    let b = [180, 90, -180, -90]
    for (const p of g) for (const [x, y] of p[0]) { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] }
    distritos.set(u, { u, n: ft.properties.distrito, b, g })
  }
  console.log(`celda ${++hechas}/${celdas.length} listo; distritos: ${distritos.size}`)
}

// 2 a la vez, para no cargar el servicio
const cola = [...celdas]
await Promise.all([0, 1].map(async () => { while (cola.length) await procesar(cola.shift()) }))

const dep = await pedir(`${BASE}&typeName=g_carto_fundamento:departamentos&propertyName=iddpto,departamento`)
const prov = await pedir(`${BASE}&typeName=g_carto_fundamento:provincias&propertyName=idprov,provincia`)
const salida = {
  v: 1,
  fuente: 'INEI, límites publicados por SENAMHI-IDESEP (g_carto_fundamento)',
  generado: new Date().toISOString(),
  tolerancia_grados: TOLERANCIA,
  deps: Object.fromEntries(dep.features.map((f) => [f.properties.iddpto, f.properties.departamento])),
  provs: Object.fromEntries(prov.features.map((f) => [f.properties.idprov, f.properties.provincia])),
  dists: [...distritos.values()].sort((a, b) => a.u.localeCompare(b.u)),
}
mkdirSync(SALIDA.replace(/[\\/][^\\/]*$/, '') || '.', { recursive: true })
const txt = JSON.stringify(salida)
writeFileSync(SALIDA, txt)
writeFileSync(SALIDA + '.gz', gzipSync(txt, { level: 9 }))
console.log(`LISTO: ${salida.dists.length} distritos, ${Object.keys(salida.deps).length} departamentos, ${Object.keys(salida.provs).length} provincias, ${(txt.length / 1e6).toFixed(1)} MB (${(gzipSync(txt).length / 1e6).toFixed(1)} MB gz)`)
