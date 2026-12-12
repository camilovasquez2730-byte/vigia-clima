import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { cargarAreasDe, crearAlmacen, leerFuentes } from '../oficiales/almacenAws.js'
import { coincidir, cruzaAreas, ordenar, pasaFiltros, type Alcance, type Resultado } from '../oficiales/consulta.js'
import { ubigeoCargado } from '../oficiales/datosUbigeo.js'
import { esActivo } from '../oficiales/estado.js'
import { aGeoJson, cajaDe } from '../oficiales/geo.js'
import { borrarSuscripcion, enviarPrueba, guardarSuscripcion, huellaEndpoint, leerSuscripcion, validarSuscripcion } from '../oficiales/push.js'
import type { Boletin, Fenomeno, Fuente } from '../oficiales/tipos.js'
import type { Ubicacion } from '../oficiales/ubigeo.js'

const TABLA = process.env.TABLA_OFICIALES!
const BUCKET = process.env.BUCKET_FOTOS!
const almacen = crearAlmacen(TABLA, BUCKET)
const ubigeo = ubigeoCargado()

const resp = (s: number, c: unknown): APIGatewayProxyResultV2 => ({ statusCode: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify(c) })

/** Lista en memoria por 20 segundos: varias personas consultando a la vez no multiplican las lecturas. */
let cache: { t: number; lista: Boletin[] } | null = null
async function boletines(): Promise<Boletin[]> {
  if (!cache || Date.now() - cache.t > 20_000) cache = { t: Date.now(), lista: await almacen.listar() }
  return cache.lista
}

const num = (v: string | undefined) => (v === undefined || v === '' ? NaN : Number(v))
/** Coordenadas del pedido, redondeadas a ~11 m. No se guardan ni se escriben en los registros. */
function puntoDe(q: Record<string, string | undefined>): { lat: number; lon: number } | null {
  const lat = num(q.lat), lon = num(q.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -19 || lat > 1 || lon < -82 || lon > -68) return null
  return { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 }
}
const lista = (v: string | undefined) => (v ? v.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12) : undefined)

function describir(u: Ubicacion | null) {
  return u && { ubigeo: u.ubigeo, distrito: u.distrito, provincia: u.provincia, departamento: u.departamento, codDepartamento: u.codDepartamento, aproximada: u.aproximada, caja: u.caja }
}

function resumen(b: Boletin, c: Resultado, completo: boolean) {
  const nombresDeps = b.departamentos.map((d) => ubigeo.nombreDepartamento(d)).filter(Boolean)
  return {
    id: b.id, fuente: b.fuente, idOficial: b.idOficial, institucion: b.institucion, tipoDocumento: b.tipoDocumento, titulo: b.titulo, fenomeno: b.fenomeno,
    nivelOficial: b.nivelOficial, nivelOrden: b.nivelOrden, estado: b.estado, motivoEstado: b.motivoEstado, version: b.version,
    emitidoEn: b.emitidoEn, inicioEn: b.inicioEn, finEn: b.finEn, cambioEn: b.cambioEn, sincronizadoEn: b.sincronizadoEn,
    ambito: b.ambito, departamentos: nombresDeps, distritosAfectados: b.ubigeos.length, tieneAreas: !!b.tieneAreas, cuenca: b.cuenca, punto: b.punto, incompleto: !!b.incompleto,
    descripcion: completo ? b.descripcion : b.descripcion.slice(0, 400), peligro: b.peligro, recomendaciones: b.recomendaciones, url: b.url, urlDocumento: b.urlDocumento,
    coincidencia: c.coincidencia, nivelAqui: c.nivelAqui,
  }
}

async function areasParaCoincidir(b: Boletin, conPunto: boolean) { return conPunto && b.tieneAreas ? cargarAreasDe(BUCKET, b.geoClave) : [] }

