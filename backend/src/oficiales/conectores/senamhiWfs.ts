/**
 * SENAMHI · Avisos meteorológicos por el servicio WFS de IDESEP (el que SÍ responde desde la nube).
 *
 * El sitio web www.senamhi.gob.pe no responde a conexiones desde los servidores de AWS (se corta la conexión), así que el texto
 * del aviso (descripción por día y recomendaciones propias) no se puede leer desde aquí. El WFS público sí responde y trae lo
 * esencial y verificable de cada aviso: número, fechas, niveles, áreas (polígonos), departamentos y provincias, y la marca de
 * cancelación (pub = 4, comprobada contra los avisos cancelados de la web).
 *
 * Capas (https://idesep.senamhi.gob.pe/geoserver/ows):
 *   g_aviso:view_aviso      polígonos por nivel y mapa (día). Parámetro obligatorio: viewparams=qry:{número}_{mapa}_{año}
 *   g_aviso:view_aviso_aux  departamentos y provincias de posible afectación
 * La numeración de avisos es anual (por ejemplo, 506/2026).
 */
import { diaLima, huellaDe } from '../texto.js'
import type { Area, Boletin, Fenomeno } from '../tipos.js'
import type { Ubigeo } from '../ubigeo.js'
import { NOMBRE_NIVEL } from './senamhiMet.js'

const BASE = 'https://idesep.senamhi.gob.pe/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json'
export const urlPropiedades = (n: number, mapa: number, anio: number) =>
  `${BASE}&typeName=g_aviso:view_aviso&propertyName=nro_aviso,nro_mapa,nivel,fecha_emi,cod_fen,cod_even,fech_ini,fech_fin,pub&viewparams=qry:${n}_${mapa}_${anio}`
export const urlDepartamentos = (n: number, mapa: number, anio: number) => `${BASE}&typeName=g_aviso:view_aviso_aux&viewparams=qry:${n}_${mapa}_${anio}`
export const urlPaginaAvisos = (anio: number) => `https://www.senamhi.gob.pe/?p=aviso-meteorologico&anio=${anio}`
export const MAX_MAPAS = 6

/** Textos oficiales de SENAMHI para cada nivel (tomados de su página de avisos). Son generales, no específicos del aviso. */
export const TEXTO_NIVEL: Record<number, { peligro: string; recomendacion: string }> = {
  2: { peligro: 'Pueden ocurrir fenómenos meteorológicos peligrosos que, sin embargo, son normales en esta región.', recomendacion: 'Manténgase al corriente del desarrollo de la situación meteorológica. Sea prudente si realiza actividades al aire libre que puedan acarrear riesgos en caso de mal tiempo.' },
  3: { peligro: 'Se predicen fenómenos meteorológicos peligrosos.', recomendacion: 'Manténgase al corriente del desarrollo de la situación y cumpla los consejos e instrucciones dados por las autoridades.' },
  4: { peligro: 'Se predicen fenómenos meteorológicos de gran magnitud.', recomendacion: 'Sea extremadamente precavido. Esté al corriente en todo momento del desarrollo de la situación y cumpla los consejos e instrucciones dados por las autoridades.' },
}

/** Código de fenómeno/evento de SENAMHI → nombre. Solo los pares comprobados contra los títulos publicados; el resto queda genérico. */
const CODIGOS: Record<string, { nombre: string; fenomeno: Fenomeno }> = {
  '1/1': { nombre: 'Precipitaciones', fenomeno: 'lluvia' },
  '2/1': { nombre: 'Lluvia en la selva', fenomeno: 'lluvia' },
  '2/8': { nombre: 'Lluvia en la selva', fenomeno: 'lluvia' },
  '3/7': { nombre: 'Llovizna', fenomeno: 'lluvia' },
  '3/3': { nombre: 'Incremento de viento', fenomeno: 'viento' },
  '4/5': { nombre: 'Nevada', fenomeno: 'nevada_granizo' },
  '5/6': { nombre: 'Incremento de temperatura', fenomeno: 'temperatura' },
  '5/2': { nombre: 'Descenso de temperatura', fenomeno: 'temperatura' },
  '7/2': { nombre: 'Descenso de temperatura', fenomeno: 'temperatura' },
  '7/6': { nombre: 'Incremento de temperatura', fenomeno: 'temperatura' },
  '7/4': { nombre: 'Friaje', fenomeno: 'temperatura' },
  '9/4': { nombre: 'Friaje', fenomeno: 'temperatura' },
  '10/3': { nombre: 'Incremento de viento', fenomeno: 'viento' },
}
export const nombreDeCodigo = (fen: string, even: string) => CODIGOS[`${Number(fen)}/${Number(even)}`] ?? { nombre: 'Fenómeno meteorológico', fenomeno: 'otro' as Fenomeno }

export interface MapaAviso { mapa: number; niveles: number[]; ini: string; fin: string }
export interface InfoAviso {
  numero: number
  anio: number
  emision: string
  codFen: string
  codEven: string
  /** 3 = publicado; 4 = cancelado (verificado contra los avisos cancelados de la web de SENAMHI). */
  pub: number
  mapas: MapaAviso[]
  nivelMax: number
  inicio: string
  fin: string
}

interface Fc { features?: { properties: Record<string, unknown> }[] }

