import { areasDeWfs, compactarAreas, urlWfs } from './conectores/senamhiMet.js'
import { boletinSenamhiWfs, juntarMapas, MAX_MAPAS, parseDepartamentos, parseMapa, urlDepartamentos, urlPropiedades, type InfoAviso } from './conectores/senamhiWfs.js'
import { parsePhisis, URL_PHISIS } from './conectores/phisis.js'
import { boletinIndeci, parseFeed, parsePost, URL_FEED, type PostIndeci } from './conectores/indeci.js'
import { calcularEstado } from './estado.js'
import { NOMBRES_FUENTE, type Area, type Boletin, type EstadoFuente, type Fuente } from './tipos.js'
import type { Ubigeo } from './ubigeo.js'

/** Acceso a la red con reintentos. Se inyecta para poder probar sin internet. */
export interface Red { texto(url: string): Promise<string>; json(url: string): Promise<unknown> }

export interface Almacen {
  /** Registros (sin polígonos) de todas las fuentes. */
  listar(): Promise<Boletin[]>
  cargarAreas(b: Boletin): Promise<Area[]>
  guardar(b: Boletin, areas: Area[] | null): Promise<void>
  /** Marca "revisado ahora" sin reescribir el documento. */
  tocar(ids: string[], ahora: Date): Promise<void>
  leerFuente(id: Fuente): Promise<EstadoFuente | null>
  guardarFuente(e: EstadoFuente): Promise<void>
}

export type TipoEvento = 'nuevo' | 'nivel_sube' | 'area_cambia' | 'vigencia_ampliada' | 'cancelado'
export interface Evento { tipo: TipoEvento; boletin: Boletin; previo?: Boletin }

export interface Presupuesto { wfs: number; detalles: number; posts: number }
export const PRESUPUESTO_POR_CICLO: Presupuesto = { wfs: 9, detalles: 3, posts: 14 }

const MAX_FEED = 40

interface Ctx { red: Red; almacen: Almacen; ubigeo: Ubigeo; ahora: Date; previos: Map<string, Boletin>; semilla: boolean; eventos: Evento[]; presupuesto: Presupuesto; log: (m: string) => void }

const notificable = (b: Boletin) => b.tipoDocumento !== 'boletin_informativo'
const activo = (b: Boletin) => b.estado === 'vigente' || b.estado === 'actualizado' || b.estado === 'programado' || b.estado === 'sin_vigencia'

export function eventosDe(previo: Boletin | undefined, nuevo: Boletin, semilla: boolean): Evento[] {
  // Un registro incompleto (todavía sin polígono) no se avisa: se avisa cuando se completa, ya con su ubicación
  if (semilla || !notificable(nuevo) || nuevo.incompleto) return []
  if (previo?.incompleto) previo = undefined
  const e: Evento[] = []
  if (!previo) {
    const reciente = Date.now() - Date.parse(nuevo.emitidoEn) < 24 * 3600_000
    if (activo(nuevo) && reciente) e.push({ tipo: 'nuevo', boletin: nuevo })
    return e
  }
  if (nuevo.estado === 'cancelado' && previo.estado !== 'cancelado') return [{ tipo: 'cancelado', boletin: nuevo, previo }]
  if (!activo(nuevo)) return e
  if (nuevo.nivelOrden > previo.nivelOrden) e.push({ tipo: 'nivel_sube', boletin: nuevo, previo })
  else if (nuevo.finEn && previo.finEn && Date.parse(nuevo.finEn) > Date.parse(previo.finEn)) e.push({ tipo: 'vigencia_ampliada', boletin: nuevo, previo })
  else if (nuevo.geoClave !== previo.geoClave && nuevo.tieneAreas && previo.tieneAreas) e.push({ tipo: 'area_cambia', boletin: nuevo, previo })
  return e
}

type Parcial = Omit<Boletin, 'version' | 'primeraVezEn' | 'cambioEn' | 'estado' | 'motivoEstado'>

