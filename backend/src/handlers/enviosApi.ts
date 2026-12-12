import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { SendMessageBatchCommand, SQSClient } from '@aws-sdk/client-sqs'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { enmascararCorreo, validarDestinatario } from '../boletines/destinatarios.js'
import { claveEnvio, elegirDestinatarios, pendientes, type ModoEnvio } from '../boletines/envio.js'
import type { Boletin, Destinatario } from '../boletines/tipos.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const sqs = new SQSClient({})
const T_BOL = process.env.TABLA_BOLETINES!
const T_DEST = process.env.TABLA_DESTINATARIOS!
const T_ENV = process.env.TABLA_ENVIOS!
const COLA = process.env.COLA_URL!
/** Interruptor de seguridad: sin "true" no se envía a autoridades reales, aunque el boletín esté aprobado. */
const OPERATIVO_ACTIVO = process.env.MODO_OPERATIVO === 'true'

const resp = (s: number, c: unknown): APIGatewayProxyResultV2 => ({
  statusCode: s,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(c),
})

/** El rol viene del token verificado por API Gateway. */
function rolDe(e: APIGatewayProxyEventV2): { id: string; admin: boolean; emisor: boolean } {
  const c = (e.requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }).authorizer?.jwt?.claims
  const g = String(c?.['cognito:groups'] ?? '')
  return { id: String(c?.['sub'] ?? ''), admin: g.includes('admin'), emisor: g.includes('admin') || g.includes('analista') }
}

async function ultimaVersion(codigo: string): Promise<Boletin | null> {
  const r = await db.send(new QueryCommand({
    TableName: T_BOL, KeyConditionExpression: 'codigo = :c',
    ExpressionAttributeValues: { ':c': codigo }, ScanIndexForward: false, Limit: 1,
  }))
  return (r.Items?.[0] as Boletin | undefined) ?? null
}

const todosDestinatarios = async () => ((await db.send(new ScanCommand({ TableName: T_DEST }))).Items ?? []) as Destinatario[]

export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const u = rolDe(e)
    const m = e.requestContext.http.method
    const ruta = e.rawPath
    const cuerpo = () => JSON.parse(e.body ?? '{}') as Record<string, unknown>

    // ---- Directorio de autoridades (solo administrador) ----
    if (ruta.startsWith('/gestion/destinatarios')) {
      if (!u.admin) return resp(403, { error: 'Solo el administrador gestiona el directorio.' })

      if (m === 'GET') {
        const lista = await todosDestinatarios()
        return resp(200, { destinatarios: lista.map((d) => ({ ...d, correo: d.correo })) })
      }
      if (m === 'POST' && ruta === '/gestion/destinatarios') {
        const d = validarDestinatario(cuerpo(), randomUUID())
        if (typeof d === 'string') return resp(400, { error: d })
        await db.send(new PutCommand({ TableName: T_DEST, Item: d }))
        return resp(201, d)
      }
      const a = ruta.match(/^\/gestion\/destinatarios\/([0-9a-f-]{36})\/(verificar|desactivar|activar)$/)
      if (m === 'POST' && a) {
        const campo = a[2] === 'verificar' ? 'correoVerificado' : 'activo'
        const valor = a[2] !== 'desactivar'
        await db.send(new UpdateCommand({
          TableName: T_DEST, Key: { id: a[1] }, ConditionExpression: 'attribute_exists(id)',
          UpdateExpression: 'SET #c = :v', ExpressionAttributeNames: { '#c': campo }, ExpressionAttributeValues: { ':v': valor },
        }))
        return resp(200, { ok: true })
      }
    }

    // ---- Envíos de un boletín ----
    const b = ruta.match(/^\/gestion\/boletines\/([A-Z0-9-]+)\/(enviar|envios)$/)
    if (b) {
      if (!u.emisor) return resp(403, { error: 'No tienes permiso.' })
      const boletin = await ultimaVersion(b[1])
      if (!boletin) return resp(404, { error: 'Boletín no encontrado.' })

      if (m === 'GET' && b[2] === 'envios') {
        const r = await db.send(new ScanCommand({
          TableName: T_ENV, FilterExpression: 'codigo = :c', ExpressionAttributeValues: { ':c': b[1] },
        }))
        const items = (r.Items ?? []) as { clave: string; correo: string; estado: string; version: number; actualizadoEn: string; modo: string; detalle?: string }[]
        return resp(200, { envios: items.map((i) => ({ estado: i.estado, version: i.version, modo: i.modo, actualizadoEn: i.actualizadoEn, detalle: i.detalle, correo: enmascararCorreo(i.correo) })) })
      }

      if (m === 'POST' && b[2] === 'enviar') {
        if (!u.admin) return resp(403, { error: 'Solo el administrador puede enviar boletines.' })
        const modo = cuerpo().modo as ModoEnvio
        if (modo !== 'prueba' && modo !== 'operativo') return resp(400, { error: 'Modo inválido.' })
        if (boletin.estado === 'cancelado' || boletin.estado === 'vencido') return resp(409, { error: 'Este boletín está cancelado o vencido.' })
        if (modo === 'operativo') {
          if (!OPERATIVO_ACTIVO) return resp(409, { error: 'El envío a autoridades reales está desactivado en este entorno. Solo se permite enviar pruebas.' })
          if (boletin.esSimulado) return resp(409, { error: 'Este boletín viene de una regla simulada y no se envía a autoridades.' })
          if (boletin.estado !== 'aprobado') return resp(409, { error: 'El boletín debe estar aprobado antes de enviarse.' })
        }

        const lista = elegirDestinatarios(boletin, await todosDestinatarios(), modo)
        // Quién ya recibió esta versión (evita duplicados al reintentar)
        const previos = new Set<string>()
        for (const d of lista) {
          const k = claveEnvio(boletin, d)
          const r = await db.send(new QueryCommand({ TableName: T_ENV, KeyConditionExpression: 'clave = :k', ExpressionAttributeValues: { ':k': k }, Limit: 1 }))
          const est = (r.Items?.[0] as { estado?: string } | undefined)?.estado
          if (est && ['aceptado_ses', 'entregado', 'rebote', 'queja', 'en_cola', 'enviando'].includes(est)) previos.add(k)
        }
        const porEnviar = pendientes(boletin, lista, previos)
        const ahora = new Date().toISOString()

        for (let i = 0; i < porEnviar.length; i += 10) {
          const lote = porEnviar.slice(i, i + 10)
          for (const d of lote) {
            await db.send(new PutCommand({ TableName: T_ENV, Item: {
              clave: claveEnvio(boletin, d), codigo: boletin.codigo, version: boletin.version, correo: d.correo,
              estado: 'en_cola', modo, intentos: 0, actualizadoEn: ahora, ttl: Math.floor(Date.now() / 1000) + 90 * 86400,
            } }))
          }
          await sqs.send(new SendMessageBatchCommand({
            QueueUrl: COLA,
            Entries: lote.map((d, j) => ({ Id: String(j), MessageBody: JSON.stringify({ clave: claveEnvio(boletin, d), codigo: boletin.codigo, version: boletin.version, destinatarioId: d.id, modo }) })),
          }))
        }
        return resp(202, { encolados: porEnviar.length, yaEnviados: lista.length - porEnviar.length, sinDestinatario: lista.length === 0, modo })
      }
    }

    return resp(404, { error: 'Ruta no encontrada.' })
  } catch (err) {
    if ((err as Error).name === 'ConditionalCheckFailedException') return resp(404, { error: 'No existe.' })
    console.error(JSON.stringify({ evento: 'error_envios', error: String(err) }))
    return resp(500, { error: 'Error interno.' })
  }
}
