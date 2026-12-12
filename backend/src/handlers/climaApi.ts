import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { leerPunto, leerRejilla } from '../clima/servicio.js'
import { coordenadasValidas } from '../reportes/logica.js'

const resp = (s: number, c: unknown, cache = 'no-store'): APIGatewayProxyResultV2 => ({
  statusCode: s,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  body: JSON.stringify(c),
})

export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    if (e.rawPath === '/clima/rejilla') {
      const r = await leerRejilla()
      if (!r) return resp(503, { error: 'No pudimos consultar la precipitación prevista ahora.' })
      return resp(200, r, 'public, max-age=300')
    }
    if (e.rawPath === '/clima') {
      const lat = Number(e.queryStringParameters?.lat)
      const lon = Number(e.queryStringParameters?.lon)
      if (!coordenadasValidas(lat, lon)) return resp(400, { error: 'La ubicación debe estar dentro del Perú.' })
      const c = await leerPunto(lat, lon)
      if (!c) return resp(503, { error: 'No pudimos consultar esta ubicación.' })
      return resp(200, c, 'public, max-age=120')
    }
    return resp(404, { error: 'Ruta no encontrada.' })
  } catch (err) {
    console.error(JSON.stringify({ evento: 'error_clima', error: String(err) }))
    return resp(500, { error: 'No pudimos consultar esta ubicación.' })
  }
}
