import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { GetObjectCommand, HeadObjectCommand, S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { MAX_BYTES, MIN_BYTES, VIGENCIA_SUBIDA_S, esJpeg, tamañoValido } from '../reportes/fotos.js'
import {
  ESTADOS_SOLICITUD, MAX_CAPTURAS, MAX_SOLICITUDES_POR_HORA, capturaValida, claveCaptura, claveContacto, codigoSeguimiento, dentroDeVentana,
  esCodigo, iguales, normalizar, validarContacto, validarSolicitud,
} from '../soporte/logica.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const s3 = new S3Client({})
const T_SOP = process.env.TABLA_SOPORTE!
const T_CON = process.env.TABLA_CONTACTOS!
const BUCKET = process.env.BUCKET_FOTOS!

const resp = (s: number, c: unknown, cache = 'no-store'): APIGatewayProxyResultV2 => ({
  statusCode: s,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  body: JSON.stringify(c),
})

function quien(e: APIGatewayProxyEventV2) {
  const c = (e.requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }).authorizer?.jwt?.claims
  const g = String(c?.['cognito:groups'] ?? '')
  return { admin: g.includes('admin'), emisor: g.includes('admin') || g.includes('analista'), id: c ? String(c['sub']) : null }
}

/** Máximo de solicitudes por hora y por conexión. Se guarda solo una huella, no la dirección. */
async function dentroDelLimite(e: APIGatewayProxyEventV2, ahora: Date): Promise<boolean> {
  const huella = createHash('sha256').update(`${e.requestContext.http.sourceIp}|vigia`).digest('hex').slice(0, 24)
  const hora = ahora.toISOString().slice(0, 13)
  const r = await db.send(new UpdateCommand({
    TableName: T_SOP, Key: { codigo: `rl#${huella}#${hora}` },
    UpdateExpression: 'ADD n :uno SET #ttl = :t', ExpressionAttributeNames: { '#ttl': 'ttl' }, ExpressionAttributeValues: { ':uno': 1, ':t': Math.floor(ahora.getTime() / 1000) + 7200 },
    ReturnValues: 'UPDATED_NEW',
  }))
  return Number(r.Attributes?.n ?? 1) <= MAX_SOLICITUDES_POR_HORA
}

