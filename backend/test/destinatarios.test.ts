import { describe, expect, it } from 'vitest'
import { enmascararCorreo, estadoDesdeEventoSes, validarDestinatario } from '../src/boletines/destinatarios.js'

const ok = { institucion: 'Municipalidad de prueba', cargo: 'Gestión de riesgo', correo: 'Prueba@Ejemplo.invalid', ubigeos: ['14', '1401'], niveles: ['vigilancia'] }

describe('validarDestinatario', () => {
  it('acepta datos correctos y arranca sin verificar', () => {
    const d = validarDestinatario(ok, 'x')
    expect(typeof d).toBe('object')
    if (typeof d === 'object') {
      expect(d.correo).toBe('prueba@ejemplo.invalid')
      expect(d.correoVerificado).toBe(false)
      expect(d.esPrueba).toBe(false)
    }
  })
  it('rechaza correo, UBIGEO y niveles inválidos', () => {
    expect(validarDestinatario({ ...ok, correo: 'no-es-correo' }, 'x')).toMatch(/correo/i)
    expect(validarDestinatario({ ...ok, ubigeos: ['1'] }, 'x')).toMatch(/UBIGEO/)
    expect(validarDestinatario({ ...ok, ubigeos: [] }, 'x')).toMatch(/jurisdicción/)
    expect(validarDestinatario({ ...ok, niveles: ['bajo'] }, 'x')).toMatch(/Nivel/)
    expect(validarDestinatario({ ...ok, institucion: '  ' }, 'x')).toMatch(/institución/)
  })
})

describe('eventos de SES', () => {
  it('solo Delivery significa entregado', () => {
    expect(estadoDesdeEventoSes({ eventType: 'Delivery' })?.estado).toBe('entregado')
    expect(estadoDesdeEventoSes({ eventType: 'Bounce', bounce: { bounceType: 'Permanent' } })?.estado).toBe('rebote')
    expect(estadoDesdeEventoSes({ eventType: 'Complaint' })?.estado).toBe('queja')
  })
  it('ignora eventos que no conoce', () => {
    expect(estadoDesdeEventoSes({ eventType: 'Send' })).toBeNull()
  })
})

describe('privacidad', () => {
  it('enmascara el correo', () => {
    expect(enmascararCorreo('juan@muni.gob.pe')).toBe('j***@muni.gob.pe')
  })
})