/** Une el documento nuevo con lo que ya se sabía: versión, primera vez, estado. */
function consolidar(p: Parcial, previo: Boletin | undefined, ahora: Date, presente = true): Boletin {
  // Completar un registro que estaba incompleto no es "una actualización oficial"
  const base = previo?.incompleto ? undefined : previo
  const est = calcularEstado(p, ahora, base, presente)
  const cambio = !previo || previo.huella !== p.huella
  return {
    ...p, ...est,
    version: previo ? previo.version + (cambio && !previo.incompleto ? 1 : 0) : 1,
    primeraVezEn: previo?.primeraVezEn ?? ahora.toISOString(),
    cambioEn: cambio ? ahora.toISOString() : previo!.cambioEn,
  }
}

async function guardarYAvisar(c: Ctx, b: Boletin, areas: Area[] | null, previo?: Boletin) {
  await c.almacen.guardar(b, areas)
  c.eventos.push(...eventosDe(previo, b, c.semilla))
  c.previos.set(b.id, b)
}

/* ───────────── SENAMHI avisos meteorológicos (WFS de IDESEP) ───────────── */
/** Primer número a buscar cuando todavía no hay ningún aviso del año guardado. Los avisos anteriores a este ya vencieron. */
const SEMILLA_SENAMHI: Record<number, number> = { 2026: 500 }
const NUEVOS_POR_CICLO = 20

const anioLima = (d: Date) => new Date(d.getTime() - 5 * 3600_000).getUTCFullYear()

async function sincronizarSenamhi(c: Ctx): Promise<number> {
  const anio = anioLima(c.ahora)
  const propias = [...c.previos.values()].filter((b) => b.fuente === 'senamhi_met' && b.idOficial.endsWith(`-${anio}`))
  const maxNum = Math.max(0, ...propias.map((b) => Number(b.idOficial.split('-')[0])))
  const desde = maxNum > 0 ? maxNum + 1 : (SEMILLA_SENAMHI[anio] ?? 1)

  /** Todos los mapas (días) de un aviso. null si el número aún no existe. */
  async function infoDe(n: number): Promise<InfoAviso | null> {
    // Los mapas se piden a la vez; el primero que no existe corta la lista
    const todos = await Promise.all(Array.from({ length: MAX_MAPAS }, (_, k) => c.red.json(urlPropiedades(n, k + 1, anio)).then((j) => parseMapa(j, k + 1))))
    const partes: NonNullable<ReturnType<typeof parseMapa>>[] = []
    for (const p of todos) { if (!p) break; partes.push(p) }
    return partes.length ? juntarMapas(anio, partes) : null
  }

  // Candidatos: los números nuevos y los avisos ya guardados que siguen activos o quedaron incompletos
  const infos: InfoAviso[] = []
  for (let n = desde; n < desde + NUEVOS_POR_CICLO; n++) {
    const i = await infoDe(n)
    if (!i) break // no existe: es el último publicado
    infos.push(i)
  }
  for (const b of propias.filter((x) => x.incompleto || x.estado === 'vigente' || x.estado === 'actualizado' || x.estado === 'programado')) {
    const i = await infoDe(Number(b.idOficial.split('-')[0]))
    if (i) infos.push(i)
  }

  const tocados: string[] = []
  for (const info of infos) {
    const id = `senamhi_met:${info.numero}-${anio}`
    const previo = c.previos.get(id)
    const parcialFila = boletinSenamhiWfs(info, [], [], null, c.ubigeo, c.ahora)
    const finMs = Date.parse(info.fin)
    const vencido = c.ahora.getTime() > finMs

    if (previo && previo.huellaFila === parcialFila.huellaFila && !previo.incompleto) {
      const est = calcularEstado({ ...previo, canceladoPorFuente: previo.canceladoPorFuente }, c.ahora, previo, true)
      if (est.estado === previo.estado) { tocados.push(id); continue }
      await guardarYAvisar(c, { ...previo, ...est, sincronizadoEn: c.ahora.toISOString() }, null, previo) // por ejemplo: vigente -> vencido
      continue
    }

    // Departamentos y provincias oficiales del aviso
    let deps: { cod: string; nombre: string }[] = [], provs: { cod: string; nombre: string }[] = []
    let completo = true
    try {
      const r = await Promise.all(info.mapas.map((m) => c.red.json(urlDepartamentos(info.numero, m.mapa, anio)).then(parseDepartamentos)))
      deps = [...new Map(r.flatMap((x) => x.deps).map((d) => [d.cod, d])).values()]
      provs = [...new Map(r.flatMap((x) => x.provs).map((d) => [d.cod, d])).values()]
    } catch (e) { completo = false; c.log(`departamentos ${info.numero}: ${(e as Error).message}`) }

    // Polígonos: solo de avisos vigentes o programados con nivel 2 o más; se reutilizan si el aviso no cambió
    let areas: Area[] | null = []
    if (info.nivelMax >= 2 && !vencido && info.pub !== 4) {
      const reusar = previo?.geoClave && previo.tieneAreas && !previo.incompleto && previo.huellaFila === parcialFila.huellaFila
      if (reusar) areas = await c.almacen.cargarAreas(previo)
      else {
        const r = await areasDe(c, info)
        areas = r.areas; completo = completo && r.completo
      }
    } else if (previo?.tieneAreas) areas = await c.almacen.cargarAreas(previo) // vencido o cancelado: se conserva el último polígono

    const parcial = boletinSenamhiWfs(info, deps, provs, areas, c.ubigeo, c.ahora)
    const incompleto = !completo || (info.nivelMax >= 2 && !vencido && info.pub !== 4 && !areas?.length)
    const b = consolidar({ ...parcial, incompleto: incompleto || undefined, tieneAreas: !!areas?.length, geoClave: areas?.length ? `oficiales/geo/${parcial.id.replace(':', '_')}-${parcial.huella}.json` : undefined }, previo, c.ahora)
    await guardarYAvisar(c, b, areas?.length ? areas : null, previo)
  }
  if (tocados.length) await c.almacen.tocar(tocados, c.ahora)
  return infos.length
}

