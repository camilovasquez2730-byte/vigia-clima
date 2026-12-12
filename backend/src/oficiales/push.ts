import { createHash } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, DeleteCommand, GetCommand, PutCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import webpush from 'web-push'
import type { Evento, TipoEvento } from './sincronizar.js'
import type { Boletin } from './tipos.js'
import type { Ubigeo } from './ubigeo.js'
import { distanciaM } from './geo.js'

export interface Lugar { etiqueta: string; ubigeo: string }

/** Lo que cada persona elige recibir. */
export const TIPOS_AVISO = ['oficiales', 'meteorologicas', 'lluvia', 'inundacion', 'caudal', 'reportes', 'ruta', 'actualizaciones', 'cancelaciones'] as const
export type TipoAviso = (typeof TIPOS_AVISO)[number]

export interface Suscripcion {
  huella: string
  endpoint: string
  p256dh: string
  auth: string
  lugares: Lugar[]
  nivelMin: number
  /** Avisar también cuando el aviso es del departamento y no se sabe si alcanza el distrito. */
  region: boolean
  tipos: TipoAviso[]
  /** Última ubicación que la persona autorizó, redondeada a ~1 km. Solo si eligió "cerca de mí". */
  cerca?: { lat: number; lon: number; radioKm: number; ubigeo: string | null; en: string }
  /** Recorrido activo, para avisar de reportes nuevos sobre él. Caduca solo. */
  ruta?: { id: string; hasta: string }
}

/** Solo se aceptan los servicios de notificación de los navegadores, para que nadie use la API para llamar a otras direcciones. */
const SERVICIOS_PUSH = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//i

export const huellaEndpoint = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 32)
const redondear1km = (v: number) => Math.round(v * 100) / 100

