import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { boletinIndeci, lugarDeReporte, parseFeed, parsePost, tipoDe } from '../src/oficiales/conectores/indeci.js'
import { parsePhisis } from '../src/oficiales/conectores/phisis.js'
import { areasDeWfs, parseDetalle, parseListado, urlDetalle, urlWfs, URL_LISTADO } from '../src/oficiales/conectores/senamhiMet.js'
import { coincidir, cruzaAreas, ordenar, pasaFiltros, type Filtros } from '../src/oficiales/consulta.js'
import { calcularEstado, esActivo } from '../src/oficiales/estado.js'
import { enPoligono, poligonosDeGeoJson, simplificar, type Poligono } from '../src/oficiales/geo.js'
import { crearRed } from '../src/oficiales/red.js'
import { sincronizar, type Almacen, type Red } from '../src/oficiales/sincronizar.js'
import { fechaDMA, fechaEnTexto, fenomenoDe } from '../src/oficiales/texto.js'
import type { Area, Boletin, EstadoFuente, Fuente } from '../src/oficiales/tipos.js'
import { Ubigeo, type DatosUbigeo } from '../src/oficiales/ubigeo.js'
import { URL_FEED } from '../src/oficiales/conectores/indeci.js'
import { boletinSenamhiWfs, juntarMapas, nombreDeCodigo, parseDepartamentos, parseMapa } from '../src/oficiales/conectores/senamhiWfs.js'
import { URL_PHISIS } from '../src/oficiales/conectores/phisis.js'
import { destinatarios, destinosReporte, huellaAviso, mensaje, mensajeReporte, tiposDe, TIPOS_AVISO, validarSuscripcion, type Suscripcion } from '../src/oficiales/push.js'

const fx = (n: string) => readFileSync(new URL(`../src/oficiales/fixtures/${n}`, import.meta.url), 'utf8')
const ubigeo = new Ubigeo(JSON.parse(readFileSync(new URL('../data/ubigeo.json', import.meta.url), 'utf8')) as DatosUbigeo)
const AHORA = new Date('2026-12-11T21:00:00Z') // 16:00 en Lima

describe('geometría', () => {
  const cuadro: Poligono = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]]
  it('punto dentro, fuera y dentro de un hueco', () => {
    expect(enPoligono(cuadro, 2, 2)).toBe(true)
    expect(enPoligono(cuadro, 12, 2)).toBe(false)
    expect(enPoligono(cuadro, 5, 5)).toBe(false)
  })
  it('simplificar quita vértices sin mover la forma más que la tolerancia', () => {
    const linea: [number, number][] = Array.from({ length: 101 }, (_, i) => [i, Math.sin(i / 10) * 0.001])
    const s = simplificar(linea, 0.01)
    expect(s.length).toBeLessThan(10)
    expect(s[0]).toEqual(linea[0]); expect(s[s.length - 1]).toEqual(linea[100])
  })
  it('convierte GeoJSON y descarta polígonos más pequeños que la tolerancia', () => {
    const g = { type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]], [[[5, 5], [5.0001, 5], [5.0001, 5.0001], [5, 5.0001], [5, 5]]]] }
    expect(poligonosDeGeoJson(g, 0.01)).toHaveLength(1)
  })
})

describe('UBIGEO con los límites oficiales (INEI)', () => {
  it('cubre el país', () => { expect(ubigeo.total).toBeGreaterThan(1850); expect(ubigeo.total).toBeLessThan(1900) })
  it.each([
    ['Plaza de Armas de Lima', -12.0464, -77.0300, '150101', 'LIMA'],
    ['Piura', -5.1945, -80.6328, '200101', 'PIURA'],
    ['Chiclayo', -6.7714, -79.8409, '140101', 'LAMBAYEQUE'],
    ['Cusco', -13.5170, -71.9785, '080101', 'CUSCO'],
    ['Iquitos', -3.7437, -73.2516, '160101', 'LORETO'],
  ])('%s', (_n, lat, lon, u, dep) => {
    const r = ubigeo.ubicar(lat, lon)
    expect(r?.ubigeo).toBe(u); expect(r?.departamento).toBe(dep)
  })
  it('un punto en el océano o en otro país no tiene UBIGEO', () => {
    expect(ubigeo.ubicar(-12, -85)).toBeNull() // Pacífico
    expect(ubigeo.ubicar(-34.6, -58.4)).toBeNull() // Buenos Aires
  })
  it('resuelve nombres de departamento, distrito y provincia', () => {
    expect(ubigeo.codDepartamento('La Libertad')).toBe('13')
    expect(ubigeo.porTextoProv('PIURA', 'SULLANA', 'LANCONES')).toBeTruthy()
    expect(ubigeo.porTexto('PIURA', 'IGNACIO ESCUDERO')).toBeTruthy()
  })
  it('lista distritos tocados por un área', () => {
    const area: Poligono[] = [[[[-80.8, -5.4], [-80.4, -5.4], [-80.4, -4.9], [-80.8, -4.9], [-80.8, -5.4]]]]
    const l = ubigeo.distritosEn(area)
    expect(l).toContain('200101')
    expect(l.every((u) => u.startsWith('20'))).toBe(true)
  })
})

