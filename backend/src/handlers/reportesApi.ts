import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { aplicarVerificacion, comprobarPresencia, CONFIG, type R } from '../reportes/verificacion.js'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { DetectModerationLabelsCommand, RekognitionClient } from '@aws-sdk/client-rekognition'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import {
  buscarDuplicado, coordenadasValidas, esGrado, esTipo, estaVigente, nuevoVencimiento,
  publico, superaLimite, votar, type Perfil, type Reporte,
} from '../reportes/logica.js'
import {
  MAX_BYTES, MIN_BYTES, VIGENCIA_SUBIDA_S, claveFoto, claveValida, cupoDisponible, decidirModeracion, esJpeg, tamañoValido,
} from '../reportes/fotos.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const TABLA = process.env.TABLA_REPORTES!
const BUCKET = process.env.BUCKET_FOTOS!
const s3 = new S3Client({})
const rek = new RekognitionClient({})

type Item = Reporte & { rev: number; ttl: number }

const resp = (status: number, cuerpo: unknown): APIGatewayProxyResultV2 => ({
  statusCode: status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(cuerpo),
})

/** Identidad y rol salen del token verificado por API Gateway, nunca del cuerpo. */
function quien(e: APIGatewayProxyEventV2) {
  const c = (e.requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }).authorizer?.jwt?.claims
  const grupos = String(c?.['cognito:groups'] ?? '')
  const esEmisor = grupos.includes('admin') || grupos.includes('analista')
  const perfil: Perfil = esEmisor || grupos.includes('autoridad') ? 'autoridad' : 'ciudadano'
  return { id: c ? String(c['sub']) : undefined, esEmisor, perfil }
}

async function vigentes(ahora: Date): Promise<Item[]> {
  const r = await db.send(
    new ScanCommand({
      TableName: TABLA,
      FilterExpression: 'venceEn > :ahora',
      ExpressionAttributeValues: { ':ahora': ahora.toISOString() },
    }),
  )
  return ((r.Items ?? []) as Item[]).filter((x) => estaVigente(x, ahora))
}

/** Los reportes se conservan 90 días después de vencer, para estadística y auditoría. */
const HISTORIAL_S = 90 * 86400

/** Límite de verificaciones por cuenta y hora (contador atómico con caducidad). */
async function dentroDelLimite(usuario: string, ahora: Date): Promise<boolean> {
  const r = await db.send(new UpdateCommand({
    TableName: TABLA, Key: { id: `rl#${usuario}#${ahora.toISOString().slice(0, 13)}` },
    UpdateExpression: 'ADD n :uno SET #ttl = :t', ExpressionAttributeNames: { '#ttl': 'ttl' }, ExpressionAttributeValues: { ':uno': 1, ':t': Math.floor(ahora.getTime() / 1000) + 7200 },
    ReturnValues: 'UPDATED_NEW',
  }))
  return Number(r.Attributes?.n ?? 1) <= CONFIG.maxVerificacionesPorHora
}

async function guardar(item: Item, revAnterior: number | null) {
  await db.send(
    new PutCommand({
      TableName: TABLA,
      Item: { ...item, rev: (revAnterior ?? 0) + 1 },
      ...(revAnterior === null
        ? { ConditionExpression: 'attribute_not_exists(id)' }
        : { ConditionExpression: 'rev = :r', ExpressionAttributeValues: { ':r': revAnterior } }),
    }),
  )
}