/** Valida lo que manda el navegador. De los lugares se guardan solo códigos UBIGEO; la ubicación "cerca de mí" va redondeada a ~1 km. */
export function validarSuscripcion(b: Record<string, unknown>, ubigeo: Ubigeo, ahora = new Date()): Suscripcion | string {
  const s = (b.suscripcion ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (typeof s.endpoint !== 'string' || s.endpoint.length > 600 || !SERVICIOS_PUSH.test(s.endpoint)) return 'La dirección de notificaciones del navegador no es válida.'
  if (typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string' || s.keys.p256dh.length > 200 || s.keys.auth.length > 100) return 'Faltan las claves de la suscripción.'
  const lugares = (Array.isArray(b.lugares) ? b.lugares : []).slice(0, 8).map((l) => {
    const x = l as { etiqueta?: unknown; ubigeo?: unknown }
    return { etiqueta: String(x.etiqueta ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || 'Mi zona', ubigeo: String(x.ubigeo ?? '') }
  })
  if (lugares.some((l) => !/^\d{6}$/.test(l.ubigeo) || !ubigeo.nombre(l.ubigeo))) return 'Uno de los lugares no es un distrito válido.'
  const c = b.cerca as { lat?: unknown; lon?: unknown; radioKm?: unknown } | undefined
  let cerca: Suscripcion['cerca']
  if (c && typeof c.lat === 'number' && typeof c.lon === 'number') {
    const lat = redondear1km(c.lat), lon = redondear1km(c.lon)
    const u = ubigeo.ubicar(lat, lon)
    if (!u) return 'Tu ubicación queda fuera del Perú.'
    cerca = { lat, lon, radioKm: [2, 5, 10, 25].includes(Number(c.radioKm)) ? Number(c.radioKm) : 5, ubigeo: u.ubigeo, en: ahora.toISOString() }
  }
  if (!lugares.length && !cerca) return 'Elige al menos un lugar, o activa los avisos cerca de tu ubicación.'
  const tipos = Array.isArray(b.tipos) ? (b.tipos.filter((t) => (TIPOS_AVISO as readonly unknown[]).includes(t)) as TipoAviso[]) : [...TIPOS_AVISO]
  if (!tipos.length) return 'Elige al menos un tipo de notificación.'
  const r = b.ruta as { id?: unknown } | undefined
  const ruta = r && typeof r.id === 'string' && /^[\w-]{6,80}$/.test(r.id) ? { id: r.id, hasta: new Date(ahora.getTime() + 6 * 3600_000).toISOString() } : undefined
  const nivelMin = [2, 3, 4].includes(Number(b.nivelMin)) ? Number(b.nivelMin) : 2
  return { huella: huellaEndpoint(s.endpoint), endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, lugares, nivelMin, region: b.region === true, tipos, cerca, ruta }
}

/** A qué tipo pertenece un documento oficial. Una persona lo recibe si eligió al menos uno de sus tipos. */
export function tiposDe(b: Pick<Boletin, 'fuente' | 'fenomeno' | 'tipoDocumento'>): TipoAviso[] {
  if (b.fuente === 'phisis') return ['caudal', 'inundacion']
  const t: TipoAviso[] = []
  if (b.fuente === 'senamhi_met') t.push('meteorologicas')
  if (b.fuente === 'indeci_coen') t.push('oficiales')
  if (b.fenomeno === 'lluvia') t.push('lluvia')
  if (b.fenomeno === 'rio_inundacion' || b.fenomeno === 'quebradas') t.push('inundacion')
  return t
}

const tiposDeSub = (s: Suscripcion) => (s.tipos?.length ? s.tipos : [...TIPOS_AVISO]) // suscripciones antiguas: todo

export interface Destino { sub: Suscripcion; lugar: Lugar; alcance: 'zona' | 'region' }

/**
 * A quién le toca este documento. Un aviso solo departamental NO se asigna a un distrito: llega como "región" y solo a quien lo pidió.
 * "Cerca de mí" cuenta como un lugar más: el distrito de la última ubicación autorizada, o una estación de río a menos del radio elegido.
 */
export function destinatarios(b: Boletin, subs: Suscripcion[], evento: TipoEvento = 'nuevo'): Destino[] {
  if (b.ambito.tipo === 'sin_cobertura') return []
  const salida: Destino[] = []
  const cats = tiposDe(b)
  for (const sub of subs) {
    const t = tiposDeSub(sub)
    if (!cats.some((c) => t.includes(c))) continue
    if ((evento === 'nivel_sube' || evento === 'area_cambia' || evento === 'vigencia_ampliada') && !t.includes('actualizaciones')) continue
    if (evento === 'cancelado' && !t.includes('cancelaciones')) continue
    if (evento !== 'cancelado' && b.nivelOrden > 0 && b.nivelOrden < sub.nivelMin) continue
    const lugares: Lugar[] = [...sub.lugares, ...(sub.cerca?.ubigeo ? [{ etiqueta: 'Cerca de ti', ubigeo: sub.cerca.ubigeo }] : [])]
    const zona = lugares.find((l) => b.ubigeos.includes(l.ubigeo))
    if (zona) { salida.push({ sub, lugar: zona, alcance: 'zona' }); continue }
    if (sub.cerca && b.punto && distanciaM(sub.cerca.lon, sub.cerca.lat, b.punto.lon, b.punto.lat) <= sub.cerca.radioKm * 1000) { salida.push({ sub, lugar: { etiqueta: 'Cerca de ti', ubigeo: sub.cerca.ubigeo ?? '' }, alcance: 'zona' }); continue }
    const reg = sub.region ? lugares.find((l) => b.departamentos.includes(l.ubigeo.slice(0, 2))) : undefined
    if (reg) salida.push({ sub, lugar: reg, alcance: 'region' })
  }
  return salida
}

const TEXTO_EVENTO: Record<TipoEvento, (b: Boletin) => string> = {
  nuevo: (b) => (b.nivelOficial ? `Aviso ${b.nivelOficial.toLowerCase()}` : 'Nueva publicación oficial'),
  nivel_sube: (b) => `Subió a nivel ${b.nivelOficial?.toLowerCase() ?? 'mayor'}`,
  area_cambia: () => 'Cambió el área afectada',
  vigencia_ampliada: () => 'Se amplió la vigencia',
  cancelado: () => 'Ya no está vigente',
}

export interface Mensaje { titulo: string; cuerpo: string; url: string; etiqueta: string; urgente: boolean; fecha: string; renotificar?: boolean }

/** Título y texto de la notificación. Dice quién lo emite y dónde. Nunca se presenta como alerta del sistema SISMATE. */
export function mensaje(e: Evento, d: Destino, appUrl: string, ubigeo?: Ubigeo): Mensaje {
  const b = e.boletin
  const donde = d.alcance === 'zona' ? d.lugar.etiqueta : `${d.lugar.etiqueta} (tu departamento)`
  const lugar = ubigeo && d.lugar.ubigeo ? ubigeo.nombre(d.lugar.ubigeo) : null
  return {
    titulo: `${TEXTO_EVENTO[e.tipo](b)} · ${b.institucion}`.slice(0, 100),
    cuerpo: `${b.titulo}. ${donde}${lugar ? `: ${lugar}` : ''}.`.slice(0, 180),
    url: `${appUrl.replace(/\/$/, '')}/alertas?oficial=${encodeURIComponent(b.id)}`,
    etiqueta: b.id,
    urgente: b.nivelOrden >= 3,
    fecha: b.cambioEn || b.emitidoEn,
    renotificar: e.tipo !== 'nuevo',
  }
}

/** Lo que se avisó la última vez: si no cambió nada de esto, no se repite la notificación. */
export const huellaAviso = (b: Boletin) => `${b.nivelOrden}|${b.finEn ?? ''}|${b.estado}|${b.geoClave ?? ''}`

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const ssm = new SSMClient({})
let privada: string | null = null

export async function guardarSuscripcion(tabla: string, s: Suscripcion, ahora: Date) {
  await db.send(new PutCommand({ TableName: tabla, Item: { ...s, clave: 'sub', actualizadoEn: ahora.toISOString(), ttl: Math.floor(ahora.getTime() / 1000) + 120 * 86400 } }))
}
export async function leerSuscripcion(tabla: string, huella: string): Promise<Suscripcion | null> {
  return ((await db.send(new GetCommand({ TableName: tabla, Key: { huella, clave: 'sub' } }))).Item as Suscripcion | undefined) ?? null
}
export async function borrarSuscripcion(tabla: string, huella: string) {
  const r = await db.send(new QueryCommand({ TableName: tabla, KeyConditionExpression: 'huella = :h', ExpressionAttributeValues: { ':h': huella }, ProjectionExpression: 'huella, clave' }))
  await Promise.all((r.Items ?? []).map((i) => db.send(new DeleteCommand({ TableName: tabla, Key: { huella: i.huella, clave: i.clave } }))))
}
export async function listarSuscripciones(tabla: string): Promise<Suscripcion[]> {
  const salida: Suscripcion[] = []
  let k: Record<string, unknown> | undefined
  do {
    const r = await db.send(new ScanCommand({ TableName: tabla, FilterExpression: 'clave = :c', ExpressionAttributeValues: { ':c': 'sub' }, ExclusiveStartKey: k }))
    salida.push(...((r.Items ?? []) as unknown as Suscripcion[])); k = r.LastEvaluatedKey
  } while (k)
  return salida
}

export interface ConfigPush { tabla: string; publica: string; parametroPrivada: string; contacto: string; appUrl: string }

async function prepararVapid(cfg: ConfigPush): Promise<boolean> {
  if (!cfg.publica) return false
  privada ??= (await ssm.send(new GetParameterCommand({ Name: cfg.parametroPrivada, WithDecryption: true }))).Parameter?.Value ?? null
  if (!privada) return false
  webpush.setVapidDetails(cfg.contacto, cfg.publica, privada)
  return true
}

export type Resultado = 'enviada' | 'caducada' | 'fallo'

/** Envía una notificación a un dispositivo. Un endpoint vencido (404/410) se borra para no insistir. */
export async function enviarA(cfg: ConfigPush, sub: Suscripcion, m: Mensaje, log: (t: string) => void): Promise<Resultado> {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(m), { TTL: 6 * 3600, urgency: m.urgente ? 'high' : 'normal', topic: createHash('sha256').update(m.etiqueta).digest('base64url').slice(0, 32) })
    return 'enviada'
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode
    if (code === 404 || code === 410) { await borrarSuscripcion(cfg.tabla, sub.huella); return 'caducada' }
    log(`push: fallo ${code ?? (err as Error).message}`)
    return 'fallo'
  }
}

/** Evita repetir: guarda la última huella enviada a cada persona para cada documento. */
async function yaEnviado(tabla: string, huella: string, clave: string, h: string) {
  const prev = (await db.send(new GetCommand({ TableName: tabla, Key: { huella, clave } }))).Item
  return prev?.h === h
}
async function marcarEnviado(tabla: string, huella: string, clave: string, h: string, ahora: Date) {
  await db.send(new PutCommand({ TableName: tabla, Item: { huella, clave, h, ttl: Math.floor(ahora.getTime() / 1000) + 7 * 86400 } }))
}

export interface Cuenta { enviadas: number; omitidas: number; caducadas: number }

/** Envía las notificaciones de los eventos oficiales detectados. Nunca más de una vez por persona y por cambio. */
export async function notificar(cfg: ConfigPush, eventos: Evento[], ahora: Date, log: (m: string) => void, ubigeo?: Ubigeo, subsDadas?: Suscripcion[]): Promise<Cuenta> {
  const res = { enviadas: 0, omitidas: 0, caducadas: 0 }
  if (!eventos.length) return res
  const subs = subsDadas ?? (await listarSuscripciones(cfg.tabla))
  if (!subs.length || !(await prepararVapid(cfg))) return res
  for (const e of eventos) {
    for (const d of destinatarios(e.boletin, subs, e.tipo)) {
      const h = huellaAviso(e.boletin), clave = `n#${e.boletin.id}`
      if (await yaEnviado(cfg.tabla, d.sub.huella, clave, h)) { res.omitidas++; continue }
      const r = await enviarA(cfg, d.sub, mensaje(e, d, cfg.appUrl, ubigeo), log)
      if (r === 'enviada') { res.enviadas++; await marcarEnviado(cfg.tabla, d.sub.huella, clave, h, ahora) } else if (r === 'caducada') res.caducadas++
    }
  }
  return res
}

/* ───────────── Reportes ciudadanos ───────────── */

export interface ReporteNuevo { id: string; tipo: string; grado: number; lat: number; lon: number; creadoEn: string; verificado: boolean }
const NOMBRE_REPORTE: Record<string, string> = { lluvia_fuerte: 'Lluvia fuerte', calle_inundada: 'Calle inundada', rio_crecido: 'Río crecido', huaico_deslizamiento: 'Huaico o deslizamiento', via_bloqueada: 'Vía bloqueada' }

/** Reportes de personas cerca de un lugar de la suscripción o sobre su recorrido activo. Siempre dicen "sin verificar" si no lo están. */
export function destinosReporte(r: ReporteNuevo, ubigeoReporte: string | null, subs: Suscripcion[], rutas: Map<string, [number, number][]>, ahora: Date): { sub: Suscripcion; motivo: 'zona' | 'cerca' | 'ruta' }[] {
  const salida: { sub: Suscripcion; motivo: 'zona' | 'cerca' | 'ruta' }[] = []
  for (const sub of subs) {
    const t = tiposDeSub(sub)
    const ruta = sub.ruta && Date.parse(sub.ruta.hasta) > ahora.getTime() ? rutas.get(sub.ruta.id) : undefined
    if (ruta && t.includes('ruta') && ruta.some(([lat, lon]) => distanciaM(lon, lat, r.lon, r.lat) <= 300)) { salida.push({ sub, motivo: 'ruta' }); continue }
    if (!t.includes('reportes') || r.grado < 2) continue
    if (sub.cerca && distanciaM(sub.cerca.lon, sub.cerca.lat, r.lon, r.lat) <= sub.cerca.radioKm * 1000) { salida.push({ sub, motivo: 'cerca' }); continue }
    if (ubigeoReporte && sub.lugares.some((l) => l.ubigeo === ubigeoReporte)) salida.push({ sub, motivo: 'zona' })
  }
  return salida
}

export function mensajeReporte(r: ReporteNuevo, motivo: 'zona' | 'cerca' | 'ruta', lugar: string | null, appUrl: string): Mensaje {
  const que = NOMBRE_REPORTE[r.tipo] ?? 'Reporte'
  return {
    titulo: `${motivo === 'ruta' ? 'En tu recorrido' : motivo === 'cerca' ? 'Cerca de ti' : 'En tu zona'}: ${que} · reporte de una persona`.slice(0, 100),
    cuerpo: `Gravedad ${r.grado} de 4${r.verificado ? ', verificado' : ', sin verificar'}.${lugar ? ` ${lugar}.` : ''} No es un aviso oficial.`.slice(0, 180),
    url: `${appUrl.replace(/\/$/, '')}/?reporte=${encodeURIComponent(r.id)}`,
    etiqueta: `reporte:${r.id}`, urgente: false, fecha: r.creadoEn,
  }
}

export async function notificarReportes(cfg: ConfigPush, reportes: ReporteNuevo[], ubigeo: Ubigeo, rutas: Map<string, [number, number][]>, ahora: Date, log: (m: string) => void, subsDadas?: Suscripcion[]): Promise<Cuenta> {
  const res = { enviadas: 0, omitidas: 0, caducadas: 0 }
  if (!reportes.length) return res
  const subs = subsDadas ?? (await listarSuscripciones(cfg.tabla))
  if (!subs.length || !(await prepararVapid(cfg))) return res
  for (const r of reportes) {
    const u = ubigeo.ubicar(r.lat, r.lon)
    for (const d of destinosReporte(r, u?.ubigeo ?? null, subs, rutas, ahora)) {
      const clave = `r#${r.id}`
      if (await yaEnviado(cfg.tabla, d.sub.huella, clave, '1')) { res.omitidas++; continue }
      const x = await enviarA(cfg, d.sub, mensajeReporte(r, d.motivo, u ? `${u.distrito}, ${u.departamento}` : null, cfg.appUrl), log)
      if (x === 'enviada') { res.enviadas++; await marcarEnviado(cfg.tabla, d.sub.huella, clave, '1', ahora) } else if (x === 'caducada') res.caducadas++
    }
  }
  return res
}

/** Notificación de prueba al dispositivo que la pide. Dice claramente que es una prueba. Como máximo una por minuto. */
export async function enviarPrueba(cfg: ConfigPush, huella: string, ahora: Date, log: (m: string) => void): Promise<'enviada' | 'no_suscrito' | 'espera' | 'caducada' | 'fallo' | 'sin_claves'> {
  const sub = await leerSuscripcion(cfg.tabla, huella)
  if (!sub) return 'no_suscrito'
  const marca = (await db.send(new GetCommand({ TableName: cfg.tabla, Key: { huella, clave: 'prueba' } }))).Item
  if (marca && ahora.getTime() - Number(marca.t) < 60_000) return 'espera'
  if (!(await prepararVapid(cfg))) return 'sin_claves'
  await db.send(new PutCommand({ TableName: cfg.tabla, Item: { huella, clave: 'prueba', t: ahora.getTime(), ttl: Math.floor(ahora.getTime() / 1000) + 3600 } }))
  return enviarA(cfg, sub, {
    titulo: 'PRUEBA · Vigía Clima', cuerpo: 'Esta es una notificación de prueba. No hay ninguna alerta. Tócala para abrir el centro de alertas.',
    url: `${cfg.appUrl.replace(/\/$/, '')}/alertas?prueba=1`, etiqueta: `prueba:${ahora.getTime()}`, urgente: false, fecha: ahora.toISOString(),
  }, log)
}
