/**
 * SENAMHI · PHISIS: avisos hidrológicos por estación (aumento de caudal o nivel de un río).
 *
 * Fuente verificada: WFS público de IDESEP, capa g_dbphisis:aviso_hidro_pub (puntos de estación con nivel, texto oficial de
 * peligro y recomendación, distrito, provincia, departamento y cuenca).
 *   https://idesep.senamhi.gob.pe/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=g_dbphisis:aviso_hidro_pub&outputFormat=application/json
 * La capa solo contiene los avisos vigentes: si un aviso deja de aparecer, la sincronización lo marca como cancelado.
 */
import { fenomenoDe, huellaDe } from '../texto.js'
import type { Boletin } from '../tipos.js'
import type { Ubigeo } from '../ubigeo.js'
import { normalizar } from '../../soporte/logica.js'

export const URL_PHISIS = 'https://idesep.senamhi.gob.pe/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=g_dbphisis:aviso_hidro_pub&outputFormat=application/json'
export const URL_PHISIS_PAGINA = 'https://www.senamhi.gob.pe/?p=avisos-hidrologicos'

const ORDEN: Record<string, number> = { AMARILLO: 2, NARANJA: 3, ROJO: 4 }

interface Propiedades {
  nom_estacion?: string; latitud?: number; longitud?: number; fecha_hora?: string; nivel?: number; color_text?: string; id_aviso?: number; num_aviso?: number
  titulo?: string; peligro_nivel?: string; recomendacion_nivel?: string; nom_departamento?: string; nom_provincia?: string; nom_distrito?: string
  cod_cuenca?: string; nom_cuenca?: string; nom_und_hidro?: string
}

export function parsePhisis(json: unknown, ubigeo: Ubigeo, ahora: Date): Omit<Boletin, 'version' | 'primeraVezEn' | 'cambioEn' | 'estado' | 'motivoEstado'>[] {
  const fc = json as { features?: { properties: Propiedades; geometry?: { coordinates?: number[] } | null }[] }
  if (!Array.isArray(fc.features)) throw new Error('PHISIS: la respuesta no es una colección de elementos')
  return fc.features.filter((f) => f.properties?.id_aviso != null).map((f) => {
    const p = f.properties
    const color = normalizar(p.color_text ?? '').toUpperCase()
    const orden = ORDEN[color] ?? 0
    const u = p.nom_departamento && p.nom_distrito ? ubigeo.porTextoProv(p.nom_departamento, p.nom_provincia ?? '', p.nom_distrito) : null
    const dep = p.nom_departamento ? ubigeo.codDepartamento(p.nom_departamento) : null
    const lon = f.geometry?.coordinates?.[0] ?? p.longitud, lat = f.geometry?.coordinates?.[1] ?? p.latitud
    const emitido = p.fecha_hora ? new Date(p.fecha_hora).toISOString() : ahora.toISOString()
    const lugar = [p.nom_distrito, p.nom_provincia, p.nom_departamento].filter(Boolean).join(', ')
    const base = {
      id: `phisis:${p.id_aviso}`, fuente: 'phisis' as const, idOficial: String(p.id_aviso), institucion: 'SENAMHI · PHISIS', tipoDocumento: 'aviso' as const,
      titulo: `Aviso hidrológico N° ${p.num_aviso}: ${p.titulo ?? 'Aumento de caudal'}`.replace(/\s+/g, ' '),
      fenomeno: fenomenoDe(p.titulo ?? 'caudal del río') === 'otro' ? ('rio_inundacion' as const) : fenomenoDe(p.titulo ?? 'caudal del río'),
      nivelOficial: color || null, nivelOrden: orden, emitidoEn: emitido, inicioEn: emitido, finEn: null,
      ambito: { tipo: 'estacion' as const, texto: `Estación ${p.nom_estacion ?? '—'} (${lugar}). ${p.nom_cuenca ?? ''}. El aviso se refiere al río y a las zonas aledañas a la estación, no a todo el distrito.`.replace(/\s+\./g, '.').replace(/\.\./g, '.') },
      departamentos: dep ? [dep] : [], ubigeos: u ? [u] : [], areas: [],
      punto: lat != null && lon != null ? { lat, lon, nombre: p.nom_estacion ?? 'Estación' } : undefined,
      cuenca: p.nom_cuenca ?? undefined,
      descripcion: `${p.titulo ?? ''}. ${p.nom_und_hidro ?? ''}`.replace(/^\.\s*/, '').trim(),
      peligro: p.peligro_nivel || undefined, recomendaciones: p.recomendacion_nivel ? [p.recomendacion_nivel] : [],
      url: URL_PHISIS_PAGINA, urlDocumento: URL_PHISIS_PAGINA, sincronizadoEn: ahora.toISOString(), ttl: Math.floor(ahora.getTime() / 1000) + 90 * 86400,
    }
    return { ...base, huella: huellaDe([base.titulo, orden, emitido, u, p.peligro_nivel]) }
  })
}