export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const { id: yo, esEmisor, perfil } = quien(e)
    const metodo = e.requestContext.http.method
    const ruta = e.rawPath
    const ahora = new Date()

    // Direcciones temporales (5 min) para ver las fotos de un reporte vigente y no oculto
    const ver = ruta.match(/^\/reportes\/([0-9a-f-]{36})\/fotos$/)
    if (metodo === 'GET' && ver) {
      const r = (await db.send(new GetCommand({ TableName: TABLA, Key: { id: ver[1] } }))).Item as Item | undefined
      if (!r || !estaVigente(r, ahora)) return resp(404, { error: 'Ese reporte ya no está disponible.' })
      const urls = await Promise.all((r.fotos ?? []).map((Key) => getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key }), { expiresIn: 300 })))
      return resp(200, { fotos: urls })
    }

    // Lista pública (sin datos personales) o con "mis votos" si hay sesión
    if (metodo === 'GET' && (ruta === '/reportes' || ruta === '/usuario/reportes')) {
      const lista = await vigentes(ahora)
      return resp(200, { reportes: lista.map((r) => publico(r, yo)), ahora: ahora.toISOString() })
    }

    if (!yo) return resp(401, { error: 'Inicia sesión para continuar.' })

    // Crear reporte
    if (metodo === 'POST' && ruta === '/usuario/reportes') {
      const b = JSON.parse(e.body ?? '{}') as { tipo?: unknown; grado?: unknown; lat?: unknown; lon?: unknown }
      if (!esTipo(b.tipo)) return resp(400, { error: 'Tipo de reporte inválido.' })
      if (!esGrado(b.grado)) return resp(400, { error: 'El grado debe ser 1, 2, 3 o 4.' })
      if (!coordenadasValidas(b.lat, b.lon)) return resp(400, { error: 'La ubicación debe estar dentro del Perú.' })
      const lat = b.lat as number
      const lon = b.lon as number

      const lista = await vigentes(ahora)
      if (superaLimite(yo, lista, ahora)) return resp(429, { error: 'Llegaste al límite de reportes por hora. Intenta más tarde.' })

      // Si ya existe uno igual muy cerca, cuenta como confirmación
      const dup = buscarDuplicado({ tipo: b.tipo, lat, lon }, lista, ahora) as Item | null
      if (dup) {
        const nuevo = votar(dup, yo, 'confirma', ahora)
        await guardar({ ...(nuevo as Item), ttl: dup.ttl }, dup.rev)
        return resp(200, { reporte: publico(nuevo, yo), duplicado: true })
      }

      const creadoEn = ahora.toISOString()
      const item: Item = {
        id: randomUUID(), tipo: b.tipo, grado: b.grado, lat, lon, creadoEn, venceEn: nuevoVencimiento(creadoEn),
        usuario: yo, perfil, confirman: [], niegan: [], verificado: false, oculto: false,
        rev: 0, ttl: Math.floor(Date.parse(nuevoVencimiento(creadoEn)) / 1000) + HISTORIAL_S,
      }
      await guardar(item, null)
      return resp(201, { reporte: publico(item, yo), duplicado: false })
    }

    // ---- Fotos: solo quien creó el reporte puede agregarlas ----
    const f = ruta.match(/^\/usuario\/reportes\/([0-9a-f-]{36})\/fotos\/(solicitar|confirmar)$/)
    if (metodo === 'POST' && f) {
      const actual = (await db.send(new GetCommand({ TableName: TABLA, Key: { id: f[1] } }))).Item as Item | undefined
      if (!actual || !estaVigente(actual, ahora)) return resp(404, { error: 'Ese reporte ya no está disponible.' })
      if (actual.usuario !== yo) return resp(403, { error: 'Solo quien creó el reporte puede agregar fotos.' })
      const cupo = cupoDisponible((actual.fotos ?? []).length)
      const b = JSON.parse(e.body ?? '{}') as { cantidad?: unknown; claves?: unknown }

      if (f[2] === 'solicitar') {
        const n = Math.min(Number(b.cantidad) || 0, cupo)
        if (n < 1) return resp(409, { error: 'Este reporte ya tiene el máximo de fotos.' })
        const permisos = await Promise.all(Array.from({ length: n }, async () => {
          const Key = claveFoto(actual.id, randomUUID())
          const p = await createPresignedPost(s3, {
            Bucket: BUCKET, Key, Expires: VIGENCIA_SUBIDA_S,
            // S3 mismo rechaza lo que no cumpla: tipo JPEG y tamaño entre 1 KB y 3 MB
            Conditions: [['content-length-range', MIN_BYTES, MAX_BYTES], ['eq', '$Content-Type', 'image/jpeg']],
            Fields: { 'Content-Type': 'image/jpeg' },
          })
          return { clave: Key, url: p.url, campos: p.fields }
        }))
        return resp(200, { permisos })
      }

      // confirmar: se revisa lo que realmente llegó a S3
      const claves = Array.isArray(b.claves) ? b.claves.slice(0, cupo) : []
      const aceptadas: string[] = []
      const rechazadas: { clave: string; motivo: string }[] = []
      for (const clave of claves) {
        if (!claveValida(actual.id, clave)) { rechazadas.push({ clave: String(clave), motivo: 'Clave inválida.' }); continue }
        const quitar = () => s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: clave })).catch(() => undefined)
        try {
          const cab = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: clave }))
          if (!tamañoValido(cab.ContentLength)) { await quitar(); rechazadas.push({ clave, motivo: 'La foto es demasiado grande o está vacía.' }); continue }
          const ini = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: clave, Range: 'bytes=0-11' }))
          if (!esJpeg(await ini.Body!.transformToByteArray())) { await quitar(); rechazadas.push({ clave, motivo: 'El archivo no es una imagen válida.' }); continue }
          // Si no se puede revisar, NO se publica (falla cerrado)
          const rev = await rek.send(new DetectModerationLabelsCommand({ Image: { S3Object: { Bucket: BUCKET, Name: clave } }, MinConfidence: 60 }))
          const dec = decidirModeracion(rev.ModerationLabels ?? [])
          if (!dec.permitida) { await quitar(); rechazadas.push({ clave, motivo: dec.motivo ?? 'Foto no permitida.' }); continue }
          aceptadas.push(clave)
        } catch (err) {
          console.error(JSON.stringify({ evento: 'fallo_revision_foto', error: (err as Error).name }))
          await quitar()
          rechazadas.push({ clave, motivo: 'No pudimos revisar la foto ahora. Intenta más tarde.' })
        }
      }
      if (aceptadas.length) await guardar({ ...actual, fotos: [...(actual.fotos ?? []), ...aceptadas] } as Item, actual.rev)
      return resp(200, { aceptadas: aceptadas.length, rechazadas })
    }

    // ---- Validación comunitaria: "¿Esta situación continúa ocurriendo?" (solo cerca, con GPS, una vez por cuenta) ----
    const ver2 = ruta.match(/^\/usuario\/reportes\/([0-9a-f-]{36})\/verificar$/)
    if (metodo === 'POST' && ver2) {
      const b = JSON.parse(e.body ?? '{}') as { respuesta?: unknown; lat?: unknown; lon?: unknown; precision?: unknown; t?: unknown }
      if (b.respuesta !== 'sigue' && b.respuesta !== 'ya_no' && b.respuesta !== 'incorrecta') return resp(400, { error: 'Respuesta inválida.' })
      if (!(await dentroDelLimite(yo, ahora))) return resp(429, { error: 'Hiciste muchas verificaciones seguidas. Intenta más tarde.' })
      // Lectura y escritura con control de versión: si dos personas confirman a la vez, se reintenta sobre el dato nuevo
      for (let intento = 0; intento < 4; intento++) {
        const actual = (await db.send(new GetCommand({ TableName: TABLA, Key: { id: ver2[1] } }))).Item as (Item & R) | undefined
        if (!actual || !estaVigente(actual, ahora)) return resp(404, { error: 'Ese reporte ya no está activo.' })
        const p = comprobarPresencia(actual, { lat: Number(b.lat), lon: Number(b.lon), precision: Number(b.precision), t: Number(b.t) }, ahora)
        if (!p.ok) return resp(403, { error: p.motivo })
        let nuevo: R
        try { nuevo = aplicarVerificacion(actual, yo, b.respuesta, p.dist, Number(b.precision), ahora) } catch (err) { return resp(409, { error: (err as Error).message }) }
        try {
          await guardar({ ...(nuevo as Item), ttl: Math.max(actual.ttl ?? 0, Math.floor(Date.parse(nuevo.venceEn) / 1000) + HISTORIAL_S) }, actual.rev)
        } catch (err) {
          if ((err as Error).name === 'ConditionalCheckFailedException') continue
          throw err
        }
        return resp(200, { reporte: publico(nuevo, yo), extendido: b.respuesta === 'sigue', retirado: !!nuevo.resuelto })
      }
      return resp(409, { error: 'Mucha gente está verificando a la vez. Intenta de nuevo.' })
    }

    const m = ruta.match(/^\/usuario\/reportes\/([0-9a-f-]{36})\/(voto|moderar)$/)
    if (metodo === 'POST' && m) {
      const actual = (await db.send(new GetCommand({ TableName: TABLA, Key: { id: m[1] } }))).Item as Item | undefined
      if (!actual || !estaVigente(actual, ahora)) return resp(404, { error: 'Ese reporte ya no está disponible.' })
      const b = JSON.parse(e.body ?? '{}') as { voto?: string; accion?: string }

      // El voto sin GPS ya no se acepta: la confirmación se hace con /verificar, desde cerca
      if (m[2] === 'voto') { void b.voto; return resp(410, { error: 'Actualiza la aplicación: ahora se verifica desde cerca con el GPS.' }) }

      // Moderación: solo emisores (analista o administrador), validado aquí en el servidor
      if (!esEmisor) return resp(403, { error: 'Solo quienes emiten boletines pueden moderar reportes.' })
      if (b.accion !== 'verificar' && b.accion !== 'ocultar') return resp(400, { error: 'Acción inválida.' })
      const nuevo: Item = { ...actual, verificado: b.accion === 'verificar' ? true : actual.verificado, oculto: b.accion === 'ocultar' }
      await guardar(nuevo, actual.rev)
      return resp(200, { reporte: publico(nuevo, yo) })
    }

    return resp(404, { error: 'Ruta no encontrada.' })
  } catch (err) {
    if ((err as Error).name === 'ConditionalCheckFailedException') return resp(409, { error: 'El reporte cambió. Intenta de nuevo.' })
    console.error(JSON.stringify({ evento: 'error_reportes', error: String(err) }))
    return resp(500, { error: 'Error interno.' })
  }
}
