import { describe, expect, it } from 'vitest'
import {
  acumulado, claveCelda, edadMin, inicioDiaLima, maxProbabilidad, normalizar, normalizarProbabilidad, resumir, type ClimaPunto,
} from '../src/clima/normalizar.js'

const H = 3600
const AHORA = new Date('2026-12-11T17:20:00Z') // 12:20 en Lima
const T0 = Math.floor(AHORA.getTime() / 1000 / H) * H

function punto(horas: number, fn: (i: number) => Partial<{ mm: number | null; prob: number | null; temp: number | null; sens: number | null }> = () => ({})): ClimaPunto {
  return {
    lat: -6.8, lon: -79.8, consultadoEn: AHORA.toISOString(), proveedor: 'Open-Meteo',
    horas: Array.from({ length: horas }, (_, i) => ({ t: T0 + i * H, mm: 1, prob: 20, temp: 26, sens: 31, ...fn(i) })),
    dias: [{ t: inicioDiaLima(AHORA), max: 30.5, min: 25.3 }],
  }
}

describe('normalizar', () => {
  it('conserva lo que falta como null y no lo vuelve cero', () => {
    const c = normalizar({ latitude: -6.8, longitude: -79.8, hourly: { time: [T0, T0 + H], precipitation: [0.4, null], temperature_2m: [26, null], apparent_temperature: [null, null], precipitation_probability: [10, null] } }, AHORA)
    expect(c.horas[1]).toEqual({ t: T0 + H, mm: null, prob: null, temp: null, sens: null })
    expect(c.horas[0].sens).toBeNull() // la sensación no se copia de la temperatura
  })
  it('falla si el proveedor no trae horas', () => {
    expect(() => normalizar({ latitude: 0, longitude: 0, hourly: { time: [] } }, AHORA)).toThrow()
  })
  it('convierte probabilidades 0-1 a porcentaje y deja las de 0-100', () => {
    expect(normalizarProbabilidad(0.35)).toBe(35)
    expect(normalizarProbabilidad(90)).toBe(90)
    expect(normalizarProbabilidad(1)).toBe(1) // un entero 1 ya es 1 %
    expect(normalizarProbabilidad(null)).toBeNull()
    expect(normalizarProbabilidad(-3)).toBeNull()
  })
})

describe('acumulados', () => {
  it('suma exactamente las horas pedidas', () => {
    expect(acumulado(punto(72).horas, T0, 24)).toBe(24)
    expect(acumulado(punto(72).horas, T0, 72)).toBe(72)
  })
  it('si falta una hora no inventa el total', () => {
    expect(acumulado(punto(72, (i) => (i === 5 ? { mm: null } : {})).horas, T0, 24)).toBeNull()
  })
  it('si no hay suficientes horas no inventa el total', () => {
    expect(acumulado(punto(30).horas, T0, 48)).toBeNull()
  })
  it('la probabilidad es el máximo horario, no una suma', () => {
    const c = punto(72, (i) => (i === 3 ? { prob: 85 } : {}))
    expect(maxProbabilidad(c.horas, T0, 24)).toBe(85)
    expect(maxProbabilidad(c.horas, T0 + 5 * H, 24)).toBe(20)
  })
  it('sin ninguna probabilidad devuelve null, no 0', () => {
    expect(maxProbabilidad(punto(24, () => ({ prob: null })).horas, T0, 24)).toBeNull()
  })
})

describe('resumen', () => {
  it('temperatura y sensación son de la misma hora y punto', () => {
    const r = resumir(punto(72), AHORA, inicioDiaLima(AHORA))
    expect(r.ahora).toEqual({ t: T0, temp: 26, sens: 31 })
    expect(r.hoy).toEqual({ max: 30.5, min: 25.3 })
  })
  it('si el proveedor no trae sensación, queda null', () => {
    const r = resumir(punto(72, () => ({ sens: null })), AHORA, inicioDiaLima(AHORA))
    expect(r.ahora?.sens).toBeNull()
    expect(r.ahora?.temp).toBe(26)
  })
  it('máxima y mínima de hoy usan el día de Lima', () => {
    // 02:00 UTC del 12 = 21:00 del 11 en Lima: sigue siendo el día 11
    const noche = new Date('2026-12-12T02:00:00Z')
    expect(inicioDiaLima(noche)).toBe(inicioDiaLima(AHORA))
    expect(inicioDiaLima(new Date('2026-12-12T06:00:00Z'))).toBe(inicioDiaLima(AHORA) + 86400)
  })
})

describe('caché y antigüedad', () => {
  it('puntos cercanos comparten celda', () => {
    expect(claveCelda(-6.7714, -79.8409).clave).toBe(claveCelda(-6.7801, -79.8352).clave)
    expect(claveCelda(-6.7714, -79.8409).clave).not.toBe(claveCelda(-5.19, -80.63).clave)
  })
  it('calcula la edad en minutos', () => {
    expect(edadMin(new Date(AHORA.getTime() - 95 * 60000).toISOString(), AHORA)).toBe(95)
  })
})
