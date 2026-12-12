import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2'
import type { SQSBatchResponse, SQSEvent } from 'aws-lambda'
import { cuerpoCorreoHtml, escaparHtml } from '../boletines/envio.js'
import type { Boletin, Destinatario } from '../boletines/tipos.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const ses = new SESv2Client({})
const T_BOL = process.env.TABLA_BOLETINES!
const T_DEST = process.env.TABLA_DESTINATARIOS!
const T_ENV = process.env.TABLA_ENVIOS!
const REMITENTE = process.env.REMITENTE!
const CONFIG_SET = process.env.CONFIG_SET!
const APP_URL = process.env.APP_URL ?? 'http://localhost:5173'

interface Mensaje { clave: string; codigo: string; version: number; destinatarioId: string; modo: 'prueba' | 'operativo' }

/** Errores de SES que no mejoran al reintentar (correo no verificado, rechazado, etc.). */
const SIN_REINTENTO = ['MessageRejected', 'MailFromDomainNotVerifiedException', 'NotFoundException', 'BadRequestException']

export async function handler(ev: SQSEvent): Promise<SQSBatchResponse> {
  const fallidos: { itemIdentifier: string }[] = []

  for (const rec of ev.Records) {
    const m = JSON.parse(rec.body) as Mensaje
    const ahora = new Date().toISOString()
    try {
      // Reclamar el envío. Si otro intento ya lo tomó o lo terminó, no se manda otra vez.
      try {
        await db.send(new UpdateCommand({
          TableName: T_ENV, Key: { clave: m.clave },
          ConditionExpression: '#e IN (:cola, :err)',
          UpdateExpression: 'SET #e = :env, actualizadoEn = :t ADD intentos :uno',
          ExpressionAttributeNames: { '#e': 'estado' },
          ExpressionAttributeValues: { ':cola': 'en_cola', ':err': 'error', ':env': 'enviando', ':t': ahora, ':uno': 1 },
        }))
      } catch (e) {
        if ((e as Error).name === 'ConditionalCheckFailedException') continue // ya se envió o está en curso
        throw e
      }

      const b = (await db.send(new GetCommand({ TableName: T_BOL, Key: { codigo: m.codigo, version: m.version } }))).Item as Boletin | undefined
      const d = (await db.send(new GetCommand({ TableName: T_DEST, Key: { id: m.destinatarioId } }))).Item as Destinatario | undefined
      if (!b || !d || !d.activo) throw Object.assign(new Error('Boletín o destinatario no disponible'), { name: 'BadRequestException' })
      // Revisión final antes de salir: un boletín cancelado o vencido no se manda
      if (b.estado === 'cancelado' || b.estado === 'vencido') throw Object.assign(new Error(`Boletín ${b.estado}`), { name: 'BadRequestException' })

      const prefijo = m.modo === 'prueba' ? '[PRUEBA] ' : ''
      const html = (m.modo === 'prueba' ? '<p><b>Este es un correo de PRUEBA. No es una alerta real.</b></p>' : '') + cuerpoCorreoHtml(b, `${APP_URL}/boletines/${b.codigo}`)
      const r = await ses.send(new SendEmailCommand({
        FromEmailAddress: REMITENTE,
        Destination: { ToAddresses: [d.correo] },
        ConfigurationSetName: CONFIG_SET,
        Content: { Simple: {
          Subject: { Data: `${prefijo}${b.titulo}`.slice(0, 200), Charset: 'UTF-8' },
          Body: {
            Html: { Data: html, Charset: 'UTF-8' },
            Text: { Data: `${prefijo}${b.titulo}\nCódigo ${b.codigo} v${b.version}. Nivel: ${b.nivel}.\n${b.motivo}\nDetalle: ${APP_URL}/boletines/${b.codigo}\nHerramienta de apoyo. No reemplaza los avisos oficiales de SENAMHI.`, Charset: 'UTF-8' },
          },
        } },
      }))

      await db.send(new UpdateCommand({
        TableName: T_ENV, Key: { clave: m.clave },
        UpdateExpression: 'SET #e = :ok, messageId = :id, actualizadoEn = :t',
        ExpressionAttributeNames: { '#e': 'estado' },
        ExpressionAttributeValues: { ':ok': 'aceptado_ses', ':id': r.MessageId, ':t': new Date().toISOString() },
      }))
    } catch (e) {
      const nombre = (e as Error).name
      console.error(JSON.stringify({ evento: 'fallo_envio', clave: m.clave, error: nombre, mensaje: escaparHtml(String((e as Error).message)).slice(0, 200) }))
      await db.send(new UpdateCommand({
        TableName: T_ENV, Key: { clave: m.clave },
        UpdateExpression: 'SET #e = :err, detalle = :d, actualizadoEn = :t',
        ExpressionAttributeNames: { '#e': 'estado' },
        ExpressionAttributeValues: { ':err': 'error', ':d': nombre, ':t': new Date().toISOString() },
      })).catch(() => undefined)
      // Errores permanentes no se reintentan. Los temporales vuelven a la cola y, tras 3 intentos, van a la cola de errores.
      if (!SIN_REINTENTO.includes(nombre)) fallidos.push({ itemIdentifier: rec.messageId })
    }
  }
  return { batchItemFailures: fallidos }
}
