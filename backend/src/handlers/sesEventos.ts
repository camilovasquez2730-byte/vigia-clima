import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { SNSEvent } from 'aws-lambda'
import { estadoDesdeEventoSes } from '../boletines/destinatarios.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const T_ENV = process.env.TABLA_ENVIOS!

/** Recibe de SNS los eventos de SES (entregado, rebote, queja) y actualiza el envío. */
export async function handler(ev: SNSEvent) {
  for (const r of ev.Records) {
    const e = JSON.parse(r.Sns.Message) as { eventType?: string; bounce?: { bounceType?: string }; mail?: { messageId?: string } }
    const nuevo = estadoDesdeEventoSes(e)
    const id = e.mail?.messageId
    if (!nuevo || !id) continue
    const q = await db.send(new QueryCommand({
      TableName: T_ENV, IndexName: 'porMensaje',
      KeyConditionExpression: 'messageId = :m', ExpressionAttributeValues: { ':m': id },
    }))
    for (const it of q.Items ?? []) {
      await db.send(new UpdateCommand({
        TableName: T_ENV, Key: { clave: it.clave },
        UpdateExpression: 'SET #e = :s, detalle = :d, actualizadoEn = :t',
        ExpressionAttributeNames: { '#e': 'estado' },
        ExpressionAttributeValues: { ':s': nuevo.estado, ':d': nuevo.detalle ?? null, ':t': new Date().toISOString() },
      }))
    }
  }
}