describe('SENAMHI avisos meteorológicos (documentos reales guardados)', () => {
  const filas = parseListado(fx('senamhi-listado.html'))
  it('lee el listado', () => {
    expect(filas).toHaveLength(16)
    expect(filas[0]).toMatchObject({ numero: 514, anio: 2026, marca: 'e', nivelMax: 2 })
    expect(filas.find((f) => f.numero === 506)).toMatchObject({ marca: 'v', nivelMax: 4, horas: 72, idAviso: '29437' })
  })
  it('falla con un mensaje claro si cambia el formato', () => { expect(() => parseListado('<html></html>')).toThrow(/listado de avisos/) })
  const det = parseDetalle(fx('senamhi-detalle.html'))
  it('lee el detalle: descripción, departamentos, mapas y recomendaciones oficiales', () => {
    const d = det.find((x) => x.idAviso === '29437')!
    expect(d.numero).toBe(506); expect(d.nivelMax).toBe(4); expect(d.mapas).toBe(3)
    expect(d.departamentos).toContain('PIURA'); expect(d.departamentos).toContain('TUMBES')
    expect(d.descripcion).toMatch(/continuarán las precipitaciones/)
    expect(d.niveles[4].recomendacion).toMatch(/extremadamente precavido/)
    expect(d.inicioEn).toBe('2026-12-09T05:00:00.000Z') // 00:00 en Lima
    expect(d.finEn).toBe('2026-12-12T04:59:00.000Z') // 23:59 en Lima
  })
  it('las direcciones de consulta son las oficiales', () => {
    expect(urlDetalle(2026, '29437')).toBe('https://www.senamhi.gob.pe/?p=aviso-meteorologico-detalle&a=2026&b=29437&c=00&d=SENA')
    expect(urlWfs(506, 2, 2026)).toContain('viewparams=qry:506_2_2026')
    expect(URL_LISTADO).toContain('senamhi.gob.pe')
  })
  it('descarta el nivel 1 y conserva niveles 2 a 4', () => {
    const cuadro = { type: 'Polygon', coordinates: [[[-81, -5], [-80, -5], [-80, -4], [-81, -4], [-81, -5]]] }
    const a = areasDeWfs({ features: [
      { geometry: cuadro, properties: { nivel: 'Nivel 1', fech_ini: 'a', fech_fin: 'b' } },
      { geometry: cuadro, properties: { nivel: 'Nivel 3', fech_ini: '2026-12-09T05:00:00Z', fech_fin: '2026-12-10T04:59:59Z' } },
    ] })
    expect(a).toHaveLength(1); expect(a[0]).toMatchObject({ nivelOrden: 3, nivelOficial: 'NARANJA' })
  })
})

describe('PHISIS (WFS real guardado)', () => {
  const l = parsePhisis(JSON.parse(fx('phisis-avisos.json')), ubigeo, AHORA)
  it('lee los avisos hidrológicos con su nivel oficial y recomendación', () => {
    expect(l).toHaveLength(6)
    const rojo = l.find((x) => x.nivelOficial === 'ROJO')!
    expect(rojo.nivelOrden).toBe(4); expect(rojo.fuente).toBe('phisis'); expect(rojo.recomendaciones[0]).toMatch(/precauciones/)
    expect(rojo.ambito.tipo).toBe('estacion'); expect(rojo.punto?.nombre).toBe('PTE. SIMÓN RODRÍGUEZ')
  })
  it('asocia el distrito de la estación a su UBIGEO', () => {
    const lanc = l.find((x) => x.titulo.includes('LA ARDILLA'))!
    expect(lanc.ubigeos).toHaveLength(1); expect(lanc.ubigeos[0].startsWith('20')).toBe(true)
  })
  it('rechaza una respuesta que no es una colección', () => { expect(() => parsePhisis({ error: 1 }, ubigeo, AHORA)).toThrow(/colección/) })
})

