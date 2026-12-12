/**
 * SENAMHI · Avisos meteorológicos.
 *
 * Fuentes verificadas (diciembre 2026):
 *  - Listado: https://www.senamhi.gob.pe/?p=aviso-meteorologico  (HTML; las filas vienen en `var AVMET_FILAS = [...]`)
 *  - Detalle: https://www.senamhi.gob.pe/?p=aviso-meteorologico-detalle&a={año}&b={id}&c=00&d=SENA
 *  - Polígonos: WFS https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows  capa g_aviso:view_aviso, viewparams=qry:{n}_{mapa}_{año}
 * No hay API REST ni CAP publicado: se consultan las publicaciones oficiales con consultas automatizadas de lectura.
 */
import { aGeoJson, cajaDe, poligonosDeGeoJson, type Poligono } from '../geo.js'
import { decodificar, diaLima, fechaEnTexto, fenomenoDe, huellaDe, sinEtiquetas } from '../texto.js'
import type { Area, Boletin } from '../tipos.js'
import type { Ubigeo } from '../ubigeo.js'

export const URL_LISTADO = 'https://www.senamhi.gob.pe/?p=aviso-meteorologico'
export const urlDetalle = (anio: number | string, id: string) => `https://www.senamhi.gob.pe/?p=aviso-meteorologico-detalle&a=${anio}&b=${encodeURIComponent(id)}&c=00&d=SENA`
export const urlWfs = (numero: number, mapa: number, anio: number) =>
  'https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=g_aviso:view_aviso&outputFormat=application/json' +
  `&viewparams=qry:${numero}_${mapa}_${anio}&cql_filter=${encodeURIComponent("nivel IN ('Nivel 2','Nivel 3','Nivel 4')")}`

export const NOMBRE_NIVEL: Record<number, string> = { 2: 'AMARILLO', 3: 'NARANJA', 4: 'ROJO' }
/** Tolerancia de simplificación: 0,01° ≈ 1,1 km. Es un recurso de visualización y de pertenencia aproximada. */
export const TOLERANCIA_AVISO = 0.01

export interface FilaListado {
  marca: '' | 'v' | 'e'
  idAviso: string
  anio: number
  titulo: string
  numero: number
  emision: string
  inicio: string
  fin: string
  horas: number | null
  nivelMax: number
}

export function parseListado(html: string): FilaListado[] {
  const m = html.match(/var\s+AVMET_FILAS\s*=\s*(\[\s*\[[\s\S]*?\]\s*\])\s*;/)
  if (!m) throw new Error('SENAMHI: no se encontró el listado de avisos (cambió el formato de la página)')
  const filas = JSON.parse(m[1]) as unknown[][]
  return filas.map((f) => ({
    marca: f[0] === 'v' || f[0] === 'e' ? f[0] : '',
    idAviso: String(f[1]), anio: Number(f[2]), titulo: decodificar(String(f[3])).replace(/\s+/g, ' ').trim(), numero: Number(f[4]),
    emision: String(f[5]), inicio: String(f[6]), fin: String(f[7]), horas: f[8] === '' || f[8] == null ? null : Number(f[8]), nivelMax: Number(f[9]) || 0,
  }))
}

export interface DetalleAviso {
  idAviso: string
  numero: number | null
  titulo: string
  nivelMax: number
  descripcion: string
  inicioEn: string | null
  finEn: string | null
  departamentos: string[]
  mapas: number
  niveles: Record<number, { peligro: string; recomendacion: string }>
}

/** La página de detalle trae todos los avisos vigentes en pestañas: un documento puede describir varios avisos. */
export function parseDetalle(html: string): DetalleAviso[] {
  const re = /<div class="tab-pane fade[^"]*" id="tabs-(\d+)"/g
  const marcas: { id: string; i: number }[] = []
  let r: RegExpExecArray | null
  while ((r = re.exec(html)) !== null) marcas.push({ id: r[1], i: r.index })
  return marcas.map((mk, k) => {
    const p = html.slice(mk.i, k + 1 < marcas.length ? marcas[k + 1].i : html.length)
    const num = p.match(/Aviso N(?:&deg;|°|º)\s*(\d+)/)
    const nivel = p.match(/avmet-nivel-(\d)/)
    const titulo = p.match(/<h1[^>]*aviso-vigente[^>]*>([\s\S]*?)<\/h1>/)
    const ini = p.match(/Inicio del evento:(?:<\/strong>)?<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/)
    const fin = p.match(/Fin del evento:(?:<\/strong>)?<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/)
    const desc = p.match(/Periodo de vigencia del aviso:[\s\S]*?<div class="row">\s*<div class="col-lg-12[^"]*">([\s\S]*?)<\/div>/)
    const deps = [...p.matchAll(/class="avmet-link avmet-dep"[^>]*>([^<]+)<\/a>/g)].map((x) => decodificar(x[1]).trim())
    const mapas = Math.max(0, ...[...p.matchAll(/data-mp="(\d+)"/g)].map((x) => Number(x[1])))
    const niveles: DetalleAviso['niveles'] = {}
    const bloque = p.match(/<div class="avmet-niveles-texto">([\s\S]*?)<hr>/)
    if (bloque) {
      for (const b of bloque[1].matchAll(/<div data-n="(\d)"[^>]*>([\s\S]*?)<\/div>/g)) {
        const ps = [...b[2].matchAll(/<p>([\s\S]*?)<\/p>/g)].map((x) => sinEtiquetas(x[1]))
        niveles[Number(b[1])] = { peligro: ps[0] ?? '', recomendacion: ps[1] ?? '' }
      }
    }
    return {
      idAviso: mk.id, numero: num ? Number(num[1]) : null, titulo: titulo ? sinEtiquetas(titulo[1]) : '', nivelMax: nivel ? Number(nivel[1]) : 0,
      descripcion: desc ? sinEtiquetas(desc[1]) : '', inicioEn: ini ? fechaEnTexto(sinEtiquetas(ini[1])) : null, finEn: fin ? fechaEnTexto(sinEtiquetas(fin[1])) : null,
      departamentos: deps, mapas, niveles,
    }
  })
}

