import { describe, expect, it } from 'vitest'
import { SERVICIOS_NACIONALES, samuCubre, serenazgoLima, verTelefono } from '../data/emergencias'
import { armarMalla, claseDe, colorEn, CORTES, indiceAhora, muestrear, opacidadBorde, posicionContinua, rangosLeyenda, valorMm, valoresMalla } from '../lluvia/modelo'
import { enlacePunto, enPeru, formatoCoord, leerCoordenadas, precisionDe } from '../utils/coordenadas'

describe('coordenadas escritas a mano', () => {
  it('acepta varios formatos', () => {
    expect(leerCoordenadas('-6.77, -79.84')).toEqual({ lat: -6.77, lon: -79.84 })
    expect(leerCoordenadas('-6,77; -79,84')).toEqual({ lat: -6.77, lon: -79.84 })
    expect(leerCoordenadas('  -6.77   -79.84 ')).toEqual({ lat: -6.77, lon: -79.84 })
    expect(leerCoordenadas('−6.77, −79.84')).toEqual({ lat: -6.77, lon: -79.84 }) // signo menos tipográfico
  })
  it('explica qué corregir y no adivina', () => {
    expect(leerCoordenadas('hola')).toMatch(/dos números/)
    expect(leerCoordenadas('-6.77, -79.84, 3')).toMatch(/dos números/)
    expect(leerCoordenadas('-6.77, 79.84')).toMatch(/negativa/)
    expect(leerCoordenadas('40.4, -3.7')).toMatch(/fuera del Perú/)
    expect(leerCoordenadas('-95, -79')).toMatch(/va de -90 a 90/)
  })
  it('reconoce el territorio y da formato', () => {
    expect(enPeru({ lat: -12.04, lon: -77.03 })).toBe(true)
    expect(enPeru({ lat: 4.6, lon: -74.1 })).toBe(false)
    expect(formatoCoord({ lat: -6.771412, lon: -79.840912 })).toBe('-6.77141, -79.84091')
    expect(enlacePunto({ lat: -6.77, lon: -79.84 })).toContain('openstreetmap.org')
  })
  it('no presenta una ubicación aproximada como exacta', () => {
    expect(precisionDe(12).nivel).toBe('buena')
    expect(precisionDe(80).nivel).toBe('media')
    expect(precisionDe(450).nivel).toBe('baja')
    expect(precisionDe(450).texto).toMatch(/Poco precisa/)
    expect(precisionDe(null).nivel).toBe('desconocida')
  })
})

describe('números de emergencia', () => {
  it('están los cinco servicios nacionales con su número oficial', () => {
    const n = Object.fromEntries(SERVICIOS_NACIONALES.map((s) => [s.id, s.numero]))
    expect(n).toEqual({ pnp: '105', samu: '106', bomberos: '116', 'defensa-civil': '115', carreteras: '110' })
  })
  it('el SAMU solo figura en las regiones de la lista oficial', () => {
    expect(samuCubre('Lambayeque')).toBe('si')
    expect(samuCubre('Piura')).toBe('si')
    expect(samuCubre('Cajamarca')).toBe('no_figura')
    expect(samuCubre(undefined)).toBe('desconocido')
  })
  it('el serenazgo de Lima sale de la fuente oficial y no se aplica a otras regiones', () => {
    expect(serenazgoLima('Lima', ['Miraflores'])).toEqual(['016177281', '016177578', '016177532'])
    expect(serenazgoLima('Lima', ['Pueblo Libre'])).toEqual(['013193160'])
    expect(serenazgoLima('Arequipa', ['Miraflores'])).toBeNull() // otro Miraflores
    expect(serenazgoLima('Lima', ['Distrito inventado'])).toBeNull()
    expect(verTelefono('016177281')).toBe('01 617 7281')
  })
})

