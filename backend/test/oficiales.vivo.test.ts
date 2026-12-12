/**
 * Prueba CONTRA LAS FUENTES REALES. No corre en la suite normal (usa internet y tarda).
 *   $env:VIVO=1; npx vitest run test/oficiales.vivo.test.ts
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { crearRed } from '../src/oficiales/red.js'
import { coincidir, ordenar, pasaFiltros } from '../src/oficiales/consulta.js'
import { sincronizar, type Almacen } from '../src/oficiales/sincronizar.js'
import type { Area, Boletin, EstadoFuente, Fuente } from '../src/oficiales/tipos.js'
import { Ubigeo, type DatosUbigeo } from '../src/oficiales/ubigeo.js'

const ubigeo = new Ubigeo(JSON.parse(readFileSync(new URL('../data/ubigeo.json', import.meta.url), 'utf8')) as DatosUbigeo)

class Memoria implements Almacen {
  b = new Map<string, Boletin>(); geo = new Map<string, Area[]>(); f = new Map<Fuente, EstadoFuente>()
  async listar() { return [...this.b.values()] }
  async cargarAreas(b: Boletin) { return b.geoClave ? (this.geo.get(b.geoClave) ?? []) : [] }
  async guardar(b: Boletin, a: Area[] | null) { this.b.set(b.id, b); if (a && b.geoClave) this.geo.set(b.geoClave, a) }
  async tocar() { /* nada */ }
  async leerFuente(id: Fuente) { return this.f.get(id) ?? null }
  async guardarFuente(e: EstadoFuente) { this.f.set(e.id, e) }
}

describe.skipIf(!process.env.VIVO)('fuentes oficiales reales', () => {
  it('sincroniza y filtra por ubicación', async () => {
    const a = new Memoria()
    const logs: string[] = []
    const t0 = Date.now()
    // varios ciclos para completar los polígonos (cada ciclo tiene un tope de consultas)
    let r = await sincronizar({ red: crearRed(), almacen: a, ubigeo, log: (m) => logs.push(m) })
    for (let i = 0; i < 3 && [...a.b.values()].some((b) => b.incompleto); i++) r = await sincronizar({ red: crearRed(), almacen: a, ubigeo, log: (m) => logs.push(m) })
    console.log(`Duración: ${Math.round((Date.now() - t0) / 1000)} s`)
    console.log(r.fuentes.map((f) => `${f.id}: ${f.registros} registros, errores=${f.errores}${f.ultimoError ? ' (' + f.ultimoError + ')' : ''}`).join('\n'))
    if (logs.length) console.log('Registro:\n' + logs.join('\n'))
    const todos = [...a.b.values()]
    const porFuente = (f: Fuente) => todos.filter((b) => b.fuente === f)
    console.log(`SENAMHI: ${porFuente('senamhi_met').length}, PHISIS: ${porFuente('phisis').length}, INDECI: ${porFuente('indeci_coen').length}`)
    const ahora = new Date()
    for (const [nombre, lat, lon] of [['Piura', -5.1945, -80.6328], ['Lima', -12.0464, -77.03], ['Cusco', -13.517, -71.9785]] as const) {
      const u = ubigeo.ubicar(lat, lon)!
      const lista = ordenar(todos.map((b) => ({ b, c: coincidir(b, a.geo.get(b.geoClave ?? '') ?? [], u, { lat, lon }, ahora) }))
        .filter((x) => pasaFiltros(x.b, x.c.coincidencia, { alcance: 'region', vista: 'vigentes' }, ahora)))
      console.log(`\n${nombre} (${u.distrito}, ${u.provincia}, ${u.departamento}; UBIGEO ${u.ubigeo}) -> ${lista.length} avisos vigentes en su zona o región`)
      for (const x of lista.slice(0, 6)) console.log(`  [${x.c.coincidencia}] ${x.b.institucion} ${x.b.nivelOficial ?? '-'} ${x.b.titulo.slice(0, 80)}`)
    }
    for (const f of r.fuentes) expect(f.ultimoExito).toBeTruthy()
  }, 600_000)
})
