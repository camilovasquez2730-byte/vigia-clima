import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { coordenadasValidas, estaVigente, type Reporte } from '../reportes/logica.js'
import { explicarLimitantes, filtrar, NECESIDADES, peligroCercano, puntuar, radioInicialKm, RADIO_MAXIMO_KM, type Filtros, type Necesidad } from '../ayuda/buscar.js'
import { circuloAAnillo, distanciaM, type Punto } from '../ruteo/geo.js'
import type { ModoViaje } from '../ruteo/proveedor.js'
import { desdeReporte, desdeRestriccion, versionAlertas, type Obstaculo, type Restriccion } from '../ruteo/obstaculos.js'
import { planificar, planificarVerificado, reevaluar, type PuntoAtencion, type Resultado, type RutaPlan } from '../ruteo/planificar.js'
import { valhalla } from '../ruteo/proveedor.js'
import { validarPunto, validarRestriccion } from '../ruteo/validar.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const T_REP = process.env.TABLA_REPORTES!
const T_PUNTOS = process.env.TABLA_PUNTOS!
const T_RESTR = process.env.TABLA_RESTRICCIONES!
const T_RUTAS = process.env.TABLA_RUTAS!
const proveedor = valhalla(process.env.URL_VALHALLA || undefined)

const resp = (s: number, c: unknown): APIGatewayProxyResultV2 => ({
  statusCode: s,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(c),
})

function rolDe(e: APIGatewayProxyEventV2) {
  const c = (e.requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }).authorizer?.jwt?.claims
  const g = String(c?.['cognito:groups'] ?? '')
  return { admin: g.includes('admin'), emisor: g.includes('admin') || g.includes('analista') }
}

async function scanTodo<T>(TableName: string, filtro?: { expr: string; valores: Record<string, unknown> }): Promise<T[]> {
  const out: T[] = []
  let k: Record<string, unknown> | undefined
  do {
    const r = await db.send(new ScanCommand({ TableName, ExclusiveStartKey: k, ...(filtro ? { FilterExpression: filtro.expr, ExpressionAttributeValues: filtro.valores } : {}) }))
    out.push(...((r.Items ?? []) as T[]))
    k = r.LastEvaluatedKey
  } while (k)
  return out
}

/** Todas las alertas vigentes: reportes ciudadanos y restricciones oficiales. */
async function cargarObstaculos(): Promise<Obstaculo[]> {
  const ahora = new Date()
  const filtro = { expr: 'venceEn > :a', valores: { ':a': ahora.toISOString() } }
  const [reps, restr] = await Promise.all([scanTodo<Reporte>(T_REP, filtro), scanTodo<Restriccion>(T_RESTR, filtro)])
  return [...reps.filter((r) => estaVigente(r, ahora)).map(desdeReporte), ...restr.map(desdeRestriccion)]
}

let cachePuntos: { t: number; v: PuntoAtencion[] } | null = null
async function cargarPuntos(): Promise<PuntoAtencion[]> {
  // Caché corta: un cambio de estado (por ejemplo "cerrado") se nota en menos de 20 s.
  if (cachePuntos && Date.now() - cachePuntos.t < 20_000) return cachePuntos.v
  const v = (await scanTodo<PuntoAtencion & { activo?: boolean }>(T_PUNTOS)).filter((p) => p.activo !== false)
  cachePuntos = { t: Date.now(), v }
  return v
}

const pub = (o: Obstaculo) => ({ id: o.id, origen: o.origen, tipo: o.tipo, grado: o.grado, lat: o.lat, lon: o.lon, radioM: o.radioM, severidad: o.severidad, sinVerificar: o.sinVerificar, confirman: o.confirman, titulo: undefined as string | undefined, fuenteUrl: o.fuenteUrl })
const compacta = (g: Punto[]) => g.map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5])