async function areasDe(c: Ctx, info: InfoAviso): Promise<{ areas: Area[]; completo: boolean }> {
  const salida: Area[] = []
  let completo = true
  const pedir: Promise<void>[] = []
  for (const m of info.mapas.filter((x) => x.niveles.some((n) => n >= 2))) {
    if (c.presupuesto.wfs <= 0) { completo = false; break }
    c.presupuesto.wfs--
    pedir.push(c.red.json(urlWfs(info.numero, m.mapa, info.anio)).then((j) => { salida.push(...areasDeWfs(j)) }, (e: Error) => { completo = false; c.log(`polígono ${info.numero}/${m.mapa}: ${e.message}`) }))
  }
  await Promise.all(pedir) // los mapas de un aviso se piden a la vez
  return { areas: compactarAreas(salida), completo }
}

/* ───────────── PHISIS ───────────── */
async function sincronizarPhisis(c: Ctx): Promise<number> {
  const lista = parsePhisis(await c.red.json(URL_PHISIS), c.ubigeo, c.ahora)
  const vistos = new Set<string>()
  const tocados: string[] = []
  for (const p of lista) {
    vistos.add(p.id)
    const previo = c.previos.get(p.id)
    if (previo && previo.huella === p.huella && previo.estado !== 'cancelado' && !previo.ausencias) { tocados.push(p.id); continue }
    await guardarYAvisar(c, consolidar({ ...p, ausencias: 0 }, previo, c.ahora), null, previo)
  }
  // Un aviso que deja de figurar se cancela solo tras dos revisiones seguidas, para no reaccionar a una respuesta incompleta
  for (const previo of [...c.previos.values()].filter((b) => b.fuente === 'phisis' && !vistos.has(b.id) && (b.estado === 'vigente' || b.estado === 'actualizado'))) {
    const ausencias = (previo.ausencias ?? 0) + 1
    if (ausencias < 2) { await c.almacen.guardar({ ...previo, ausencias }, null); c.previos.set(previo.id, { ...previo, ausencias }); continue }
    await guardarYAvisar(c, { ...consolidar({ ...previo }, previo, c.ahora, false), ausencias }, null, previo)
  }
  if (tocados.length) await c.almacen.tocar(tocados, c.ahora)
  return lista.length
}

