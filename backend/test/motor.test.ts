import { describe, expect, it } from 'vitest'
import { acumulado, maxProbabilidadHoraria } from '../src/core/metricas.js'
import { clasificar } from '../src/core/motor.js'
import { REGLAS_DEMO } from '../src/core/reglasDemo.js'
import type { HoraPronostico, Pronostico } from '../src/core/tipos.js'

const AHORA = new Date('2026-12-11T14:00:00Z')

function horas(n: number, mm: number | null, prob: number | null = 50): HoraPronostico[] {
  return Array.from({ length: n }, (_, i) => ({
    tiempo: new Date(AHORA.getTime() + i * 3600_000).toISOString(),
    precipitacionMm: mm,
    probabilidadPrecipitacion: prob,
  }))
}

function pron(h: HoraPronostico[], consulta = AHORA): Pronostico {
  return { proveedor: 'test', horaConsulta: consulta.toISOString(), horas: h }
}

describe('acumulados', () => {
  it('suma 24 horas sin duplicar horas repetidas', () => {
    const h = [...horas(24, 1), ...horas(24, 1)] // duplicadas
    expect(acumulado(h, AHORA, 24)).toBe(24)
  })

  it('devuelve null si falta una hora (no la cuenta como cero)', () => {
    const h = horas(24, 1)
    h[5].precipitacionMm = null
    expect(acumulado(h, AHORA, 24)).toBeNull()
  })

  it('devuelve null si faltan horas de la ventana', () => {
    expect(acumulado(horas(10, 1), AHORA, 24)).toBeNull()
  })
})

describe('probabilidad', () => {
  it('usa el máximo horario y nunca suma', () => {
    const h = horas(24, 0, 40)
    h[3].probabilidadPrecipitacion = 90
    expect(maxProbabilidadHoraria(h, AHORA, 24)).toBe(90)
  })
})

describe('motor de reglas', () => {
  const CHICLAYO = '140101'

  it('90% de lluvia ligera no produce nivel rojo', () => {
    const r = clasificar(pron(horas(72, 0.1, 90)), CHICLAYO, REGLAS_DEMO, AHORA)
    expect(r.nivel).toBe('bajo')
  })

  it('acumulado sobre el umbral produce vigilancia con motivo claro', () => {
    const r = clasificar(pron(horas(72, 0.5, 20)), CHICLAYO, REGLAS_DEMO, AHORA) // 12 mm / 24 h
    expect(r.nivel).toBe('vigilancia')
    expect(r.motivo).toContain('supera el umbral configurado para esta zona')
  })

  it('acumulado muy alto produce peligro muy alto', () => {
    const r = clasificar(pron(horas(72, 3, 90)), CHICLAYO, REGLAS_DEMO, AHORA) // 72 mm / 24 h
    expect(r.nivel).toBe('peligro_muy_alto')
  })

  it('datos faltantes dan sin_datos, nunca bajo', () => {
    const r = clasificar(pron(horas(72, null)), CHICLAYO, REGLAS_DEMO, AHORA)
    expect(r.nivel).toBe('sin_datos')
  })

  it('datos vencidos dan sin_datos', () => {
    const viejo = new Date(AHORA.getTime() - 4 * 3600_000)
    const r = clasificar(pron(horas(72, 5), viejo), CHICLAYO, REGLAS_DEMO, AHORA)
    expect(r.nivel).toBe('sin_datos')
  })

  it('zona sin regla da sin_datos', () => {
    const r = clasificar(pron(horas(72, 5)), '150101', REGLAS_DEMO, AHORA) // Lima
    expect(r.nivel).toBe('sin_datos')
  })

  it('una regla simulada nunca permite envío operativo', () => {
    const r = clasificar(pron(horas(72, 3)), CHICLAYO, REGLAS_DEMO, AHORA)
    expect(r.esSimulada).toBe(true)
    expect(r.permiteEnvioOperativo).toBe(false)
  })

  it('una regla validada sí permite envío operativo', () => {
    const validada = REGLAS_DEMO.map((x) => ({ ...x, esSimulada: false }))
    const r = clasificar(pron(horas(72, 3)), CHICLAYO, validada, AHORA)
    expect(r.permiteEnvioOperativo).toBe(true)
  })
})