async function guardar(id: string, r: Resultado, origen: Punto, extra: Record<string, unknown> = {}) {
  const ok = r.estado === 'ok'
  await db.send(new PutCommand({
    TableName: T_RUTAS,
    Item: {
      id, estado: r.estado, creadoEn: r.contexto.calculadoEn, ttl: Math.floor(Date.now() / 1000) + 24 * 3600, origen, contexto: r.contexto,
      ...(ok ? { destino: r.ruta.destino, modo: r.ruta.modo, razon: r.ruta.razon, pasos: r.ruta.pasos, geometria: compacta(r.ruta.geometria), distanciaM: r.ruta.distanciaM, duracionS: r.ruta.duracionS, excluidos: r.ruta.excluidos, conocidos: r.ruta.conocidos, alternativas: r.ruta.alternativas.map((a) => ({ geometria: compacta(a.geometria), distanciaM: a.distanciaM, duracionS: a.duracionS, pasos: a.pasos, razon: a.razon, cruzadas: a.cruzados.length })) } : { motivo: r.motivo }),
      ...extra,
    },
  }))
}

function salida(id: string, r: Resultado, obs: Obstaculo[], extra: Record<string, unknown> = {}) {
  if (r.estado === 'sin_alternativa') {
    return { estado: r.estado, id, motivo: r.motivo, bloqueosCercanos: r.bloqueosCercanos.map(pub), contexto: r.contexto, ...extra }
  }
  const x: RutaPlan = r.ruta
  return {
    estado: r.estado, id, contexto: r.contexto, destino: x.destino, modo: x.modo, razon: x.razon, distanciaM: x.distanciaM, duracionS: x.duracionS,
    alternativas: x.alternativas.map((a, indice) => ({ indice, geometria: compacta(a.geometria), distanciaM: a.distanciaM, duracionS: a.duracionS, razon: a.razon, cruzadas: a.cruzados.length })),
    geometria: compacta(x.geometria), pasos: x.pasos, advertencias: x.advertencias,
    cruzados: x.cruzados.map(pub), cercanos: x.cercanos.map(pub),
    restriccionesAplicadas: obs.filter((o) => x.excluidos.includes(o.id)).map(pub),
    ...extra,
  }
}

const modoDe = (v: unknown): ModoViaje => (v === 'a_pie' || v === 'silla_ruedas' ? v : 'vehiculo')

const aPunto = (v: unknown): Punto | null => {
  const p = v as Punto | undefined
  return p && coordenadasValidas(p.lat, p.lon) ? { lat: p.lat, lon: p.lon } : null
}