describe('INDECI · COEN (RSS real guardado)', () => {
  const items = parseFeed(fx('indeci-emergencias.xml'))
  it('lee el RSS', () => { expect(items.length).toBe(12); expect(items[0].publicadoEn).toBe('2026-12-11T21:55:31.000Z') })
  it('clasifica por título', () => {
    expect(tipoDe('REPORTE COMPLEMENTARIO N.° 17248 – 11/12/2026')).toBe('reporte_emergencia')
    expect(tipoDe('BOLETÍN INFORMATIVO DE AVISO HIDROLÓGICO N°1908-2026-INDECI/COEN')).toBe('aviso')
    expect(tipoDe('BOLETÍN INFORMATIVO N°345 MONITOREO DE PELIGROS Y PERSPECTIVAS')).toBe('boletin_informativo')
  })
  it('ubica un reporte de emergencia por el distrito de su título', () => {
    expect(lugarDeReporte('REPORTE COMPLEMENTARIO N.º 17247 – 11/12/2026 / COEN – INDECI / 12:15 HORAS  (Reporte N.º 1)  LLUVIAS INTENSAS EN EL DISTRITO DE IGNACIO ESCUDERO – PIURA'))
      .toMatchObject({ distrito: 'IGNACIO ESCUDERO', departamento: 'PIURA' })
    const it = items.find((x) => x.titulo.includes('IGNACIO ESCUDERO'))!
    const b = boletinIndeci(it, null, ubigeo, AHORA)
    expect(b.ubigeos).toEqual([ubigeo.porTexto('PIURA', 'IGNACIO ESCUDERO')]); expect(b.departamentos).toEqual(['20']); expect(b.fenomeno).toBe('lluvia')
  })
  it('un aviso sin cobertura legible se dice así, sin inventar territorio', () => {
    const it = items.find((x) => x.titulo.includes('CORTO PLAZO ANTE LLUVIAS'))!
    const b = boletinIndeci(it, parsePost(fx('indeci-post-corto-plazo.html')), ubigeo, AHORA)
    expect(b.ambito.tipo).toBe('sin_cobertura'); expect(b.ubigeos).toEqual([]); expect(b.nivelOficial).toBeNull()
    expect(b.inicioEn).toBe('2026-12-11T18:00:00.000Z'); expect(b.finEn).toBe('2026-12-12T18:00:00.000Z')
    expect(b.urlDocumento).toMatch(/\.pdf$/)
  })
  it('lee la vigencia de un aviso hidrológico', () => {
    const p = parsePost(fx('indeci-post-hidro.html'))
    expect(p.vigenciaDesde).toBe('2026-12-11T18:00:00.000Z'); expect(p.vigenciaHasta).toBe('2026-12-12T04:00:00.000Z')
  })
})

describe('texto y fechas', () => {
  it('fechas en español y en formato día-mes-año, siempre en hora de Lima', () => {
    expect(fechaEnTexto('miércoles, 09 de diciembre de 2026 a las 00:00 horas')).toBe('2026-12-09T05:00:00.000Z')
    expect(fechaDMA('11-12-2026 (13:00 h)')).toBe('2026-12-11T18:00:00.000Z')
  })
  it('fenómenos', () => {
    expect(fenomenoDe('PRECIPITACIONES EN LA SIERRA')).toBe('lluvia')
    expect(fenomenoDe('INCREMENTO DEL NIVEL DEL RÍO CHINCHIPE')).toBe('rio_inundacion')
    expect(fenomenoDe('INCREMENTO DE VIENTO EN LA COSTA')).toBe('viento')
    expect(fenomenoDe('DESCENSO DE TEMPERATURA NOCTURNA')).toBe('temperatura')
  })
})

describe('estado de los boletines', () => {
  const base = { fuente: 'senamhi_met' as const, huella: 'a', inicioEn: '2026-12-09T05:00:00.000Z', finEn: '2026-12-12T04:59:00.000Z' }
  it('programado, vigente y vencido según las fechas', () => {
    expect(calcularEstado(base, new Date('2026-12-08T00:00:00Z'), undefined, true).estado).toBe('programado')
    expect(calcularEstado(base, AHORA, undefined, true).estado).toBe('vigente')
    expect(calcularEstado(base, new Date('2026-12-13T00:00:00Z'), undefined, true).estado).toBe('vencido')
  })
  it('actualizado cuando cambia el contenido de un aviso vigente', () => {
    expect(calcularEstado({ ...base, huella: 'b' }, AHORA, { estado: 'vigente', huella: 'a', version: 1 }, true).estado).toBe('actualizado')
  })
  it('sin fechas: sin vigencia especificada, y solo es "activo" si es reciente', () => {
    const e = calcularEstado({ fuente: 'indeci_coen', huella: 'x', inicioEn: null, finEn: null }, AHORA, undefined, true)
    expect(e.estado).toBe('sin_vigencia')
    expect(esActivo({ estado: 'sin_vigencia', emitidoEn: '2026-12-11T10:00:00Z' }, AHORA)).toBe(true)
    expect(esActivo({ estado: 'sin_vigencia', emitidoEn: '2026-12-01T10:00:00Z' }, AHORA)).toBe(false)
  })
  it('un aviso que la fuente deja de listar antes de su fin queda cancelado', () => {
    expect(calcularEstado({ fuente: 'phisis', huella: 'x', inicioEn: '2026-12-11T10:00:00Z', finEn: null }, AHORA, { estado: 'vigente', huella: 'x', version: 1 }, false).estado).toBe('cancelado')
  })
})

