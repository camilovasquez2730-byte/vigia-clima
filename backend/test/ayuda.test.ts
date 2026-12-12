import { describe, expect, it } from 'vitest'
import { categoriaDe, explicarLimitantes, filtrar, peligroCercano, puntuar, type Filtros } from '../src/ayuda/buscar.js'
import type { Obstaculo } from '../src/ruteo/obstaculos.js'
import type { PuntoAtencion } from '../src/ruteo/planificar.js'

const O = { lat: -6.77, lon: -79.84 }
const base: Filtros = { necesidad: 'atencion_medica', modo: 'vehiculo', radioKm: 25 }
const p = (o: Partial<PuntoAtencion>): PuntoAtencion => ({ id: 'x', nombre: 'Punto', tipo: 'hospital', lat: -6.76, lon: -79.84, estado: 'desconocido', fuente: 'prueba', ...o })

describe('categorías', () => {
  it('cada tipo cae en una sola necesidad', () => {
    expect(categoriaDe(p({ tipo: 'hospital' }))).toBe('atencion_medica')
    expect(categoriaDe(p({ tipo: 'centro_salud' }))).toBe('atencion_medica')
    expect(categoriaDe(p({ tipo: 'punto_evacuacion' }))).toBe('evacuacion')
    expect(categoriaDe(p({ tipo: 'refugio' }))).toBe('refugio')
    expect(categoriaDe(p({ tipo: 'distribucion' }))).toBe('alimentos_agua')
    expect(categoriaDe(p({ tipo: 'asistencia' }))).toBe('asistencia_rescate')
  })
  it('la necesidad elegida determina los destinos: un refugio no sale en atención médica', () => {
    const r = filtrar([p({ id: 'h' }), p({ id: 'r', tipo: 'refugio', peligros: ['todos'] })], O, base)
    expect(r.candidatos.map((c) => c.punto.id)).toEqual(['h'])
  })
  it('se pueden sumar necesidades extra sin mezclar el resto', () => {
    const r = filtrar([p({ id: 'h' }), p({ id: 'a', tipo: 'asistencia' }), p({ id: 'r', tipo: 'refugio', peligros: ['todos'] })], O, { ...base, extras: ['asistencia_rescate'] })
    expect(r.candidatos.map((c) => c.punto.id).sort()).toEqual(['a', 'h'])
  })
})

describe('evacuación y refugio: solo con evidencia para el peligro actual', () => {
  const evac = (peligros?: string[]) => p({ id: 'e', tipo: 'punto_evacuacion', peligros })
  const f: Filtros = { ...base, necesidad: 'evacuacion', peligro: 'inundacion' }
  it('sin peligros registrados no es un punto designado', () => {
    const r = filtrar([evac(undefined)], O, f)
    expect(r.candidatos).toHaveLength(0)
    expect(r.descartes.sin_peligro).toBe(1)
  })
  it('designado para otro peligro no sirve', () => {
    expect(filtrar([evac(['huaico_deslizamiento'])], O, f).candidatos).toHaveLength(0)
  })
  it('designado para este peligro o para todos sí', () => {
    expect(filtrar([evac(['inundacion'])], O, f).candidatos).toHaveLength(1)
    expect(filtrar([evac(['todos'])], O, f).candidatos).toHaveLength(1)
  })
})

describe('alimentos y agua', () => {
  const f: Filtros = { ...base, necesidad: 'alimentos_agua' }
  it('solo cuenta la distribución activa confirmada', () => {
    const r = filtrar([p({ tipo: 'distribucion', estado: 'desconocido', suministro: ['agua'] })], O, f)
    expect(r.candidatos).toHaveLength(0)
    expect(r.descartes.sin_distribucion).toBe(1)
  })
  it('respeta el tipo de suministro', () => {
    const pts = [p({ id: 'a', tipo: 'distribucion', estado: 'abierto', suministro: ['agua'] }), p({ id: 'b', tipo: 'distribucion', estado: 'abierto', suministro: ['agua', 'alimentos'] })]
    expect(filtrar(pts, O, { ...f, suministro: 'alimentos' }).candidatos.map((c) => c.punto.id)).toEqual(['b'])
    expect(filtrar(pts, O, { ...f, suministro: 'ambos' }).candidatos.map((c) => c.punto.id)).toEqual(['b'])
  })
})