export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const m = e.requestContext.http.method
    const ruta = e.rawPath
    const ahora = new Date()
    const cuerpo = () => JSON.parse(e.body ?? '{}') as Record<string, unknown>

    if (m === 'GET' && ruta === '/puntos') return resp(200, { puntos: await cargarPuntos() })
    if (m === 'GET' && ruta === '/restricciones') {
      const lista = (await cargarObstaculos()).filter((o) => o.origen === 'oficial')
      return resp(200, { restricciones: lista.map(pub) })
    }

    // ---- Buscar ayuda: destinos pertinentes a la necesidad, ordenados por recorrido real ----
    if (m === 'POST' && ruta === '/ayuda/buscar') {
      const b = cuerpo()
      const origen = aPunto(b.origen)
      if (!origen) return resp(400, { error: 'El origen debe estar dentro del Perú.' })
      if (!(NECESIDADES as readonly string[]).includes(b.necesidad as string)) return resp(400, { error: 'Necesidad inválida.' })
      const modo = modoDe(b.modo)
      const radioKm = Math.min(RADIO_MAXIMO_KM, Math.max(1, Number(b.radioKm) || radioInicialKm(modo)))
      const [obstaculos, puntos] = await Promise.all([cargarObstaculos(), cargarPuntos()])
      const sugerido = peligroCercano(origen, obstaculos)
      const peligro = (['inundacion', 'huaico_deslizamiento', 'lluvia_intensa', 'otro'] as const).find((x) => x === b.peligro) ?? sugerido ?? undefined
      const filtros: Filtros = {
        necesidad: b.necesidad as Necesidad,
        extras: Array.isArray(b.extras) ? (b.extras.filter((x) => (NECESIDADES as readonly string[]).includes(String(x)) && x !== b.necesidad) as Necesidad[]) : [],
        modo, radioKm, peligro,
        accesible: b.accesible === true || modo === 'silla_ruedas',
        grupo: Number(b.grupo) > 0 ? Math.min(Number(b.grupo), 500) : undefined,
        atencion: b.atencion === 'emergencia' || b.atencion === 'general' ? b.atencion : undefined,
        suministro: b.suministro === 'alimentos' || b.suministro === 'agua' || b.suministro === 'ambos' ? b.suministro : undefined,
        mascotas: b.mascotas === true,
      }
      const { candidatos, descartes, totalCategoria } = filtrar(puntos, origen, filtros)
      const previos = candidatos.slice(0, 10)
      // Tiempos por calles reales, esquivando los bloqueos vigentes que no contienen a la persona
      const duros = obstaculos.filter((o) => o.severidad === 'bloqueo' && distanciaM(origen, o) >= o.radioM)
      const tiempos = proveedor.matriz ? await proveedor.matriz(origen, previos.map((c) => c.punto), duros.map((o) => circuloAAnillo(o, o.radioM)), { modo }) : previos.map(() => null)
      const fuenteRed = await proveedor.fuente()
      const ordenados = previos
        .map((c, i) => ({ c, t: tiempos[i] }))
        .filter((x): x is { c: typeof x.c; t: NonNullable<typeof x.t> } => x.t !== null)
        .map((x) => ({ ...x, ...puntuar(x.c, x.t.duracionS, filtros) }))
        .sort((a, b2) => a.puntaje - b2.puntaje)
        .slice(0, 8)
      const sinRecorrido = previos.length - previos.filter((_, i) => tiempos[i] !== null).length

      // Condiciones del trayecto de los 3 primeros (calcular todos agotaría el servicio de rutas)
      const trayectos = await Promise.allSettled(ordenados.slice(0, 3).map((x) => planificar({ origen, puntos: [x.c.punto], obstaculos, proveedor, ahora, modo, destinoId: x.c.punto.id })))
      const resultados = ordenados.map((x, i) => {
        const t = trayectos[i]
        const plan = t && t.status === 'fulfilled' && t.value.estado === 'ok' ? t.value.ruta : null
        const p = x.c.punto
        return {
          id: p.id, nombre: p.nombre, tipo: p.tipo, categoria: x.c.categoria, lat: p.lat, lon: p.lon, estado: p.estado,
          verificacion: p.verificacion ?? 'ciudadana', verificadoEn: p.verificadoEn ?? null, fuente: p.fuente,
          accesible: p.accesible ?? null, capacidad: p.capacidad ?? null, mascotas: p.mascotas ?? null, suministro: p.suministro ?? [],
          atencion: p.atencion ?? null, servicios: p.servicios ?? [], detalle: p.detalle ?? null,
          distanciaM: x.t.distanciaM, duracionS: x.t.duracionS, avisos: x.c.avisos, razones: x.razones,
          trayecto: plan ? { cruzadas: plan.cruzados.length, advertencias: plan.advertencias, alertasCerca: plan.cercanos.length } : null,
        }
      })
      return resp(200, {
        resultados,
        limitantes: explicarLimitantes(descartes, totalCategoria, filtros, sinRecorrido),
        peligro: { sugerido, usado: peligro ?? null },
        radioKm, puedeAmpliar: radioKm < RADIO_MAXIMO_KM, modo,
        contexto: { calculadoEn: ahora.toISOString(), versionAlertas: versionAlertas(obstaculos), fuenteRed },
      })
    }

    // ---- Calcular una ruta nueva (público: en una emergencia no se pide cuenta) ----
    if (m === 'POST' && ruta === '/ruta/calcular') {
      const b = cuerpo()
      const origen = aPunto(b.origen)
      if (!origen) return resp(400, { error: 'El origen debe estar dentro del Perú.' })
      const puntos = await cargarPuntos()
      if (puntos.length === 0) return resp(409, { error: 'Todavía no hay centros de atención registrados.' })
      const modo = modoDe(b.modo)
      const destinoId = typeof b.destinoId === 'string' ? b.destinoId : undefined
      let ultimas: Obstaculo[] = []
      const r = await planificarVerificado({ origen, puntos, proveedor, ahora, modo, destinoId, conAlternativas: true }, async () => (ultimas = await cargarObstaculos()))
      const id = randomUUID()
      await guardar(id, r, origen)
      return resp(200, salida(id, r, ultimas))
    }

    // ---- Elegir una de las alternativas: pasa a ser la ruta activa ----
    if (m === 'POST' && ruta === '/ruta/elegir') {
      const b = cuerpo()
      const id = String(b.rutaId ?? '')
      const indice = Number(b.indice)
      if (!/^[0-9a-f-]{36}$/.test(id) || !Number.isInteger(indice)) return resp(400, { error: 'Pedido inválido.' })
      const g = (await db.send(new GetCommand({ TableName: T_RUTAS, Key: { id } }))).Item as
        | { estado: string; alternativas?: { geometria: number[][]; distanciaM: number; duracionS: number; pasos: unknown[]; razon: string }[]; destino: PuntoAtencion; origen: Punto; contexto: unknown; conocidos: Record<string, string>; excluidos: string[]; modo: string }
        | undefined
      const alt = g?.alternativas?.[indice]
      if (!g || g.estado !== 'ok' || !alt) return resp(404, { error: 'Esa alternativa ya no está disponible.' })
      const nuevoId = randomUUID()
      await db.send(new PutCommand({ TableName: T_RUTAS, Item: { ...g, id: nuevoId, geometria: alt.geometria, distanciaM: alt.distanciaM, duracionS: alt.duracionS, pasos: alt.pasos, razon: alt.razon, alternativas: [], reemplazaA: id, ttl: Math.floor(Date.now() / 1000) + 24 * 3600 } }))
      return resp(200, { id: nuevoId, geometria: alt.geometria, distanciaM: alt.distanciaM, duracionS: alt.duracionS, pasos: alt.pasos, razon: alt.razon })
    }

    // ---- Reevaluar una ruta activa ----
    if (m === 'POST' && ruta === '/ruta/reevaluar') {
      const b = cuerpo()
      const id = String(b.rutaId ?? '')
      if (!/^[0-9a-f-]{36}$/.test(id)) return resp(400, { error: 'Ruta inválida.' })
      const g = (await db.send(new GetCommand({ TableName: T_RUTAS, Key: { id } }))).Item as
        | { estado: string; geometria: number[][]; conocidos: Record<string, string>; destino: PuntoAtencion; origen: Punto; modo?: string }
        | undefined
      if (!g || g.estado !== 'ok') return resp(404, { error: 'La ruta ya no está guardada. Calcula una nueva.' })
      const posicion = b.posicion === undefined ? undefined : aPunto(b.posicion) ?? undefined
      const [obstaculos, puntos] = await Promise.all([cargarObstaculos(), cargarPuntos()])
      const geometria = g.geometria.map(([lat, lon]) => ({ lat, lon }))
      const modoRuta = modoDe(g.modo)
      const r = await reevaluar({ ruta: { geometria, conocidos: g.conocidos, destino: g.destino }, obstaculos, puntos, proveedor, ahora, posicion, modo: modoRuta, conAlternativas: true })
      if (r.cambio === 'sin_cambios') return resp(200, { cambio: 'sin_cambios', versionAlertas: r.versionAlertas, comprobadoEn: ahora.toISOString() })

      // Antes de entregar, se confirma que no apareció otra alerta crítica durante el cálculo.
      let res = r.resultado
      const despues = await cargarObstaculos()
      if (versionAlertas(despues) !== versionAlertas(obstaculos)) {
        const nuevo = await reevaluar({ ruta: { geometria, conocidos: g.conocidos, destino: g.destino }, obstaculos: despues, puntos, proveedor, ahora, posicion, modo: modoRuta, conAlternativas: true })
        if (nuevo.cambio !== 'sin_cambios') res = nuevo.resultado
      }
      const nuevoId = randomUUID()
      await guardar(nuevoId, res, posicion ?? g.origen, { reemplazaA: id, motivo: r.motivo })
      return resp(200, { cambio: res.estado === 'ok' ? 'nueva' : 'sin_alternativa', motivo: r.motivo, ...salida(nuevoId, res, despues) })
    }

    // ---- Administración de puntos y restricciones (requiere sesión; el rol se valida aquí) ----
    const u = rolDe(e)
    if (m === 'POST' && ruta === '/gestion/puntos') {
      if (!u.admin) return resp(403, { error: 'Solo el administrador registra centros de atención.' })
      const p = validarPunto(cuerpo(), randomUUID(), ahora)
      if (typeof p === 'string') return resp(400, { error: p })
      await db.send(new PutCommand({ TableName: T_PUNTOS, Item: { ...p, activo: true } }))
      cachePuntos = null
      return resp(201, p)
    }
    const est = ruta.match(/^\/gestion\/puntos\/([\w-]+)\/estado$/)
    if (m === 'POST' && est) {
      if (!u.emisor) return resp(403, { error: 'No tienes permiso para cambiar el estado.' })
      const nuevo = cuerpo().estado
      if (nuevo !== 'abierto' && nuevo !== 'cerrado' && nuevo !== 'desconocido') return resp(400, { error: 'Estado inválido.' })
      await db.send(new UpdateCommand({ TableName: T_PUNTOS, Key: { id: est[1] }, ConditionExpression: 'attribute_exists(id)', UpdateExpression: 'SET estado = :e, actualizadoEn = :t', ExpressionAttributeValues: { ':e': nuevo, ':t': ahora.toISOString() } }))
      cachePuntos = null
      return resp(200, { ok: true })
    }
    if (m === 'POST' && ruta === '/gestion/restricciones') {
      if (!u.admin) return resp(403, { error: 'Solo el administrador registra restricciones oficiales.' })
      const x = validarRestriccion(cuerpo(), randomUUID(), ahora)
      if (typeof x === 'string') return resp(400, { error: x })
      await db.send(new PutCommand({ TableName: T_RESTR, Item: { ...x, ttl: Math.floor(new Date(x.venceEn).getTime() / 1000) + 86400 } }))
      return resp(201, x)
    }
    const ret = ruta.match(/^\/gestion\/restricciones\/([\w-]+)\/retirar$/)
    if (m === 'POST' && ret) {
      if (!u.admin) return resp(403, { error: 'Solo el administrador retira restricciones.' })
      await db.send(new UpdateCommand({ TableName: T_RESTR, Key: { id: ret[1] }, ConditionExpression: 'attribute_exists(id)', UpdateExpression: 'SET venceEn = :t', ExpressionAttributeValues: { ':t': ahora.toISOString() } }))
      return resp(200, { ok: true })
    }

    return resp(404, { error: 'Ruta no encontrada.' })
  } catch (err) {
    const n = (err as Error).name
    if (n === 'ConditionalCheckFailedException') return resp(404, { error: 'No existe.' })
    console.error(JSON.stringify({ evento: 'error_rutas', error: String(err) }))
    return resp(n === 'TimeoutError' ? 504 : 500, { error: n === 'TimeoutError' ? 'El servicio de rutas tardó demasiado. Intenta de nuevo.' : 'No se pudo calcular el recorrido ahora.' })
  }
}