describe('coincidencia territorial', () => {
  const piura = ubigeo.ubicar(-5.1945, -80.6328)!
  const lima = ubigeo.ubicar(-12.0464, -77.03)!
  const area: Area = { nivelOficial: 'ROJO', nivelOrden: 4, desde: '2026-12-09T05:00:00Z', hasta: '2026-12-12T04:59:00Z', poligonos: [[[[-81, -6], [-80, -6], [-80, -4], [-81, -4], [-81, -6]]]] }
  const b = (o: Partial<Boletin>): Boletin => ({ id: 'x', fuente: 'senamhi_met', idOficial: '1', institucion: 'SENAMHI', tipoDocumento: 'aviso', titulo: 't', fenomeno: 'lluvia', nivelOficial: 'ROJO', nivelOrden: 4, emitidoEn: '2026-12-09T00:00:00Z', inicioEn: area.desde, finEn: area.hasta, estado: 'vigente', version: 1, primeraVezEn: '', cambioEn: '', ambito: { tipo: 'poligono', texto: '' }, departamentos: ['20'], ubigeos: ['200101'], areas: [], descripcion: '', recomendaciones: [], url: '', urlDocumento: null, sincronizadoEn: '', huella: 'h', ttl: 0, ...o })
  it('dentro del polígono oficial, con el nivel que rige ahí', () => {
    const r = coincidir(b({}), [area], piura, { lat: -5.1945, lon: -80.6328 }, AHORA)
    expect(r.coincidencia).toBe('dentro_del_area'); expect(r.nivelAqui?.nivelOficial).toBe('ROJO')
  })
  it('con punto exacto fuera del polígono no es de la zona aunque el distrito aparezca en la lista; sí de la región', () => {
    const r = coincidir(b({ ubigeos: ['200101'] }), [area], piura, { lat: -5.5, lon: -79.0 }, AHORA) // fuera del cuadro
    expect(r.coincidencia).toBe('region')
  })
  it('sin punto exacto (distrito elegido) se usa la lista de distritos', () => {
    expect(coincidir(b({}), [area], piura, null, AHORA).coincidencia).toBe('distrito_afectado')
  })
  it('otro departamento: fuera', () => { expect(coincidir(b({}), [area], lima, { lat: -12.04, lon: -77.03 }, AHORA).coincidencia).toBe('fuera') })
  it('un aviso solo departamental nunca se asigna al distrito', () => {
    const r = coincidir(b({ ambito: { tipo: 'departamentos', texto: '' }, ubigeos: [] }), [], piura, null, AHORA)
    expect(r.coincidencia).toBe('region')
  })
  it('un documento sin cobertura legible queda aparte', () => {
    expect(coincidir(b({ ambito: { tipo: 'sin_cobertura', texto: '' }, ubigeos: [], departamentos: [] }), [], piura, null, AHORA).coincidencia).toBe('sin_cobertura')
  })
  it('una estación hidrológica en tu distrito afecta el río y sus orillas', () => {
    expect(coincidir(b({ ambito: { tipo: 'estacion', texto: '' } }), [], piura, null, AHORA).coincidencia).toBe('estacion_en_distrito')
  })
  it('filtros: mi zona, mi región, todo el país, vigentes e históricos', () => {
    const f = (o: Partial<Filtros>): Filtros => ({ alcance: 'pais', vista: 'vigentes', ...o })
    expect(pasaFiltros(b({}), 'region', f({ alcance: 'zona' }), AHORA)).toBe(false)
    expect(pasaFiltros(b({}), 'region', f({ alcance: 'region' }), AHORA)).toBe(true)
    expect(pasaFiltros(b({}), 'sin_cobertura', f({ alcance: 'pais' }), AHORA)).toBe(true)
    expect(pasaFiltros(b({ estado: 'vencido' }), 'dentro_del_area', f({}), AHORA)).toBe(false)
    expect(pasaFiltros(b({ estado: 'vencido' }), 'dentro_del_area', f({ vista: 'historicos' }), AHORA)).toBe(true)
    expect(pasaFiltros(b({ nivelOrden: 2 }), 'dentro_del_area', f({ nivelMin: 3 }), AHORA)).toBe(false)
  })
  it('ordena por cercanía y luego por nivel oficial', () => {
    const l = ordenar([{ b: b({ id: 'a', nivelOrden: 4 }), c: { coincidencia: 'region' as const } }, { b: b({ id: 'b', nivelOrden: 2 }), c: { coincidencia: 'dentro_del_area' as const } }])
    expect(l.map((x) => x.b.id)).toEqual(['b', 'a'])
  })
  it('detecta si una ruta cruza un área con aviso sin llamarla bloqueo', () => {
    expect(cruzaAreas([area], [[-80.5, -5], [-70, -10]], AHORA)).toMatchObject({ nivelOrden: 4, puntos: 1 })
    expect(cruzaAreas([area], [[-70, -10]], AHORA)).toBeNull()
  })
})