describe('refugio: capacidad y mascotas solo con datos verificables', () => {
  const r0 = (o: Partial<PuntoAtencion>) => p({ tipo: 'refugio', peligros: ['todos'], ...o })
  const f: Filtros = { ...base, necesidad: 'refugio', grupo: 6, mascotas: true }
  it('excluye lo que se sabe que no sirve', () => {
    const r = filtrar([r0({ id: 'poco', capacidad: 3, mascotas: true }), r0({ id: 'nomas', capacidad: 20, mascotas: false })], O, f)
    expect(r.candidatos).toHaveLength(0)
    expect(r.descartes.capacidad).toBe(1)
    expect(r.descartes.mascotas).toBe(1)
  })
  it('lo desconocido no se supone: se incluye con aviso', () => {
    const r = filtrar([r0({ id: 'x' })], O, f)
    expect(r.candidatos[0].avisos.join(' ')).toMatch(/Capacidad sin confirmar/)
    expect(r.candidatos[0].avisos.join(' ')).toMatch(/mascotas/)
  })
  it('capacidad suficiente confirmada pasa sin aviso de capacidad', () => {
    const r = filtrar([r0({ capacidad: 30, mascotas: true })], O, f)
    expect(r.candidatos[0].avisos.join(' ')).not.toMatch(/Capacidad/)
  })
})

describe('atención médica y accesibilidad', () => {
  it('emergencia: un hospital sin dato se ofrece con aviso; un centro de salud sin dato no', () => {
    const r = filtrar([p({ id: 'h' }), p({ id: 'c', tipo: 'centro_salud' })], O, { ...base, atencion: 'emergencia' })
    expect(r.candidatos.map((c) => c.punto.id)).toEqual(['h'])
    expect(r.candidatos[0].avisos.join(' ')).toMatch(/emergencia sin confirmar/i)
  })
  it('accesibilidad: descarta lo inaccesible y avisa lo desconocido', () => {
    const r = filtrar([p({ id: 'si', accesible: true }), p({ id: 'no', accesible: false }), p({ id: 'quizas' })], O, { ...base, accesible: true })
    expect(r.candidatos.map((c) => c.punto.id).sort()).toEqual(['quizas', 'si'])
    expect(r.candidatos.find((c) => c.punto.id === 'quizas')?.avisos.join(' ')).toMatch(/Accesibilidad sin confirmar/)
  })
  it('un lugar cerrado o fuera del radio no aparece', () => {
    const r = filtrar([p({ id: 'c', estado: 'cerrado' }), p({ id: 'lejos', lat: -5.0, lon: -79.8 })], O, base)
    expect(r.candidatos).toHaveLength(0)
    expect(r.descartes).toMatchObject({ cerrado: 1, lejos: 1 })
  })
})

describe('idoneidad', () => {
  it('no se ordena solo por distancia: un lugar más lejano pero oficial y confirmado puede ir primero', () => {
    const cerca = { punto: p({ verificacion: 'ciudadana', estado: 'desconocido' }), categoria: 'atencion_medica' as const, avisos: [], rectaM: 500 }
    const lejos = { punto: p({ verificacion: 'oficial', estado: 'abierto' }), categoria: 'atencion_medica' as const, avisos: [], rectaM: 4000 }
    expect(puntuar(lejos, 600, base).puntaje).toBeLessThan(puntuar(cerca, 120, base).puntaje)
  })
  it('con filtro de accesibilidad, lo confirmado va antes', () => {
    const f: Filtros = { ...base, accesible: true }
    const mk = (a: boolean | null) => ({ punto: p({ accesible: a }), categoria: 'atencion_medica' as const, avisos: [], rectaM: 1 })
    expect(puntuar(mk(true), 300, f).puntaje).toBeLessThan(puntuar(mk(null), 300, f).puntaje)
  })
})

describe('peligro activo y explicaciones', () => {
  const ob = (tipo: string, lat = -6.77): Obstaculo => ({ id: tipo, origen: 'reporte', tipo, grado: 3, lat, lon: -79.84, radioM: 80, severidad: 'bloqueo', sinVerificar: true, confirman: 0, creadoEn: '', venceEn: '' })
  it('detecta el peligro más grave cercano', () => {
    expect(peligroCercano(O, [ob('lluvia_fuerte'), ob('calle_inundada')])).toBe('inundacion')
    expect(peligroCercano(O, [ob('calle_inundada'), ob('huaico_deslizamiento')])).toBe('huaico_deslizamiento')
    expect(peligroCercano(O, [ob('calle_inundada', -5)])).toBeNull() // muy lejos
    expect(peligroCercano(O, [ob('via_bloqueada')])).toBeNull()
  })
  it('explica por qué no hay resultados sin inventar lugares', () => {
    const vacio = filtrar([], O, { ...base, necesidad: 'refugio' })
    expect(explicarLimitantes(vacio.descartes, vacio.totalCategoria, { ...base, necesidad: 'refugio' }, 0)[0]).toMatch(/Todavía no hay refugios temporales registrados/)
    const lejos = filtrar([p({ lat: -5.0 })], O, base)
    expect(explicarLimitantes(lejos.descartes, lejos.totalCategoria, base, 0)[0]).toMatch(/más de 25 km/)
  })
})