describe('capa de precipitación', () => {
  const T0 = 1_800_000_000
  const celda = (lat: number, lon: number, v: number) => ({ lat, lon, dmm: Array(96).fill(v) })
  const rej = (vals: number[]) => ({
    inicio: T0, horas: 96, paso: 0.25, caja: { latMin: -7, latMax: -6.75, lonMin: -80, lonMax: -79.75 },
    celdas: [celda(-7, -80, vals[0]), celda(-7, -79.75, vals[1]), celda(-6.75, -80, vals[2]), celda(-6.75, -79.75, vals[3])],
  })

  it('convierte décimas a mm y suma exacto', () => {
    expect(valorMm(Array(96).fill(25), 0, 'hora', 3)).toBe(2.5)
    expect(valorMm(Array(96).fill(10), 0, '24', 0)).toBe(24)
    expect(valorMm(Array(96).fill(10), 0, '72', 0)).toBe(72)
  })
  it('un dato faltante (-1) no es cero: no se calcula el total', () => {
    const d = Array(96).fill(10); d[5] = -1
    expect(valorMm(d, 0, '24', 0)).toBeNull()
    expect(valorMm(d, 0, 'hora', 5)).toBeNull()
    expect(valorMm(Array(10).fill(5), 0, '24', 0)).toBeNull() // faltan horas
  })
  it('interpola entre cuatro puntos y sube y baja de forma continua', () => {
    const m = armarMalla(rej([0, 100, 0, 100]))
    const v = valoresMalla(m, 0, 'hora', 0)
    expect(muestrear(m, v, -6.875, -79.875)).toBeCloseTo(5, 5) // centro: promedio de 0 y 10 mm/h
    expect(muestrear(m, v, -6.875, -79.9)).toBeLessThan(muestrear(m, v, -6.875, -79.8)!)
  })
  it('fuera de la cobertura o con un punto sin dato no pinta nada', () => {
    const m = armarMalla(rej([0, 100, 0, 100]))
    expect(muestrear(m, valoresMalla(m, 0, 'hora', 0), -5, -79.9)).toBeNull()
    const d = rej([10, 10, 10, 10]); d.celdas[2].dmm[0] = -1
    const m2 = armarMalla(d)
    expect(muestrear(m2, valoresMalla(m2, 0, 'hora', 0), -6.875, -79.875)).toBeNull()
  })
  it('el borde de la cobertura se desvanece', () => {
    const caja = { latMin: -8, latMax: -4, lonMin: -81, lonMax: -77 }
    expect(opacidadBorde(caja, -8, -79)).toBe(0)
    expect(opacidadBorde(caja, -6, -79)).toBe(1)
    expect(opacidadBorde(caja, -7.9, -79)).toBeGreaterThan(0)
    expect(opacidadBorde(caja, -7.9, -79)).toBeLessThan(1)
  })
  it('clasifica por intensidad en mm/h', () => {
    const c = (v: number) => claseDe(v, 'hora')
    expect([c(0), c(0.05), c(1), c(2.5), c(7.5), c(15), c(30), c(80)]).toEqual([0, 0, 1, 2, 3, 4, 5, 5])
  })
  it('sin precipitación es transparente y lo extremo es rojo y opaco', () => {
    expect(colorEn(posicionContinua(0, 'hora'))[3]).toBe(0)
    const [r, g, b, a] = colorEn(posicionContinua(45, 'hora'))
    expect(r).toBeGreaterThan(180); expect(g).toBeLessThan(60); expect(b).toBeLessThan(60); expect(a).toBeGreaterThan(0.8)
  })
  it('los colores cambian de forma gradual, sin saltos de color', () => {
    let previo = colorEn(0.5)
    for (let u = 0.55; u <= 5; u += 0.05) {
      const c = colorEn(u)
      expect(Math.abs(c[0] - previo[0])).toBeLessThan(25)
      expect(Math.abs(c[1] - previo[1])).toBeLessThan(25)
      expect(Math.abs(c[2] - previo[2])).toBeLessThan(25)
      previo = c
    }
  })
  it('la leyenda tiene seis clases con sus rangos y los cortes crecen', () => {
    for (const p of ['hora', '24', '48', '72'] as const) { const c = CORTES[p]; expect(c).toEqual([...c].sort((a, b) => a - b)) }
    const l = rangosLeyenda('hora')
    expect(l.map((x) => x.clase.nombre)).toEqual(['Sin precipitación', 'Ligera', 'Moderada', 'Intensa', 'Muy intensa', 'Extrema'])
    expect(l[1].rango).toBe('0,1 a 2,5')
    expect(l[5].rango).toBe('más de 30')
  })
  it('la hora actual sale del inicio de la malla', () => {
    expect(indiceAhora({ inicio: T0 }, (T0 + 5 * 3600 + 120) * 1000)).toBe(5)
  })
})