/* ───────────── Sincronización completa con fuentes simuladas a partir de documentos reales ───────────── */
class MemoriaAlmacen implements Almacen {
  b = new Map<string, Boletin>()
  geo = new Map<string, Area[]>()
  fuentes = new Map<Fuente, EstadoFuente>()
  toques = 0
  async listar() { return [...this.b.values()] }
  async cargarAreas(b: Boletin) { return b.geoClave ? (this.geo.get(b.geoClave) ?? []) : [] }
  async guardar(b: Boletin, areas: Area[] | null) { this.b.set(b.id, b); if (areas && b.geoClave) this.geo.set(b.geoClave, areas) }
  async tocar(ids: string[]) { this.toques += ids.length }
  async leerFuente(id: Fuente) { return this.fuentes.get(id) ?? null }
  async guardarFuente(e: EstadoFuente) { this.fuentes.set(e.id, e) }
}

function redFalsa(over: Record<string, string | (() => string | Promise<string>)> = {}): Red & { llamadas: string[] } {
  const poligono = JSON.stringify({ features: [{ geometry: { type: 'Polygon', coordinates: [[[-81, -6], [-80, -6], [-80, -4], [-81, -4], [-81, -6]]] }, properties: { nivel: 'Nivel 4', fech_ini: '2026-12-09T05:00:00Z', fech_fin: '2026-12-12T04:59:59Z' } }] })
  const tabla: Record<string, string | (() => string | Promise<string>)> = { [URL_FEED]: fx('indeci-emergencias.xml'), [URL_PHISIS]: fx('phisis-avisos.json'), ...over }
  const llamadas: string[] = []
  const buscar = async (url: string) => {
    llamadas.push(url)
    if (tabla[url] !== undefined) { const v = tabla[url]; return typeof v === 'function' ? v() : v }
    const q = url.match(/viewparams=qry:(\d+)_(\d+)_(\d+)/)
    if (url.includes('view_aviso_aux') && q) return fx('wfs-506-departamentos.json')
    if (url.includes('propertyName=nro_aviso') && q) {
      const [n, m] = [Number(q[1]), Number(q[2])]
      if (n > 514) return '{"features":[]}'
      if (n === 506) return fx(`wfs-506-mapa${Math.min(m, 4)}.json`)
      return m === 1 ? fx('wfs-506-mapa1.json').replace(/"nro_aviso":506/g, `"nro_aviso":${n}`).replace(/"fech_ini":"2026-12-09T05:00:00Z"/g, '"fech_ini":"2026-12-01T05:00:00Z"').replace(/"fech_fin":"2026-12-10T04:59:59Z"/g, '"fech_fin":"2026-12-02T04:59:59Z"') : '{"features":[]}'
    }
    if (url.includes('g_aviso/ows') || url.includes('typeName=g_aviso:view_aviso&outputFormat')) return poligono
    if (url.includes('indeci.gob.pe/emergencias/')) return fx(url.includes('corto-plazo') ? 'indeci-post-corto-plazo.html' : 'indeci-post-hidro.html')
    throw new Error('HTTP 404 simulado ' + url)
  }
  return { llamadas, texto: buscar, json: async (u) => JSON.parse(await buscar(u)) }
}
describe('sincronización', () => {
  it('primer ciclo: guarda todo, no notifica (es la carga inicial) y deja el polígono aparte', async () => {
    const a = new MemoriaAlmacen()
    const r = await sincronizar({ red: redFalsa(), almacen: a, ubigeo, ahora: AHORA })
    expect(r.semilla).toBe(true); expect(r.eventos).toEqual([])
    expect(r.fuentes.every((f) => f.ultimoExito && f.errores === 0)).toBe(true)
    const av = a.b.get('senamhi_met:506-2026')!
    expect(av).toMatchObject({ estado: 'vigente', nivelOficial: 'ROJO', tieneAreas: true, institucion: 'SENAMHI' })
    expect(av.ubigeos).toContain('200101'); expect(av.departamentos).toContain('20')
    expect(av.recomendaciones[0]).toMatch(/extremadamente precavido/)
    expect([...a.b.keys()].some((k) => k.startsWith('phisis:'))).toBe(true)
    expect([...a.b.keys()].some((k) => k.startsWith('indeci_coen:'))).toBe(true)
  })
  it('segundo ciclo sin cambios: no reescribe, solo marca revisado', async () => {
    const a = new MemoriaAlmacen()
    await sincronizar({ red: redFalsa(), almacen: a, ubigeo, ahora: AHORA })
    const r = await sincronizar({ red: redFalsa(), almacen: a, ubigeo, ahora: new Date(AHORA.getTime() + 300_000) })
    expect(r.eventos).toEqual([]); expect(a.toques).toBeGreaterThan(5)
  })
  it('una fuente caída no borra lo anterior y cuenta el error; las demás siguen', async () => {
    const a = new MemoriaAlmacen()
    await sincronizar({ red: redFalsa(), almacen: a, ubigeo, ahora: AHORA })
    const antes = a.b.size
    const r = await sincronizar({ red: redFalsa({ [URL_PHISIS]: () => { throw new Error('HTTP 503') } }), almacen: a, ubigeo, ahora: new Date(AHORA.getTime() + 300_000) })
    const ph = r.fuentes.find((f) => f.id === 'phisis')!
    expect(ph.errores).toBe(1); expect(ph.ultimoError).toMatch(/503/); expect(ph.ultimoExito).toBe(AHORA.toISOString())
    expect(r.fuentes.find((f) => f.id === 'senamhi_met')!.errores).toBe(0)
    expect(a.b.size).toBe(antes)
  })
  it('detecta el aumento de nivel de un aviso hidrológico y su cancelación (tras dos revisiones)', async () => {
    const a = new MemoriaAlmacen()
    await sincronizar({ red: redFalsa(), almacen: a, ubigeo, ahora: AHORA })
    const j = JSON.parse(fx('phisis-avisos.json'))
    const amarillo = j.features.find((f: { properties: { color_text: string } }) => f.properties.color_text === 'AMARILLO')
    amarillo.properties.color_text = 'NARANJA'; amarillo.properties.nivel = 2
    const t1 = new Date(AHORA.getTime() + 300_000)
    const r1 = await sincronizar({ red: redFalsa({ [URL_PHISIS]: JSON.stringify(j) }), almacen: a, ubigeo, ahora: t1, soloFuentes: ['phisis'] })
    expect(r1.eventos.map((e) => e.tipo)).toEqual(['nivel_sube'])
    expect(a.b.get(`phisis:${amarillo.properties.id_aviso}`)).toMatchObject({ nivelOficial: 'NARANJA', estado: 'actualizado', version: 2 })
    // desaparece
    j.features = j.features.filter((f: { properties: { id_aviso: number } }) => f.properties.id_aviso !== amarillo.properties.id_aviso)
    const r2 = await sincronizar({ red: redFalsa({ [URL_PHISIS]: JSON.stringify(j) }), almacen: a, ubigeo, ahora: new Date(t1.getTime() + 300_000), soloFuentes: ['phisis'] })
    expect(r2.eventos).toEqual([]) // una sola ausencia no cancela
    const r3 = await sincronizar({ red: redFalsa({ [URL_PHISIS]: JSON.stringify(j) }), almacen: a, ubigeo, ahora: new Date(t1.getTime() + 600_000), soloFuentes: ['phisis'] })
    expect(r3.eventos.map((e) => e.tipo)).toEqual(['cancelado'])
  })
  it('un aviso nuevo y reciente genera un evento después de la carga inicial', async () => {
    const a = new MemoriaAlmacen()
    await sincronizar({ red: redFalsa(), almacen: a, ubigeo, ahora: AHORA, soloFuentes: ['phisis'] })
    const j = JSON.parse(fx('phisis-avisos.json'))
    j.features.push({ ...j.features[0], properties: { ...j.features[0].properties, id_aviso: 99999, num_aviso: 1999, fecha_hora: '2026-12-11T20:30:00Z' } })
    const r = await sincronizar({ red: redFalsa({ [URL_PHISIS]: JSON.stringify(j) }), almacen: a, ubigeo, ahora: new Date(AHORA.getTime() + 300_000), soloFuentes: ['phisis'] })
    expect(r.eventos.map((e) => e.tipo)).toEqual(['nuevo'])
  })
})

