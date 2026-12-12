import { ApiGatewayManagementApiClient, GoneException, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DeleteCommand, DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import type { DynamoDBStreamEvent } from 'aws-lambda'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const T = process.env.TABLA_CONEXIONES!
const ws = new ApiGatewayManagementApiClient({ endpoint: process.env.WS_ENDPOINT })

/**
 * Se ejecuta cuando cambia un reporte o una restricción (DynamoDB Streams).
 * Avisa a todos los navegadores conectados. El aviso no lleva datos: solo dice "hubo un cambio".
 * Cada navegador pregunta después si su ruta se ve afectada.
 */
export async function handler(ev: DynamoDBStreamEvent) {
  // Los contadores internos (límite de verificaciones) no son cambios que ver en el mapa
  ev = { ...ev, Records: ev.Records.filter((r) => !String(r.dynamodb?.Keys?.id?.S ?? '').startsWith('rl#')) }
  if (!ev.Records.length) return
  const aviso = JSON.stringify({ t: 'cambio', cuando: new Date().toISOString(), cambios: ev.Records.length })
  let k: Record<string, unknown> | undefined
  let enviados = 0
  do {
    const r = await db.send(new ScanCommand({ TableName: T, ExclusiveStartKey: k }))
    await Promise.all((r.Items ?? []).map(async (c) => {
      try {
        await ws.send(new PostToConnectionCommand({ ConnectionId: c.connectionId, Data: Buffer.from(aviso) }))
        enviados++
      } catch (e) {
        if (e instanceof GoneException) await db.send(new DeleteCommand({ TableName: T, Key: { connectionId: c.connectionId } })) // conexión cerrada
        else console.error(JSON.stringify({ evento: 'fallo_aviso', error: String(e) }))
      }
    }))
    k = r.LastEvaluatedKey
  } while (k)
  console.log(JSON.stringify({ evento: 'aviso_publicado', enviados }))
}