/** Un mapa (día) del aviso a partir de la capa de propiedades. null si no existe. */
export function parseMapa(json: unknown, mapa: number): { info: Omit<InfoAviso, 'anio' | 'mapas' | 'inicio' | 'fin' | 'nivelMax'>; mapa: MapaAviso } | null {
  const fs = (json as Fc).features
  if (!Array.isArray(fs)) throw new Error('SENAMHI WFS: respuesta inesperada')
  if (!fs.length) return null
  const p = fs[0].properties
  const niveles = [...new Set(fs.map((f) => Number(String(f.properties.nivel ?? '').replace(/\D/g, ''))).filter((n) => n >= 1))].sort()
  const ini = String(p.fech_ini ?? ''), fin = String(p.fech_fin ?? '')
  return {
    info: { numero: Number(p.nro_aviso), emision: String(p.fecha_emi ?? '').slice(0, 10), codFen: String(p.cod_fen ?? ''), codEven: String(p.cod_even ?? ''), pub: Number(p.pub ?? 3) },
    mapa: { mapa, niveles, ini, fin },
  }
}

export function juntarMapas(anio: number, partes: { info: Omit<InfoAviso, 'anio' | 'mapas' | 'inicio' | 'fin' | 'nivelMax'>; mapa: MapaAviso }[]): InfoAviso {
  const mapas = partes.map((x) => x.mapa)
  return {
    ...partes[0].info, anio, mapas,
    nivelMax: Math.max(0, ...mapas.flatMap((m) => m.niveles)),
    inicio: mapas.map((m) => m.ini).sort()[0], fin: mapas.map((m) => m.fin).sort().pop()!,
  }
}

export function parseDepartamentos(json: unknown): { deps: { cod: string; nombre: string }[]; provs: { cod: string; nombre: string }[] } {
  const fs = (json as Fc).features ?? []
  const deps = new Map<string, string>(), provs = new Map<string, string>()
  for (const f of fs) {
    const p = f.properties
    if (p.iddpto) deps.set(String(p.iddpto), String(p.nombdep ?? ''))
    if (p.idprov) provs.set(String(p.idprov), String(p.nombprov ?? ''))
  }
  return { deps: [...deps].map(([cod, nombre]) => ({ cod, nombre })), provs: [...provs].map(([cod, nombre]) => ({ cod, nombre })) }
}

export type ParcialSenamhi = Omit<Boletin, 'version' | 'primeraVezEn' | 'cambioEn' | 'estado' | 'motivoEstado'>

export function boletinSenamhiWfs(info: InfoAviso, deps: { cod: string; nombre: string }[], provs: { cod: string; nombre: string }[], areas: Area[] | null, ubigeo: Ubigeo, ahora: Date): ParcialSenamhi {
  const conAreas = areas ?? []
  const todos = conAreas.flatMap((a) => a.poligonos)
  const ubigeos = todos.length ? ubigeo.distritosEn(todos) : []
  const codsDep = [...new Set(deps.map((d) => d.cod).concat(deps.length ? [] : ubigeos.map((u) => u.slice(0, 2))))].sort()
  const nombresDep = deps.map((d) => d.nombre).filter(Boolean)
  const { nombre, fenomeno } = nombreDeCodigo(info.codFen, info.codEven)
  const nivelNombre = NOMBRE_NIVEL[info.nivelMax] ?? null
  const dias = info.mapas.length
  const tipo = todos.length ? 'poligono' as const : codsDep.length ? 'departamentos' as const : 'sin_cobertura' as const
  const sus = TEXTO_NIVEL[info.nivelMax]
  const id = `${info.numero}-${info.anio}`
  const base = {
    id: `senamhi_met:${id}`, fuente: 'senamhi_met' as const, idOficial: id, institucion: 'SENAMHI', tipoDocumento: 'aviso' as const,
    titulo: `Aviso meteorológico N° ${info.numero}: ${nombre}`, fenomeno,
    nivelOficial: nivelNombre, nivelOrden: info.nivelMax >= 2 ? info.nivelMax : 0,
    emitidoEn: diaLima(info.emision) ?? ahora.toISOString(), inicioEn: info.inicio || null, finEn: info.fin || null,
    ambito: {
      tipo,
      texto: tipo === 'poligono' ? `Áreas oficiales con aviso${nombresDep.length ? `. Departamentos: ${nombresDep.join(', ')}` : ''}` : tipo === 'departamentos' ? `Departamentos: ${nombresDep.join(', ')}. El polígono oficial todavía no está disponible.` : 'La cobertura geográfica del aviso no está disponible.',
    },
    departamentos: codsDep, ubigeos, areas: conAreas,
    descripcion: `Aviso meteorológico de SENAMHI con áreas de nivel ${[...new Set(info.mapas.flatMap((m) => m.niveles).filter((n) => n >= 2))].map((n) => NOMBRE_NIVEL[n]).join(', ') || 'sin nivel'} durante ${dias} ${dias === 1 ? 'día' : 'días'}.${provs.length ? ` Provincias: ${provs.map((p) => p.nombre).slice(0, 25).join(', ')}${provs.length > 25 ? '…' : ''}.` : ''} El texto completo del aviso (descripción por día) está en la página oficial de SENAMHI.`,
    peligro: sus?.peligro, recomendaciones: sus ? [sus.recomendacion] : [],
    url: urlPaginaAvisos(info.anio), urlDocumento: urlPaginaAvisos(info.anio),
    sincronizadoEn: ahora.toISOString(), canceladoPorFuente: info.pub === 4 || undefined,
    ttl: Math.floor(ahora.getTime() / 1000) + 90 * 86400,
  }
  const huellaFila = huellaDe({ v: 2, n: info.numero, a: info.anio, p: info.pub, m: info.mapas })
  return { ...base, huellaFila, huella: huellaDe([base.titulo, base.nivelOrden, base.inicioEn, base.finEn, info.pub, ubigeos.length, areas?.map((a) => [a.nivelOrden, a.desde, a.hasta, a.poligonos.length]), nombresDep]) }
}
