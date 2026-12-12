import { gunzipSync, gzipSync } from 'node:zlib'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { Almacen } from './sincronizar.js'
import type { Area, Boletin, EstadoFuente, Fuente } from './tipos.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const s3 = new S3Client({})

/** Polígonos ya leídos: se reutilizan mientras la instancia de Lambda siga viva. La clave incluye la huella del contenido. */
const cacheGeo = new Map<string, Area[]>()

export function crearAlmacen(tabla: string, bucket: string): Almacen {
  return {
    async listar() {
      const salida: Boletin[] = []
      let ExclusiveStartKey: Record<string, unknown> | undefined
      do {
        const r = await db.send(new QueryCommand({
          TableName: tabla, IndexName: 'porLote', KeyConditionExpression: 'lote = :l', ExpressionAttributeValues: { ':l': 'B' }, ScanIndexForward: false, ExclusiveStartKey,
        }))
        for (const i of r.Items ?? []) salida.push({ ...(i as unknown as Boletin), areas: [] })
        ExclusiveStartKey = r.LastEvaluatedKey
      } while (ExclusiveStartKey)
      return salida
    },

    async cargarAreas(b) { return cargarAreasDe(bucket, b.geoClave) },

    async guardar(b, areas) {
      if (areas?.length && b.geoClave) {
        await s3.send(new PutObjectCommand({ Bucket: bucket, Key: b.geoClave, Body: gzipSync(JSON.stringify(areas)), ContentType: 'application/json', ContentEncoding: 'gzip' }))
        cacheGeo.set(b.geoClave, areas)
      }
      const { areas: _omitido, ...registro } = b
      await db.send(new PutCommand({ TableName: tabla, Item: { ...registro, lote: 'B' } }))
    },

    async tocar(ids, ahora) {
      const t = ahora.toISOString()
      for (let i = 0; i < ids.length; i += 10) {
        await Promise.all(ids.slice(i, i + 10).map((id) =>
          db.send(new UpdateCommand({ TableName: tabla, Key: { id }, UpdateExpression: 'SET sincronizadoEn = :t', ConditionExpression: 'attribute_exists(id)', ExpressionAttributeValues: { ':t': t } })).catch(() => undefined)))
      }
    },

    async leerFuente(id: Fuente) {
      const r = await db.send(new GetCommand({ TableName: tabla, Key: { id: `fuente#${id}` } }))
      return r.Item ? ({ ...(r.Item as EstadoFuente), id }) : null
    },
    async guardarFuente(e) { await db.send(new PutCommand({ TableName: tabla, Item: { ...e, id: `fuente#${e.id}` } })) },
  }
}

export async function cargarAreasDe(bucket: string, clave: string | undefined): Promise<Area[]> {
  if (!clave) return []
  const c = cacheGeo.get(clave)
  if (c) return c
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: clave }))
    let buf = Buffer.from(await r.Body!.transformToByteArray())
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf)
    const areas = JSON.parse(buf.toString('utf8')) as Area[]
    cacheGeo.set(clave, areas)
    return areas
  } catch (e) {
    if ((e as { name?: string }).name === 'NoSuchKey') return []
    throw e
  }
}

/** Todas las fuentes y sus registros (para el panel de estado de las fuentes). */
export async function leerFuentes(tabla: string): Promise<EstadoFuente[]> {
  const a = crearAlmacen(tabla, '')
  const ids: Fuente[] = ['senamhi_met', 'phisis', 'indeci_coen']
  return (await Promise.all(ids.map((i) => a.leerFuente(i)))).filter((x): x is EstadoFuente => !!x)
}

/** Candado para que dos ciclos no corran a la vez (la tarea cada 5 minutos podría solaparse si una tarda). */
export async function tomarCandado(tabla: string, ahora: Date, segundos: number): Promise<boolean> {
  try {
    await db.send(new PutCommand({
      TableName: tabla, Item: { id: 'candado#sincronizacion', vence: ahora.getTime() + segundos * 1000, ttl: Math.floor(ahora.getTime() / 1000) + 3600 },
      ConditionExpression: 'attribute_not_exists(id) OR vence < :ahora', ExpressionAttributeValues: { ':ahora': ahora.getTime() },
    }))
    return true
  } catch (e) {
    if ((e as { name?: string }).name === 'ConditionalCheckFailedException') return false
    throw e
  }
}
export async function soltarCandado(tabla: string) {
  await db.send(new UpdateCommand({ TableName: tabla, Key: { id: 'candado#sincronizacion' }, UpdateExpression: 'SET vence = :c', ExpressionAttributeValues: { ':c': 0 } })).catch(() => undefined)
}
