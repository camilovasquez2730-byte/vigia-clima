import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { ErrorPermiso, ErrorTransicion, aplicarAccion, vencerSiCorresponde } from '../boletines/estados.js'
import { generarBorrador } from '../boletines/generar.js'
import type { Boletin, Rol } from '../boletines/tipos.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const T_BOL = process.env.TABLA_BOLETINES!
const T_ALERTAS = process.env.TABLA_ALERTAS!

const resp = (status: number, cuerpo: unknown): APIGatewayProxyResultV2 => ({
  statusCode: status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(cuerpo),
})

/** El rol sale del token verificado por API Gateway, nunca del cuerpo de la solicitud. */
function usuarioDe(e: APIGatewayProxyEventV2): { id: string; rol: Rol } {
  const claims = (e.requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }).authorizer?.jwt?.claims
  if (!claims) return { id: 'anonimo', rol: 'visitante' }
  // "cognito:groups" llega como texto, por ejemplo "[admin]"
  const grupos = String(claims['cognito:groups'] ?? '')
  const rol: Rol = grupos.includes('admin') ? 'admin' : grupos.includes('analista') ? 'analista' : 'visitante'
  return { id: String(claims['sub'] ?? 'desconocido'), rol }
}

async function versionActual(codigo: string): Promise<Boletin | null> {
  const r = await db.send(
    new QueryCommand({
      TableName: T_BOL,
      KeyConditionExpression: 'codigo = :c',
      ExpressionAttributeValues: { ':c': codigo },
      ScanIndexForward: false,
      Limit: 1,
    }),
  )
  return (r.Items?.[0] as Boletin | undefined) ?? null
}

async function todos(): Promise<Boletin[]> {
  const r = await db.send(new ScanCommand({ TableName: T_BOL, FilterExpression: 'attribute_exists(titulo)' }))
  const items = (r.Items ?? []) as Boletin[]
  const ultimos = new Map<string, Boletin>()
  for (const b of items) {
    const p = ultimos.get(b.codigo)
    if (!p || b.version > p.version) ultimos.set(b.codigo, b)
  }
  return [...ultimos.values()]
    .map((b) => vencerSiCorresponde(b, new Date()))
    .sort((a, b) => b.emision.localeCompare(a.emision))
}

const PUBLICOS = new Set(['aprobado', 'enviado', 'vencido'])
const ACCIONES = new Set(['pedir_revision', 'devolver', 'aprobar', 'marcar_enviado', 'cancelar'])

export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const { rol, id } = usuarioDe(e)
    const metodo = e.requestContext.http.method
    const ruta = e.rawPath
    const ahora = new Date()

    // Público: solo boletines aprobados, enviados o vencidos
    if (metodo === 'GET' && ruta === '/boletines') {
      return resp(200, { boletines: (await todos()).filter((b) => PUBLICOS.has(b.estado)) })
    }

    // Gestión: requiere analista o admin (el autorizador JWT ya exige sesión)
    if (ruta.startsWith('/gestion')) {
      if (rol === 'visitante') throw new ErrorPermiso('No tienes permiso para gestionar boletines.')

      if (metodo === 'GET' && ruta === '/gestion/boletines') return resp(200, { boletines: await todos(), rol })

      if (metodo === 'POST' && ruta === '/gestion/generar') {
        const ubigeo = JSON.parse(e.body ?? '{}').ubigeo as string
        if (!/^\d{6}$/.test(ubigeo ?? '')) return resp(400, { error: 'ubigeo inválido' })
        const a = (await db.send(new GetCommand({ TableName: T_ALERTAS, Key: { ubigeo } }))).Item
        if (!a) return resp(404, { error: 'Sin datos para esta ubicación.' })
        const seq = await db.send(
          new UpdateCommand({
            TableName: T_BOL,
            Key: { codigo: `_contador-${ahora.getUTCFullYear()}`, version: 0 },
            UpdateExpression: 'ADD n :uno',
            ExpressionAttributeValues: { ':uno': 1 },
            ReturnValues: 'UPDATED_NEW',
          }),
        )
        const b = generarBorrador({
          clasificacion: a as never,
          ubigeo,
          localidad: String(a.nombre),
          horaConsulta: String(a.actualizadoEn),
          proveedor: 'Open-Meteo',
          secuencia: Number(seq.Attributes?.n ?? 1),
          usuario: id,
          ahora,
        })
        if (!b) return resp(422, { error: 'El nivel actual no amerita un boletín (se necesita vigilancia o más, con datos vigentes).' })
        await db.send(new PutCommand({ TableName: T_BOL, Item: b }))
        return resp(201, b)
      }

      const m = ruta.match(/^\/gestion\/boletines\/([A-Z0-9-]+)\/accion$/)
      if (metodo === 'POST' && m) {
        const accion = JSON.parse(e.body ?? '{}').accion as string
        if (!ACCIONES.has(accion)) return resp(400, { error: 'Acción inválida.' })
        const actual = await versionActual(m[1])
        if (!actual) return resp(404, { error: 'Boletín no encontrado.' })
        const nuevo = aplicarAccion(actual, accion, { id, rol }, ahora)
        await db.send(new PutCommand({ TableName: T_BOL, Item: nuevo, ConditionExpression: 'attribute_not_exists(codigo) OR version = :v', ExpressionAttributeValues: { ':v': actual.version } }))
        return resp(200, nuevo)
      }
    }

    // Detalle público de un boletín
    const d = ruta.match(/^\/boletines\/([A-Z0-9-]+)$/)
    if (metodo === 'GET' && d) {
      const b = await versionActual(d[1])
      if (!b || !PUBLICOS.has(b.estado)) return resp(404, { error: 'Boletín no encontrado.' })
      return resp(200, vencerSiCorresponde(b, ahora))
    }

    return resp(404, { error: 'Ruta no encontrada.' })
  } catch (err) {
    if (err instanceof ErrorPermiso) return resp(403, { error: err.message })
    if (err instanceof ErrorTransicion) return resp(409, { error: err.message })
    console.error(JSON.stringify({ evento: 'error_boletines', error: String(err) }))
    return resp(500, { error: 'Error interno.' })
  }
}
