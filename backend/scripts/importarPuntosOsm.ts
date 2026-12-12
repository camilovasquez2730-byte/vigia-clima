/**
 * Importa centros de atención y puntos de evacuación desde OpenStreetMap (Overpass).
 * Uso: AWS_PROFILE=camilo AWS_REGION=us-east-2 TABLA_PUNTOS=<nombre> npx tsx scripts/importarPuntosOsm.ts
 *
 * Datos © colaboradores de OpenStreetMap, licencia ODbL.
 * El estado queda "desconocido": OSM no dice si el lugar está operativo hoy.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchWriteCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'

const TABLA = process.env.TABLA_PUNTOS
if (!TABLA) throw new Error('Falta TABLA_PUNTOS')
// Sur, oeste, norte, este: cubre Lambayeque, Piura y Cajamarca.
const CAJA = '-8.0,-81.4,-3.9,-77.8'

const consulta = `[out:json][timeout:90];
(
  nwr["amenity"="hospital"](${CAJA});
  nwr["healthcare"="hospital"](${CAJA});
  nwr["amenity"="clinic"](${CAJA});
  nwr["emergency"="assembly_point"](${CAJA});
  nwr["amenity"="fire_station"](${CAJA});
  nwr["amenity"="police"](${CAJA});
);
out center tags;`

interface Elemento { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }

const SERVIDORES = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
let r: Response | undefined
for (let intento = 0; intento < 6 && !r?.ok; intento++) {
  const url = SERVIDORES[intento % SERVIDORES.length]
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'VigiaClimaPeru/0.1 (importacion unica)' },
      body: new URLSearchParams({ data: consulta }),
      signal: AbortSignal.timeout(120_000),
    })
  } catch { r = undefined }
  if (!r?.ok) {
    console.log(`Intento ${intento + 1} falló (${url}: ${r?.status ?? 'sin respuesta'}). Reintento…`)
    await new Promise((ok) => setTimeout(ok, 4000 * (intento + 1)))
  }
}
if (!r?.ok) throw new Error('Overpass no respondió. Intenta de nuevo más tarde.')
const datos = (await r.json()) as { elements: Elemento[]; osm3s?: { timestamp_osm_base?: string } }
const fecha = datos.osm3s?.timestamp_osm_base ?? new Date().toISOString()

const items = new Map<string, Record<string, unknown>>()
for (const e of datos.elements) {
  const lat = e.lat ?? e.center?.lat
  const lon = e.lon ?? e.center?.lon
  const t = e.tags ?? {}
  if (lat === undefined || lon === undefined) continue
  const evac = t.emergency === 'assembly_point'
  const nombre = (t.name ?? t['name:es'] ?? '').trim()
  if (!nombre && !evac) continue // un hospital sin nombre no sirve como referencia para una persona
  // Para una emergencia no sirven consultorios dentales, de estética, veterinarias, laboratorios ni ópticas.
  const especialidad = `${t['healthcare:speciality'] ?? ''} ${t.healthcare ?? ''} ${nombre}`
  if (!evac && /dent|odont|est[eé]tic|veterin|laborat|an[aá]lisis cl[ií]nicos|\blab\b|[oó]ptic|psicol|spa\b|cosm[eé]t|fisioterap|rehabilit|gineco/i.test(especialidad)) continue
  const asistencia = t.amenity === 'fire_station' || t.amenity === 'police'
  const tipo = evac ? 'punto_evacuacion' : asistencia ? 'asistencia' : t.amenity === 'clinic' || t.healthcare === 'clinic' ? 'centro_salud' : 'hospital'
  // Solo datos que OSM trae de verdad. Lo que no trae queda sin informar (null).
  const accesible = t.wheelchair === 'yes' ? true : t.wheelchair === 'no' ? false : null
  const atencion = tipo === 'hospital' || tipo === 'centro_salud' ? (t.emergency === 'yes' ? 'emergencia' : null) : null
  const detalle = t.amenity === 'fire_station' ? 'Estación de bomberos' : t.amenity === 'police' ? 'Comisaría o puesto policial' : undefined
  const id = `osm-${e.type}${e.id}`
  items.set(id, {
    id, nombre: (nombre || 'Punto de reunión (sin nombre en OSM)').slice(0, 120), tipo, lat, lon,
    estado: 'desconocido', activo: true, verificacion: 'ciudadana', accesible, atencion, ...(detalle ? { detalle } : {}),
    ...(evac ? { peligros: [] } : {}), // un punto de reunión de OSM no dice para qué peligro sirve
    fuente: `OpenStreetMap (ODbL), datos del ${fecha.slice(0, 10)}`, actualizadoEn: new Date().toISOString(),
  })
}

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const lista = [...items.values()]
for (let i = 0; i < lista.length; i += 25) {
  await db.send(new BatchWriteCommand({ RequestItems: { [TABLA]: lista.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })) } }))
}
// Quita importaciones anteriores que ya no cumplen el filtro (solo ids que empiezan con "osm-").
import { DeleteCommand, ScanCommand } from '@aws-sdk/lib-dynamodb'
const existentes = await db.send(new ScanCommand({ TableName: TABLA, ProjectionExpression: 'id' }))
let quitados = 0
for (const x of existentes.Items ?? []) {
  if (String(x.id).startsWith('osm-') && !items.has(String(x.id))) {
    await db.send(new DeleteCommand({ TableName: TABLA, Key: { id: x.id } }))
    quitados++
  }
}
console.log(`Quitados por el filtro: ${quitados}`)
const porTipo = lista.reduce<Record<string, number>>((a, p) => ({ ...a, [String(p.tipo)]: (a[String(p.tipo)] ?? 0) + 1 }), {})
console.log(`Importados ${lista.length} puntos`, porTipo)
