/**
 * INDECI · COEN: boletines informativos, avisos de corto plazo, avisos hidrológicos y reportes de emergencia.
 *
 * Fuentes verificadas (diciembre 2026):
 *  - RSS de WordPress: https://portal.indeci.gob.pe/emergencias/feed/  (se actualiza varias veces al día)
 *  - Cada publicación trae su texto de vigencia y un PDF oficial.
 * Los avisos y boletines publican su cobertura territorial dentro del PDF; ese PDF NO se procesa automáticamente,
 * así que esos documentos quedan "sin cobertura geográfica disponible". Los reportes de emergencia nombran el distrito
 * en el título y sí se ubican.
 */
import { fechaDMA, fenomenoDe, huellaDe, decodificar, sinEtiquetas } from '../texto.js'
import type { Boletin, TipoDocumento } from '../tipos.js'
import type { Ubigeo } from '../ubigeo.js'
import { normalizar } from '../../soporte/logica.js'

export const URL_FEED = 'https://portal.indeci.gob.pe/emergencias/feed/'

export interface ItemFeed { titulo: string; enlace: string; publicadoEn: string }

export function parseFeed(xml: string): ItemFeed[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g)
  if (!items) throw new Error('INDECI: el RSS no trae publicaciones (cambió el formato)')
  const campo = (s: string, c: string) => { const m = s.match(new RegExp(`<${c}>([\\s\\S]*?)</${c}>`)); return m ? decodificar(m[1].replace(/<!\[CDATA\[|\]\]>/g, '')).trim() : '' }
  return items.map((s) => {
    const f = new Date(campo(s, 'pubDate'))
    return { titulo: campo(s, 'title').replace(/\s+/g, ' '), enlace: campo(s, 'link'), publicadoEn: Number.isNaN(f.getTime()) ? new Date(0).toISOString() : f.toISOString() }
  }).filter((i) => i.enlace && i.titulo)
}

export interface PostIndeci { vigenciaDesde: string | null; vigenciaHasta: string | null; pdf: string | null; texto: string }

export function parsePost(html: string): PostIndeci {
  const i = html.indexOf('<article')
  const cuerpo = i >= 0 ? html.slice(i, html.indexOf('</article>', i) > 0 ? html.indexOf('</article>', i) : undefined) : html
  const texto = sinEtiquetas(cuerpo.replace(/<h1[\s\S]*?<\/h1>/, ' '))
  const pdf = cuerpo.match(/href="([^"]+\.pdf)"/i)?.[1] ?? null
  const v = texto.match(/VIGENCIA:\s*(?:Del\s*)?([^\n]*?)\s+al\s+(\d{1,2}[-/]\d{1,2}[-/]\d{4}(?:\s*\(?\s*\d{1,2}:\d{2}[^)]*\)?)?)/i)
  return { vigenciaDesde: v ? fechaDMA(v[1]) : null, vigenciaHasta: v ? fechaDMA(v[2]) : null, pdf, texto }
}

export function tipoDe(titulo: string): TipoDocumento {
  const t = normalizar(titulo)
  if (/^reporte (complementario|preliminar)|emergencia/.test(t)) return 'reporte_emergencia'
  if (/aviso de corto plazo|aviso hidrologico|aviso meteorologico|aviso de/.test(t)) return 'aviso'
  return 'boletin_informativo'
}

/** "… LLUVIAS INTENSAS EN EL DISTRITO DE IGNACIO ESCUDERO – PIURA" */
export function lugarDeReporte(titulo: string): { fenomeno: string; distrito: string; departamento: string } | null {
  const m = titulo.replace(/\s+/g, ' ').match(/\)?\s*([A-ZÁÉÍÓÚÑ ,.\-()]+?)\s+EN EL DISTRITO DE\s+(.+?)\s+[–—-]\s+([A-ZÁÉÍÓÚÑ ]+)\s*$/i)
  return m ? { fenomeno: m[1].trim(), distrito: m[2].trim(), departamento: m[3].trim() } : null
}

export const slugDe = (enlace: string) => enlace.replace(/\/+$/, '').split('/').pop() ?? enlace

export function boletinIndeci(item: ItemFeed, post: PostIndeci | null, ubigeo: Ubigeo, ahora: Date): Omit<Boletin, 'version' | 'primeraVezEn' | 'cambioEn' | 'estado' | 'motivoEstado'> {
  const tipo = tipoDe(item.titulo)
  const lugar = tipo === 'reporte_emergencia' ? lugarDeReporte(item.titulo) : null
  const u = lugar ? ubigeo.porTexto(lugar.departamento, lugar.distrito) : null
  const dep = lugar ? ubigeo.codDepartamento(lugar.departamento) : null
  const titulo = item.titulo.replace(/^REPORTE COMPLEMENTARIO N\.?[°º]\s*/i, 'Reporte complementario N° ').replace(/N\.[°º]/g, 'N°')
  const base = {
    id: `indeci_coen:${slugDe(item.enlace)}`, fuente: 'indeci_coen' as const, idOficial: slugDe(item.enlace), institucion: 'INDECI · COEN', tipoDocumento: tipo,
    titulo, fenomeno: fenomenoDe(lugar?.fenomeno ?? item.titulo), nivelOficial: null as string | null, nivelOrden: 0,
    emitidoEn: item.publicadoEn, inicioEn: post?.vigenciaDesde ?? null, finEn: post?.vigenciaHasta ?? null,
    ambito: lugar
      ? { tipo: (u ? 'distritos' : dep ? 'departamentos' : 'sin_cobertura') as 'distritos' | 'departamentos' | 'sin_cobertura', texto: `Distrito de ${lugar.distrito}, ${lugar.departamento}${u ? '' : ' (no se pudo asociar a un UBIGEO con certeza)'}` }
      : { tipo: 'sin_cobertura' as const, texto: 'La cobertura geográfica está en el documento PDF oficial; Vigía no la procesa automáticamente.' },
    departamentos: dep ? [dep] : [], ubigeos: u ? [u] : [], areas: [],
    descripcion: post?.texto && post.texto.length < 1500 ? post.texto : '', recomendaciones: [] as string[],
    url: item.enlace, urlDocumento: post?.pdf ?? null, sincronizadoEn: ahora.toISOString(), ttl: Math.floor(ahora.getTime() / 1000) + 90 * 86400,
    incompleto: post === null || undefined,
  }
  return { ...base, huella: huellaDe([base.titulo, base.inicioEn, base.finEn, base.urlDocumento, u]) }
}
