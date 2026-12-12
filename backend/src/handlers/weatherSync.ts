import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb'
import { clasificar } from '../core/motor.js'
import { REGLAS_DEMO } from '../core/reglasDemo.js'
import { refrescarRejillaSiVencida } from '../clima/servicio.js'
import { openMeteo } from '../openMeteo.js'
import { UBICACIONES } from '../ubicaciones.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const T_FORECAST = process.env.TABLA_PRONOSTICO!
const T_ALERTAS = process.env.TABLA_ALERTAS!

/**
 * Se ejecuta cada 60 min (EventBridge Scheduler).
 * Si un proveedor falla, NO se borra el dato anterior: sigue el último válido.
 */
export async function handler() {
  const resultados: { ok: number; error: number; rejilla?: string } = { ok: 0, error: 0 }
  for (const u of UBICACIONES) {
    try {
      const p = await openMeteo.obtener(u.lat, u.lon)
      const c = clasificar(p, u.ubigeo, REGLAS_DEMO)
      const ttl = Math.floor(Date.now() / 1000) + 7 * 86400

      await db.send(
        new PutCommand({
          TableName: T_FORECAST,
          Item: { ubigeo: u.ubigeo, nombre: u.nombre, lat: u.lat, lon: u.lon, esRepresentativo: true, ttl, ...p },
        }),
      )
      await db.send(
        new PutCommand({
          TableName: T_ALERTAS,
          Item: { ubigeo: u.ubigeo, nombre: u.nombre, lat: u.lat, lon: u.lon, actualizadoEn: p.horaConsulta, ttl, ...c },
        }),
      )
      resultados.ok++
    } catch (e) {
      resultados.error++
      console.error(JSON.stringify({ evento: 'fallo_sync', ubigeo: u.ubigeo, error: String(e) }))
    }
  }
  // La rejilla de precipitación del mapa se renueva aquí, una vez por hora, para todos los usuarios.
  try { resultados.rejilla = await refrescarRejillaSiVencida() } catch (e) { resultados.rejilla = 'error'; console.error(JSON.stringify({ evento: 'fallo_rejilla', error: String(e) })) }
  console.log(JSON.stringify({ evento: 'sync_terminado', ...resultados }))
  return resultados
}