/* ───────────── INDECI · COEN ───────────── */
async function sincronizarIndeci(c: Ctx): Promise<number> {
  const items = parseFeed(await c.red.texto(URL_FEED)).slice(0, MAX_FEED)
  const tocados: string[] = []
  for (const it of items) {
    const parcialId = boletinIndeci(it, null, c.ubigeo, c.ahora)
    const previo = c.previos.get(parcialId.id)
    if (previo && !previo.incompleto) { tocados.push(previo.id); continue }
    let post: PostIndeci | null = null
    if (c.presupuesto.posts > 0) {
      c.presupuesto.posts--
      try { post = parsePost(await c.red.texto(it.enlace)) } catch (e) { c.log(`publicación ${parcialId.idOficial}: ${(e as Error).message}`) }
    }
    const b = consolidar(boletinIndeci(it, post, c.ubigeo, c.ahora), previo, c.ahora)
    await guardarYAvisar(c, b, null, previo)
  }
  if (tocados.length) await c.almacen.tocar(tocados, c.ahora)
  return items.length
}

const FUENTES: { id: Fuente; correr: (c: Ctx) => Promise<number> }[] = [
  { id: 'senamhi_met', correr: sincronizarSenamhi },
  { id: 'phisis', correr: sincronizarPhisis },
  { id: 'indeci_coen', correr: sincronizarIndeci },
]

/**
 * Un ciclo de sincronización. Cada fuente va por separado: si una falla, las demás siguen y lo último que se obtuvo
 * de la que falló se conserva (con su antigüedad). Los intentos fallidos se cuentan en `errores`.
 */
export async function sincronizar(deps: { red: Red; almacen: Almacen; ubigeo: Ubigeo; ahora?: Date; log?: (m: string) => void; presupuesto?: Presupuesto; soloFuentes?: Fuente[] }) {
  const ahora = deps.ahora ?? new Date()
  const previosLista = await deps.almacen.listar()
  const c: Ctx = { red: deps.red, almacen: deps.almacen, ubigeo: deps.ubigeo, ahora, previos: new Map(previosLista.map((b) => [b.id, b])), semilla: previosLista.length === 0, eventos: [], presupuesto: { ...(deps.presupuesto ?? PRESUPUESTO_POR_CICLO) }, log: deps.log ?? (() => undefined) }
  const estados: EstadoFuente[] = []
  for (const f of FUENTES.filter((x) => !deps.soloFuentes || deps.soloFuentes.includes(x.id))) {
    const antes = (await deps.almacen.leerFuente(f.id)) ?? { id: f.id, nombre: NOMBRES_FUENTE[f.id], ultimoIntento: null, ultimoExito: null, ultimoError: null, errores: 0, registros: 0 }
    const e: EstadoFuente = { ...antes, nombre: NOMBRES_FUENTE[f.id], ultimoIntento: ahora.toISOString() }
    try {
      e.registros = await f.correr(c)
      e.ultimoExito = ahora.toISOString(); e.ultimoError = null; e.errores = 0
    } catch (err) {
      e.errores = antes.errores + 1
      e.ultimoError = (err as Error).message.slice(0, 300)
      c.log(`${f.id}: ${e.ultimoError}`)
    }
    await deps.almacen.guardarFuente(e)
    estados.push(e)
  }
  return { eventos: c.eventos, fuentes: estados, semilla: c.semilla }
}
