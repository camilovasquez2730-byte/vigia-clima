import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, ScanCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const T_FORECAST = process.env.TABLA_PRONOSTICO!
const T_ALERTAS = process.env.TABLA_ALERTAS!

const CABECERAS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, max-age=60',
}

const json = (status: number, cuerpo: unknown): APIGatewayProxyResultV2 => ({
  statusCode: status,
  headers: CABECERAS,
  body: JSON.stringify(cuerpo),
})

/** Lectura pública. Las rutas de escritura (boletines, directorio) validarán el rol en Etapa 5-6. */
export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const ruta = e.rawPath

  if (ruta === '/alertas') {
    const r = await db.send(new ScanCommand({ TableName: T_ALERTAS }))
    return json(200, { alertas: r.Items ?? [] })
  }

  if (ruta === '/pronostico') {
    const ubigeo = e.queryStringParameters?.ubigeo
    if (!ubigeo || !/^\d{6}$/.test(ubigeo)) {
      return json(400, { error: 'Parámetro ubigeo inválido. Debe tener 6 dígitos.' })
    }
    const r = await db.send(new GetCommand({ TableName: T_FORECAST, Key: { ubigeo } }))
    if (!r.Item) return json(404, { error: 'Sin datos para esta ubicación.' })
    const edadMin = Math.floor((Date.now() - new Date(r.Item.horaConsulta).getTime()) / 60000)
    return json(200, { ...r.Item, edadMinutos: edadMin })
  }

  return json(404, { error: 'Ruta no encontrada.' })
}