/** Respuesta del WFS a áreas con nivel. Se descarta el "Nivel 1" (sin aviso). */
export function areasDeWfs(json: unknown, tolerancia = TOLERANCIA_AVISO): Area[] {
  const fc = json as { features?: { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> }[] }
  const salida: Area[] = []
  for (const f of fc.features ?? []) {
    const n = Number(String(f.properties.nivel ?? '').replace(/\D/g, ''))
    if (n < 2) continue
    const poligonos = poligonosDeGeoJson(f.geometry, tolerancia)
    if (!poligonos.length) continue
    salida.push({ nivelOficial: NOMBRE_NIVEL[n] ?? `NIVEL ${n}`, nivelOrden: n, desde: String(f.properties.fech_ini ?? ''), hasta: String(f.properties.fech_fin ?? ''), poligonos })
  }
  return salida
}

/** Une áreas del mismo nivel y día para guardar menos. */
export function compactarAreas(areas: Area[]): Area[] {
  const m = new Map<string, Area>()
  for (const a of areas) {
    const k = `${a.nivelOrden}|${a.desde}|${a.hasta}`
    const x = m.get(k)
    if (x) x.poligonos.push(...a.poligonos); else m.set(k, { ...a, poligonos: [...a.poligonos] })
  }
  return [...m.values()].sort((a, b) => a.desde.localeCompare(b.desde) || a.nivelOrden - b.nivelOrden)
}

export interface EntradaSenamhi {
  fila: FilaListado
  detalle: DetalleAviso | null
  /** null = todavía no se descargaron los polígonos. */
  areas: Area[] | null
}

export function boletinSenamhi(e: EntradaSenamhi, ubigeo: Ubigeo, ahora: Date): Omit<Boletin, 'version' | 'primeraVezEn' | 'cambioEn' | 'estado' | 'motivoEstado'> {
  const { fila, detalle } = e
  const areas = e.areas ?? []
  const todos: Poligono[] = areas.flatMap((a) => a.poligonos)
  const ubigeos = todos.length ? ubigeo.distritosEn(todos) : []
  const depsTexto = (detalle?.departamentos ?? []).map((d) => ubigeo.codDepartamento(d)).filter((x): x is string => !!x)
  const departamentos = [...new Set(depsTexto.length ? depsTexto : ubigeos.map((u) => u.slice(0, 2)))].sort()
  const inicioEn = detalle?.inicioEn ?? diaLima(fila.inicio)
  const finEn = detalle?.finEn ?? diaLima(fila.fin, true)
  const nivel = detalle?.nivelMax || fila.nivelMax
  const rec = detalle?.niveles[nivel]
  const nombresDeps = (detalle?.departamentos ?? []).join(', ')
  const tipo = todos.length ? 'poligono' : departamentos.length ? 'departamentos' : 'sin_cobertura'
  const base = {
    id: `senamhi_met:${fila.numero}-${fila.anio}`, fuente: 'senamhi_met' as const, idOficial: `${fila.numero}-${fila.anio}`,
    institucion: 'SENAMHI', tipoDocumento: 'aviso' as const, titulo: `Aviso meteorológico N° ${fila.numero}: ${fila.titulo}`,
    fenomeno: fenomenoDe(fila.titulo), nivelOficial: NOMBRE_NIVEL[nivel] ?? null, nivelOrden: nivel >= 2 ? nivel : 0,
    emitidoEn: diaLima(fila.emision) ?? ahora.toISOString(), inicioEn, finEn,
    ambito: {
      tipo: tipo as 'poligono' | 'departamentos' | 'sin_cobertura',
      texto: tipo === 'poligono' ? `Áreas oficiales con aviso. Departamentos: ${nombresDeps || 'ver documento'}` : tipo === 'departamentos' ? `Departamentos: ${nombresDeps}. El polígono oficial aún no está disponible.` : 'La cobertura geográfica del aviso no está disponible.',
    },
    departamentos, ubigeos, areas,
    descripcion: detalle?.descripcion ?? '', peligro: rec?.peligro || undefined, recomendaciones: rec?.recomendacion ? [rec.recomendacion] : [],
    url: urlDetalle(fila.anio, fila.idAviso), urlDocumento: urlDetalle(fila.anio, fila.idAviso),
    sincronizadoEn: ahora.toISOString(), incompleto: e.areas === null || undefined,
    ttl: Math.floor(ahora.getTime() / 1000) + 90 * 86400,
  }
  return { ...base, huella: huellaDe({ t: base.titulo, n: base.nivelOrden, i: inicioEn, f: finEn, d: base.descripcion, u: ubigeos.length, c: cajaDe(todos.length ? todos : [[[[0, 0], [0, 0], [0, 0], [0, 0]]]]), a: areas.map((x) => [x.nivelOrden, x.desde, x.hasta, x.poligonos.length]) }) }
}

export { aGeoJson }