describe('red con reintentos', () => {
  const ok = (cuerpo: string, status = 200) => ({ status, contentType: 'application/json; charset=utf-8', cuerpo: Buffer.from(cuerpo) })
  it('reintenta fallos del servidor y de red, y entrega el resultado', async () => {
    let n = 0
    const red = crearRed({ esperaBaseMs: 1, reintentos: 3, transporte: async () => { n++; if (n === 1) throw Object.assign(new Error('x'), { code: 'ECONNRESET' }); return n === 2 ? ok('no', 503) : ok('{"ok":1}') } })
    expect(await red.json('https://ejemplo.pe/x')).toEqual({ ok: 1 }); expect(n).toBe(3)
  })
  it('no reintenta un 404', async () => {
    let n = 0
    const red = crearRed({ esperaBaseMs: 1, transporte: async () => { n++; return ok('no', 404) } })
    await expect(red.texto('https://ejemplo.pe/y')).rejects.toThrow(/404/); expect(n).toBe(1)
  })
  it('se rinde con un mensaje claro después de los reintentos', async () => {
    const red = crearRed({ esperaBaseMs: 1, reintentos: 2, transporte: async () => { throw Object.assign(new Error('x'), { code: 'ETIMEDOUT' }) } })
    await expect(red.texto('https://portal.ejemplo.pe/z')).rejects.toThrow(/portal.ejemplo.pe: ETIMEDOUT/)
  })
})
describe('notificaciones push', () => {
  const sub = (o: Partial<Suscripcion> = {}): Suscripcion => ({ huella: 'h1', endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'k', auth: 'a', lugares: [{ etiqueta: 'Casa', ubigeo: '200101' }], nivelMin: 2, region: false, tipos: [...TIPOS_AVISO], ...o })
  const b = (o: Partial<Boletin> = {}): Boletin => ({ id: 'senamhi_met:506-2026', fuente: 'senamhi_met', idOficial: '506-2026', institucion: 'SENAMHI', tipoDocumento: 'aviso', titulo: 'Aviso N° 506', fenomeno: 'lluvia', nivelOficial: 'ROJO', nivelOrden: 4, emitidoEn: '', inicioEn: null, finEn: null, estado: 'vigente', version: 1, primeraVezEn: '', cambioEn: '', ambito: { tipo: 'poligono', texto: '' }, departamentos: ['20'], ubigeos: ['200101'], areas: [], descripcion: '', recomendaciones: [], url: '', urlDocumento: null, sincronizadoEn: '', huella: 'h', ttl: 0, ...o })
  it('solo acepta servicios de notificación de navegadores y distritos válidos', () => {
    const ok = { suscripcion: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } }, lugares: [{ etiqueta: 'Casa', ubigeo: '200101' }], nivelMin: 3, region: true }
    expect(validarSuscripcion(ok, ubigeo)).toMatchObject({ nivelMin: 3, region: true, lugares: [{ etiqueta: 'Casa', ubigeo: '200101' }] })
    expect(validarSuscripcion({ ...ok, suscripcion: { endpoint: 'https://malo.example.com/x', keys: { p256dh: 'p', auth: 'a' } } }, ubigeo)).toMatch(/no es válida/)
    expect(validarSuscripcion({ ...ok, lugares: [{ etiqueta: 'x', ubigeo: '999999' }] }, ubigeo)).toMatch(/distrito válido/)
    expect(validarSuscripcion({ ...ok, lugares: [] }, ubigeo)).toMatch(/al menos un lugar/)
    expect(validarSuscripcion({ ...ok, tipos: [] }, ubigeo)).toMatch(/al menos un tipo/)
  })
  it('no guarda coordenadas: solo etiqueta y UBIGEO', () => {
    const s = validarSuscripcion({ suscripcion: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } }, lugares: [{ etiqueta: 'Casa', ubigeo: '200101', lat: -5.19, lon: -80.63 }] }, ubigeo) as Suscripcion
    expect(JSON.stringify(s)).not.toMatch(/-5\.19|-80\.63|lat|lon/)
  })
  it('avisa a quien tiene el distrito afectado, en cualquier lugar donde esté', () => {
    expect(destinatarios(b(), [sub(), sub({ huella: 'h2', lugares: [{ etiqueta: 'Trabajo', ubigeo: '150101' }] })]).map((d) => d.sub.huella)).toEqual(['h1'])
  })
  it('respeta el nivel mínimo elegido y la región solo si se pidió', () => {
    expect(destinatarios(b({ nivelOrden: 2 }), [sub({ nivelMin: 3 })])).toHaveLength(0)
    const departamental = b({ ubigeos: [], ambito: { tipo: 'departamentos', texto: '' } })
    expect(destinatarios(departamental, [sub()])).toHaveLength(0) // no se asigna al distrito
    expect(destinatarios(departamental, [sub({ region: true })])[0]).toMatchObject({ alcance: 'region' })
  })
  it('un documento sin cobertura legible nunca notifica', () => {
    expect(destinatarios(b({ ambito: { tipo: 'sin_cobertura', texto: '' }, ubigeos: [] }), [sub({ region: true })])).toHaveLength(0)
  })
  it('el mensaje dice la institución y el motivo, sin emojis, y la huella evita repetir', () => {
    const d = destinatarios(b(), [sub()])[0]
    const m = mensaje({ tipo: 'nivel_sube', boletin: b() }, d, 'https://app.pe/')
    expect(m.titulo).toBe('Subió a nivel rojo · SENAMHI'); expect(m.cuerpo).toBe('Aviso N° 506. Casa.'); expect(m.cuerpo).not.toMatch(/SISMATE/)
    expect(mensaje({ tipo: 'nivel_sube', boletin: b() }, d, 'https://app.pe/', ubigeo).cuerpo).toMatch(/Casa: PIURA, PIURA, PIURA/)
    expect(m.url).toBe('https://app.pe/alertas?oficial=senamhi_met%3A506-2026')
    expect(huellaAviso(b())).toBe(huellaAviso(b())); expect(huellaAviso(b())).not.toBe(huellaAviso(b({ nivelOrden: 3 })))
  })
  it('cada persona recibe solo los tipos que eligió', () => {
    expect(tiposDe({ fuente: 'phisis', fenomeno: 'rio_inundacion', tipoDocumento: 'aviso' })).toEqual(['caudal', 'inundacion'])
    expect(destinatarios(b(), [sub({ tipos: ['caudal'] })])).toHaveLength(0)
    expect(destinatarios(b(), [sub({ tipos: ['lluvia'] })])).toHaveLength(1)
    expect(destinatarios(b(), [sub({ tipos: ['lluvia'] })], 'nivel_sube')).toHaveLength(0) // falta "actualizaciones"
    expect(destinatarios(b({ estado: 'cancelado' }), [sub({ tipos: ['lluvia', 'cancelaciones'] })], 'cancelado')).toHaveLength(1)
  })
  it('"cerca de ti" usa la última ubicación autorizada, redondeada a ~1 km', () => {
    const s = validarSuscripcion({ suscripcion: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } }, lugares: [], cerca: { lat: -5.194512, lon: -80.632811, radioKm: 5 } }, ubigeo) as Suscripcion
    expect(s.cerca).toMatchObject({ lat: -5.19, lon: -80.63, radioKm: 5, ubigeo: '200101' })
    expect(destinatarios(b({ ubigeos: ['200101'] }), [s])[0].lugar.etiqueta).toBe('Cerca de ti')
    const estacion = b({ fuente: 'phisis', fenomeno: 'rio_inundacion', ubigeos: ['200105'], ambito: { tipo: 'estacion', texto: '' }, punto: { lat: -5.21, lon: -80.62, nombre: 'X' } })
    expect(destinatarios(estacion, [s])).toHaveLength(1) // estación a ~2 km
  })
  it('reportes de personas: cerca, en un lugar guardado o sobre el recorrido activo', () => {
    const r = { id: 'r1', tipo: 'calle_inundada', grado: 3, lat: -5.195, lon: -80.633, creadoEn: '2026-12-11T20:00:00Z', verificado: false }
    const ahora = new Date('2026-12-11T20:05:00Z')
    expect(destinosReporte(r, '200101', [sub()], new Map(), ahora).map((x) => x.motivo)).toEqual(['zona'])
    expect(destinosReporte(r, '200101', [sub({ tipos: ['lluvia'] })], new Map(), ahora)).toHaveLength(0)
    const enRuta = sub({ lugares: [], tipos: ['ruta'], ruta: { id: 'ruta1', hasta: '2026-12-11T23:00:00Z' } })
    expect(destinosReporte(r, null, [enRuta], new Map([['ruta1', [[-5.196, -80.633]]]]), ahora).map((x) => x.motivo)).toEqual(['ruta'])
    expect(destinosReporte(r, null, [enRuta], new Map([['ruta1', [[-5.3, -80.7]]]]), ahora)).toHaveLength(0)
    expect(destinosReporte({ ...r, grado: 1 }, '200101', [sub()], new Map(), ahora)).toHaveLength(0) // gravedad 1: no se avisa
    const m = mensajeReporte(r, 'cerca', 'PIURA, PIURA', 'https://app.pe')
    expect(m.titulo).toMatch(/reporte de una persona/); expect(m.cuerpo).toMatch(/sin verificar.*No es un aviso oficial/)
  })
})
describe('SENAMHI por WFS (lo que responde desde la nube)', () => {
  const mapas = [1, 2, 3].map((m) => parseMapa(JSON.parse(fx(`wfs-506-mapa${m}.json`)), m)!)
  it('arma el aviso con fechas, niveles, departamentos y textos oficiales de nivel', () => {
    const info = juntarMapas(2026, mapas)
    expect(info).toMatchObject({ numero: 506, anio: 2026, nivelMax: 4, pub: 3 }); expect(info.mapas).toHaveLength(3)
    expect(parseMapa(JSON.parse(fx('wfs-506-mapa4.json')), 4)).toBeNull() // no hay cuarto día
    const d = parseDepartamentos(JSON.parse(fx('wfs-506-departamentos.json')))
    expect(d.deps.map((x) => x.nombre)).toContain('PIURA')
    const b = boletinSenamhiWfs(info, d.deps, d.provs, null, ubigeo, AHORA)
    expect(b).toMatchObject({ id: 'senamhi_met:506-2026', titulo: 'Aviso meteorológico N° 506: Precipitaciones', fenomeno: 'lluvia', nivelOficial: 'ROJO', nivelOrden: 4, institucion: 'SENAMHI' })
    expect(b.departamentos).toContain('20'); expect(b.ambito.tipo).toBe('departamentos') // sin polígono todavía
    expect(b.recomendaciones[0]).toMatch(/extremadamente precavido/)
    expect(b.finEn).toBe('2026-12-12T04:59:59Z')
  })
  it('un aviso con pub = 4 se muestra cancelado', () => {
    const m = parseMapa(JSON.parse(fx('wfs-455-cancelado.json')), 1)!
    const info = juntarMapas(2026, [m])
    const b = boletinSenamhiWfs(info, [], [], null, ubigeo, AHORA)
    expect(b.canceladoPorFuente).toBe(true)
    expect(calcularEstado(b, AHORA, undefined, true).estado).toBe('cancelado')
  })
  it('códigos desconocidos no inventan un nombre de fenómeno', () => {
    expect(nombreDeCodigo('99', '99')).toMatchObject({ nombre: 'Fenómeno meteorológico', fenomeno: 'otro' })
    expect(nombreDeCodigo('01', '01').nombre).toBe('Precipitaciones')
  })
})