export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const m = e.requestContext.http.method
    const ruta = e.rawPath
    const ahora = new Date()
    const cuerpo = () => JSON.parse(e.body ?? '{}') as Record<string, unknown>
    const u = quien(e)

    // ---- Crear una solicitud de soporte (público) ----
    if (m === 'POST' && ruta === '/soporte') {
      const d = validarSolicitud(cuerpo())
      if (typeof d === 'string') return resp(400, { error: d })
      if (!(await dentroDelLimite(e, ahora))) return resp(429, { error: 'Enviaste varias solicitudes seguidas. Intenta de nuevo en una hora.' })
      const n = await db.send(new UpdateCommand({ TableName: T_SOP, Key: { codigo: `_contador-${ahora.getUTCFullYear()}` }, UpdateExpression: 'ADD n :uno', ExpressionAttributeValues: { ':uno': 1 }, ReturnValues: 'UPDATED_NEW' }))
      const codigo = codigoSeguimiento(ahora.getUTCFullYear(), Number(n.Attributes?.n ?? 1))
      const token = randomBytes(24).toString('hex')
      await db.send(new PutCommand({
        TableName: T_SOP, ConditionExpression: 'attribute_not_exists(codigo)',
        Item: { codigo, token, ...d, estado: 'nuevo', capturas: [], creadoEn: ahora.toISOString(), actualizadoEn: ahora.toISOString() },
      }))
      return resp(201, { codigo, token, creadoEn: ahora.toISOString() })
    }

    // ---- Capturas de pantalla: solo con la clave que recibió quien creó la solicitud ----
    const cap = ruta.match(/^\/soporte\/(SOP-\d{4}-\d{6})\/capturas\/(solicitar|confirmar)$/)
    if (m === 'POST' && cap) {
      const b = cuerpo()
      const item = (await db.send(new GetCommand({ TableName: T_SOP, Key: { codigo: cap[1] } }))).Item as { token: string; capturas: string[]; creadoEn: string } | undefined
      if (!item || typeof b.token !== 'string' || !iguales(item.token, b.token)) return resp(403, { error: 'No se puede adjuntar a esta solicitud.' })
      if (!dentroDeVentana(item.creadoEn, ahora)) return resp(409, { error: 'Pasó el tiempo para adjuntar capturas a esta solicitud.' })
      const cupo = Math.max(0, MAX_CAPTURAS - item.capturas.length)

      if (cap[2] === 'solicitar') {
        const n = Math.min(Number(b.cantidad) || 0, cupo)
        if (n < 1) return resp(409, { error: 'Esta solicitud ya tiene el máximo de capturas.' })
        const permisos = await Promise.all(Array.from({ length: n }, async () => {
          const Key = claveCaptura(cap[1], randomUUID())
          const p = await createPresignedPost(s3, { Bucket: BUCKET, Key, Expires: VIGENCIA_SUBIDA_S, Conditions: [['content-length-range', MIN_BYTES, MAX_BYTES], ['eq', '$Content-Type', 'image/jpeg']], Fields: { 'Content-Type': 'image/jpeg' } })
          return { clave: Key, url: p.url, campos: p.fields }
        }))
        return resp(200, { permisos })
      }

      const aceptadas: string[] = []
      for (const clave of (Array.isArray(b.claves) ? b.claves : []).slice(0, cupo)) {
        if (!capturaValida(cap[1], clave)) continue
        try {
          const cab = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: clave }))
          const ini = await (await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: clave, Range: 'bytes=0-11' }))).Body!.transformToByteArray()
          if (tamañoValido(cab.ContentLength) && esJpeg(ini)) aceptadas.push(clave)
          else await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: clave }))
        } catch { /* la captura no llegó: se ignora */ }
      }
      if (aceptadas.length) await db.send(new UpdateCommand({ TableName: T_SOP, Key: { codigo: cap[1] }, UpdateExpression: 'SET capturas = list_append(capturas, :c)', ExpressionAttributeValues: { ':c': aceptadas } }))
      return resp(200, { aceptadas: aceptadas.length })
    }

    // ---- Seguimiento por número (solo muestra el estado y la respuesta pública) ----
    if (m === 'GET' && ruta === '/soporte/seguimiento') {
      const codigo = (e.queryStringParameters?.codigo ?? '').trim().toUpperCase()
      if (!esCodigo(codigo)) return resp(400, { error: 'El número de seguimiento tiene el formato SOP-2026-000123.' })
      const it = (await db.send(new GetCommand({ TableName: T_SOP, Key: { codigo } }))).Item as { tipo: string; estado: string; creadoEn: string; actualizadoEn: string; respuesta?: string } | undefined
      if (!it) return resp(404, { error: 'No encontramos ese número.' })
      return resp(200, { codigo, tipo: it.tipo, estado: it.estado, creadoEn: it.creadoEn, actualizadoEn: it.actualizadoEn, respuesta: it.respuesta ?? null })
    }

    // ---- Serenazgo por distrito: solo números registrados con su fuente oficial ----
    if (m === 'GET' && ruta === '/contactos/serenazgo') {
      const depto = e.queryStringParameters?.departamento ?? ''
      const candidatos = (e.queryStringParameters?.candidatos ?? '').split('|').map((x) => x.trim()).filter(Boolean).slice(0, 6)
      for (const c of candidatos) {
        const it = (await db.send(new GetCommand({ TableName: T_CON, Key: { clave: claveContacto(depto, c) } }))).Item
        if (it) return resp(200, { contacto: { distrito: it.distrito, departamento: it.departamento, telefono: it.telefono, fuenteUrl: it.fuenteUrl, verificadoEn: it.verificadoEn } }, 'public, max-age=300')
      }
      return resp(200, { contacto: null }, 'public, max-age=300')
    }

    // ---- Administración (requiere sesión; el rol se valida aquí) ----
    if (ruta.startsWith('/gestion/')) {
      if (!u.emisor) return resp(403, { error: 'No tienes permiso.' })

      if (m === 'GET' && ruta === '/gestion/soporte') {
        const r = await db.send(new ScanCommand({ TableName: T_SOP, FilterExpression: 'attribute_exists(tipo)' }))
        const items = ((r.Items ?? []) as { codigo: string; capturas?: string[]; creadoEn: string }[]).sort((a, b) => b.creadoEn.localeCompare(a.creadoEn)).slice(0, 100)
        const salida = await Promise.all(items.map(async (i) => {
          const { token: _t, ...resto } = i as typeof i & { token?: string }
          const urls = await Promise.all((i.capturas ?? []).map((Key) => getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key }), { expiresIn: 300 })))
          return { ...resto, capturas: urls }
        }))
        return resp(200, { solicitudes: salida })
      }

      const est = ruta.match(/^\/gestion\/soporte\/(SOP-\d{4}-\d{6})\/estado$/)
      if (m === 'POST' && est) {
        const b = cuerpo()
        if (!(ESTADOS_SOLICITUD as readonly string[]).includes(b.estado as string)) return resp(400, { error: 'Estado inválido.' })
        const respuesta = typeof b.respuesta === 'string' ? b.respuesta.trim().slice(0, 1000) : undefined
        await db.send(new UpdateCommand({
          TableName: T_SOP, Key: { codigo: est[1] }, ConditionExpression: 'attribute_exists(tipo)',
          UpdateExpression: respuesta ? 'SET estado = :e, actualizadoEn = :t, respuesta = :r' : 'SET estado = :e, actualizadoEn = :t',
          ExpressionAttributeValues: { ':e': b.estado, ':t': ahora.toISOString(), ...(respuesta ? { ':r': respuesta } : {}) },
        }))
        return resp(200, { ok: true })
      }

      if (m === 'POST' && ruta === '/gestion/contactos') {
        if (!u.admin) return resp(403, { error: 'Solo el administrador registra contactos.' })
        const c = validarContacto(cuerpo(), ahora)
        if (typeof c === 'string') return resp(400, { error: c })
        await db.send(new PutCommand({ TableName: T_CON, Item: { clave: claveContacto(c.departamento, c.distrito), tipo: 'serenazgo', ...c, registradoPor: u.id, registradoEn: ahora.toISOString() } }))
        return resp(201, { ok: true, clave: normalizar(c.distrito) })
      }
    }

    return resp(404, { error: 'Ruta no encontrada.' })
  } catch (err) {
    if ((err as Error).name === 'ConditionalCheckFailedException') return resp(404, { error: 'No existe.' })
    console.error(JSON.stringify({ evento: 'error_soporte', error: String(err) }))
    return resp(500, { error: 'No pudimos registrar tu solicitud ahora. Intenta de nuevo.' })
  }
}
