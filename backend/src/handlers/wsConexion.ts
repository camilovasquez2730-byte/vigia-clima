import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DeleteCommand, DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const T = process.env.TABLA_CONEXIONES!

/** $connect, $disconnect y $default del WebSocket. Las conexiones son anónimas y solo reciben avisos públicos. */
export async function handler(e: { requestContext: { routeKey: string; connectionId: string } }) {
  const { routeKey, connectionId } = e.requestContext
  if (routeKey === '$connect') {
    await db.send(new PutCommand({ TableName: T, Item: { connectionId, ttl: Math.floor(Date.now() / 1000) + 3 * 3600 } }))
  } else if (routeKey === '$disconnect') {
    await db.send(new DeleteCommand({ TableName: T, Key: { connectionId } }))
  }
  return { statusCode: 200, body: 'ok' }
}
