import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand } from '@aws-sdk/lib-dynamodb'
import type { ReporteNuevo, Suscripcion } from './push.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))

/**
 * Reportes de personas publicados desde la última revisión. La primera vez solo marca la hora (no avisa de reportes viejos).
 * Se guarda una marca de tiempo en la tabla de boletines oficiales.
 */
export async function reportesDesdeUltimaRevision(tablaReportes: string, tablaOficiales: string, ahora: Date): Promise<ReporteNuevo[]> {
  const marca = (await db.send(new GetCommand({ TableName: tablaOficiales, Key: { id: 'marca#reportes' } }))).Item as { t?: string } | undefined
  await db.send(new PutCommand({ TableName: tablaOficiales, Item: { id: 'marca#reportes', t: ahora.toISOString() } }))
  if (!marca?.t) return []
  const salida: ReporteNuevo[] = []
  let k: Record<string, unknown> | undefined
  do {
    const r = await db.send(new ScanCommand({
      TableName: tablaReportes, ExclusiveStartKey: k,
      FilterExpression: 'creadoEn > :desde AND (attribute_not_exists(oculto) OR oculto = :no)', ExpressionAttributeValues: { ':desde': marca.t, ':no': false },
      ProjectionExpression: 'id, tipo, grado, lat, lon, creadoEn, verificado',
    }))
    for (const i of r.Items ?? []) salida.push({ id: String(i.id), tipo: String(i.tipo), grado: Number(i.grado), lat: Number(i.lat), lon: Number(i.lon), creadoEn: String(i.creadoEn), verificado: !!i.verificado })
    k = r.LastEvaluatedKey
  } while (k)
  return salida
}

/** Recorridos activos de las suscripciones (como [lat, lon]). */
export async function rutasActivas(tablaRutas: string, subs: Suscripcion[], ahora: Date): Promise<Map<string, [number, number][]>> {
  const ids = [...new Set(subs.filter((s) => s.ruta && Date.parse(s.ruta.hasta) > ahora.getTime()).map((s) => s.ruta!.id))].slice(0, 100)
  const m = new Map<string, [number, number][]>()
  await Promise.all(ids.map(async (id) => {
    const it = (await db.send(new GetCommand({ TableName: tablaRutas, Key: { id } }))).Item as { geometria?: unknown[] } | undefined
    const g = (it?.geometria ?? []).map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [Number((p as { lat: number }).lat), Number((p as { lon: number }).lon)]) as [number, number]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))
    if (g.length) m.set(id, g)
  }))
  return m
}
