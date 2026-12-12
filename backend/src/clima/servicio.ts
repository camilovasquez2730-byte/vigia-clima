import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import { claveCelda, edadMin, horaActual, inicioDiaLima, MINUTOS_VIGENTE, resumir, type ClimaPunto } from './normalizar.js'
import { consultarPunto, consultarRejilla, type Rejilla } from './proveedor.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const TABLA = process.env.TABLA_CLIMA!

/** Los puntos se reutilizan 60 min; la rejilla la renueva la tarea programada cada hora. */
const VIGENCIA_PUNTO_MIN = 60
const VIGENCIA_REJILLA_MIN = 120

export async function refrescarRejilla(ahora = new Date()): Promise<Rejilla> {
  const r = await consultarRejilla(ahora)
  await db.send(new PutCommand({ TableName: TABLA, Item: { id: 'rejilla2', ...r, ttl: Math.floor(ahora.getTime() / 1000) + 3 * 86400 } }))
  return r
}

/**
 * La rejilla fina hace unas 320 consultas al proveedor. Para cuidar su límite diario gratuito
 * solo se renueva cuando tiene más de `minutos` de antigüedad (la tarea corre cada hora).
 */
export async function refrescarRejillaSiVencida(minutos = 100, ahora = new Date()): Promise<'renovada' | 'vigente'> {
  const g = (await db.send(new GetCommand({ TableName: TABLA, Key: { id: 'rejilla2' } }))).Item as Rejilla | undefined
  if (g && edadMin(g.consultadoEn, ahora) < minutos) return 'vigente'
  await refrescarRejilla(ahora)
  return 'renovada'
}

/** Rejilla de precipitación. Si falla la renovación se entrega la última guardada, con su antigüedad. */
export async function leerRejilla(ahora = new Date()) {
  const guardada = (await db.send(new GetCommand({ TableName: TABLA, Key: { id: 'rejilla2' } }))).Item as (Rejilla & { id: string }) | undefined
  let r: Rejilla | undefined = guardada
  if (!r || edadMin(r.consultadoEn, ahora) > VIGENCIA_REJILLA_MIN) {
    try { r = await refrescarRejilla(ahora) } catch (e) { console.error(JSON.stringify({ evento: 'fallo_rejilla', error: String(e) })) }
  }
  if (!r) return null
  const edad = edadMin(r.consultadoEn, ahora)
  return { ...r, edadMin: edad, estado: edad <= MINUTOS_VIGENTE ? ('vigente' as const) : ('desactualizado' as const) }
}

/** Clima de un punto cualquiera. Devuelve null si no hay ningún dato válido (ni guardado ni nuevo). */
export async function leerPunto(lat: number, lon: number, ahora = new Date()) {
  const celda = claveCelda(lat, lon)
  const guardado = (await db.send(new GetCommand({ TableName: TABLA, Key: { id: celda.clave } }))).Item as (ClimaPunto & { id: string }) | undefined
  let c: ClimaPunto | undefined = guardado
  if (!c || edadMin(c.consultadoEn, ahora) >= VIGENCIA_PUNTO_MIN) {
    try {
      c = await consultarPunto(celda.lat, celda.lon, ahora)
      await db.send(new PutCommand({ TableName: TABLA, Item: { id: celda.clave, ...c, ttl: Math.floor(ahora.getTime() / 1000) + 12 * 3600 } }))
    } catch (e) {
      console.error(JSON.stringify({ evento: 'fallo_punto', celda: celda.clave, error: String(e) }))
    }
  }
  if (!c) return null
  const t0 = horaActual(ahora)
  const edad = edadMin(c.consultadoEn, ahora)
  const prox = c.horas.filter((h) => h.t >= t0).slice(0, 72)
  return {
    solicitado: { lat, lon },
    puntoModelo: { lat: c.lat, lon: c.lon },
    proveedor: c.proveedor,
    consultadoEn: c.consultadoEn,
    edadMin: edad,
    estado: edad <= MINUTOS_VIGENTE ? ('vigente' as const) : ('desactualizado' as const),
    resumen: resumir(c, ahora, inicioDiaLima(ahora)),
    horas: { inicio: prox[0]?.t ?? t0, mm: prox.map((h) => h.mm), prob: prox.map((h) => h.prob), temp: prox.map((h) => h.temp), sens: prox.map((h) => h.sens) },
  }
}