export async function handler(e: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const m = e.requestContext.http.method
    const ruta = e.rawPath
    const q = (e.queryStringParameters ?? {}) as Record<string, string | undefined>
    const ahora = new Date()
    const cuerpo = () => JSON.parse(e.body ?? '{}') as Record<string, unknown>

    /* ── Dónde estoy: departamento, provincia, distrito y UBIGEO ── */
    if (m === 'GET' && ruta === '/oficiales/ubicacion') {
      const p = puntoDe(q)
      const u = p ? ubigeo.ubicar(p.lat, p.lon) : q.ubigeo ? ubigeo.distrito(q.ubigeo) : null
      return resp(200, { ubicacion: describir(u), fueraDelPeru: !!p && !u })
    }

    /* ── Estado de las fuentes: qué se consultó y cuándo ── */
    if (m === 'GET' && ruta === '/oficiales/fuentes') return resp(200, { fuentes: await leerFuentes(TABLA), ahora: ahora.toISOString(), limites: { generado: ubigeo.generado } })

    /* ── Listado filtrado por ubicación ── */
    if (m === 'GET' && ruta === '/oficiales') {
      const p = puntoDe(q)
      const u = p ? ubigeo.ubicar(p.lat, p.lon) : q.ubigeo ? ubigeo.distrito(q.ubigeo) : null
      const alcance = (['zona', 'region', 'pais'].includes(q.alcance ?? '') ? q.alcance : 'pais') as Alcance
      const vista = q.vista === 'historicos' ? 'historicos' : 'vigentes'
      const necesitaUbicacion = alcance !== 'pais'
      const todos = await boletines()
      const fuentes = await leerFuentes(TABLA)
      const pedidos = todos.filter((b) => b.estado !== undefined)
      const evaluados: { b: Boletin; c: Resultado }[] = []
      for (const b of pedidos) {
        const areas = await areasParaCoincidir(b, !!p && !!u && esActivo(b, ahora))
        const c = coincidir(b, areas, u, p, ahora)
        if (pasaFiltros(b, c.coincidencia, { alcance, vista, instituciones: lista(q.inst), fenomenos: lista(q.fenomeno) as Fenomeno[] | undefined, nivelMin: num(q.nivelMin) || undefined, fuentes: lista(q.fuente) as Fuente[] | undefined }, ahora)) evaluados.push({ b, c })
      }
      const orden = vista === 'historicos' ? evaluados.sort((x, y) => y.b.emitidoEn.localeCompare(x.b.emitidoEn)) : ordenar(evaluados)
      const limite = Math.min(Number(q.limite) || 60, 120)
      const caidas = fuentes.filter((f) => f.errores > 0 || !f.ultimoExito || ahora.getTime() - Date.parse(f.ultimoExito) > 30 * 60_000).map((f) => f.id)
      return resp(200, {
        generadoEn: ahora.toISOString(),
        ubicacion: describir(u),
        ubicacionNecesaria: necesitaUbicacion && !u,
        fueraDelPeru: !!p && !u,
        total: orden.length,
        items: orden.slice(0, limite).map((x) => resumen(x.b, x.c, false)),
        // Tres situaciones distintas que la pantalla debe decir por separado
        estado: {
          fuentesConFallas: caidas,
          sinCoberturaGeografica: orden.filter((x) => x.c.coincidencia === 'sin_cobertura').length,
          ultimaActualizacion: fuentes.map((f) => f.ultimoExito).filter(Boolean).sort().pop() ?? null,
        },
        fuentes: fuentes.map((f) => ({ id: f.id, nombre: f.nombre, ultimoExito: f.ultimoExito, errores: f.errores, ultimoError: f.ultimoError })),
      })
    }

    /* ── Un boletín completo, con sus áreas oficiales ── */
    if (m === 'GET' && ruta === '/oficiales/detalle') {
      const b = (await boletines()).find((x) => x.id === q.id)
      if (!b) return resp(404, { error: 'No encontramos ese documento. Puede haber salido de la lista de la fuente.' })
      const areas = b.tieneAreas ? await cargarAreasDe(BUCKET, b.geoClave) : []
      const p = puntoDe(q)
      const u = p ? ubigeo.ubicar(p.lat, p.lon) : q.ubigeo ? ubigeo.distrito(q.ubigeo) : null
      const c = coincidir(b, areas, u, p, ahora)
      const todas = areas.flatMap((a) => a.poligonos)
      return resp(200, {
        boletin: resumen(b, c, true),
        distritos: b.ubigeos.slice(0, 400).map((x) => ubigeo.nombre(x)).filter(Boolean),
        caja: todas.length ? cajaDe(todas) : b.punto ? [b.punto.lon - 0.3, b.punto.lat - 0.3, b.punto.lon + 0.3, b.punto.lat + 0.3]
          : b.ubigeos.length && b.ubigeos.length <= 5 ? b.ubigeos.map((x) => ubigeo.distrito(x)?.caja).filter((x): x is NonNullable<typeof x> => !!x).reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])] as typeof c, [180, 90, -180, -90] as [number, number, number, number]) : null,
        areas: { type: 'FeatureCollection', features: areas.map((a) => ({ type: 'Feature', properties: { nivelOficial: a.nivelOficial, nivelOrden: a.nivelOrden, desde: a.desde, hasta: a.hasta }, geometry: aGeoJson(a.poligonos) })) },
        geometriaSimplificada: 'Los polígonos están simplificados (unos 1 000 m). Úsalos como referencia, no para decidir sobre un predio.',
      })
    }

    /* ── ¿Mi ruta cruza áreas con aviso oficial? (no significa que haya un bloqueo) ── */
    if (m === 'POST' && ruta === '/oficiales/ruta') {
      const pts = (Array.isArray(cuerpo().puntos) ? (cuerpo().puntos as unknown[]) : []).slice(0, 500)
        .map((x) => (Array.isArray(x) ? [Number(x[0]), Number(x[1])] : [NaN, NaN]) as [number, number]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
      if (pts.length < 2) return resp(400, { error: 'Envía al menos dos puntos de la ruta.' })
      const cruces: unknown[] = []
      for (const b of (await boletines()).filter((x) => x.tieneAreas && esActivo(x, ahora))) {
        const r = cruzaAreas(await cargarAreasDe(BUCKET, b.geoClave), pts, ahora)
        if (r) cruces.push({ id: b.id, institucion: b.institucion, titulo: b.titulo, fenomeno: b.fenomeno, nivelOficial: r.nivelOficial, nivelOrden: r.nivelOrden, url: b.url })
      }
      return resp(200, {
        cruces,
        nota: 'Un aviso meteorológico cubre una zona amplia; no significa que la vía esté cerrada ni que sea peligrosa en todo su tramo. Revisa las alertas de personas y los avisos de las autoridades.',
      })
    }

    /* ── Notificaciones push ── */
    if (m === 'GET' && ruta === '/oficiales/push/clave') return resp(200, { publica: process.env.VAPID_PUBLICA ?? '' })
    if (m === 'POST' && ruta === '/oficiales/suscripciones') {
      const s = validarSuscripcion(cuerpo(), ubigeo)
      if (typeof s === 'string') return resp(400, { error: s })
      await guardarSuscripcion(process.env.TABLA_SUSCRIPCIONES!, s, ahora)
      return resp(200, { ok: true, lugares: s.lugares.length })
    }
    // ¿Este dispositivo sigue registrado en el servidor? (el navegador puede tener permiso y el servidor haberlo borrado)
    if (m === 'POST' && ruta === '/oficiales/suscripciones/estado') {
      const ep = cuerpo().endpoint
      if (typeof ep !== 'string' || ep.length > 600) return resp(400, { error: 'Falta la dirección de notificaciones.' })
      const s = await leerSuscripcion(process.env.TABLA_SUSCRIPCIONES!, huellaEndpoint(ep))
      return resp(200, { registrada: !!s, tipos: s?.tipos ?? null, lugares: s?.lugares.length ?? 0, cerca: s?.cerca ? { radioKm: s.cerca.radioKm, en: s.cerca.en } : null })
    }
    // Notificación de prueba enviada desde el servidor al dispositivo que la pide
    if (m === 'POST' && ruta === '/oficiales/push/prueba') {
      const sub = (e.requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }).authorizer?.jwt?.claims?.sub
      if (!sub) return resp(401, { error: 'Inicia sesión para enviar una notificación de prueba.' })
      const ep = cuerpo().endpoint
      if (typeof ep !== 'string' || ep.length > 600) return resp(400, { error: 'Falta la dirección de notificaciones.' })
      const r = await enviarPrueba({ tabla: process.env.TABLA_SUSCRIPCIONES!, publica: process.env.VAPID_PUBLICA ?? '', parametroPrivada: process.env.VAPID_PARAMETRO ?? '', contacto: process.env.APP_URL ?? 'https://example.org', appUrl: process.env.APP_URL ?? '' }, huellaEndpoint(ep), ahora, (t) => console.log(t))
      const texto: Record<typeof r, [number, string]> = {
        enviada: [200, 'Enviamos la notificación de prueba. Debería llegar en unos segundos.'], no_suscrito: [404, 'Este dispositivo no está registrado. Activa las notificaciones primero.'],
        espera: [429, 'Espera un minuto antes de pedir otra prueba.'], caducada: [410, 'El navegador dio de baja esta suscripción. Vuelve a activar las notificaciones.'],
        fallo: [502, 'El servicio de notificaciones del navegador no aceptó el envío. Intenta de nuevo.'], sin_claves: [503, 'El servidor no tiene configuradas las claves de notificación.'],
      }
      return resp(texto[r][0], { resultado: r, mensaje: texto[r][1], ...(texto[r][0] >= 400 ? { error: texto[r][1] } : {}) })
    }
    if (m === 'POST' && ruta === '/oficiales/suscripciones/baja') {
      const ep = cuerpo().endpoint
      if (typeof ep !== 'string' || ep.length > 600) return resp(400, { error: 'Falta la dirección de notificaciones.' })
      await borrarSuscripcion(process.env.TABLA_SUSCRIPCIONES!, huellaEndpoint(ep))
      return resp(200, { ok: true })
    }

    return resp(404, { error: 'Ruta no encontrada.' })
  } catch (err) {
    console.error(JSON.stringify({ evento: 'error_oficiales_api', error: String((err as Error).message ?? err).slice(0, 300) })) // nunca se escribe la ubicación
    return resp(500, { error: 'No pudimos consultar los boletines ahora. Intenta de nuevo.' })
  }
}
