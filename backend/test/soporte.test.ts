import { describe, expect, it } from 'vitest'
import { aDecimas } from '../src/clima/proveedor.js'
import {
  capturaValida, claveCaptura, claveContacto, codigoSeguimiento, dentroDeVentana, esCodigo, iguales, normalizar, validarContacto, validarSolicitud,
} from '../src/soporte/logica.js'

const ok = { tipo: 'error', asunto: 'El mapa no carga', mensaje: 'Al abrir la capa de lluvia la pantalla se queda en blanco.', correo: '', contexto: { pantalla: '/', version: '1', dispositivo: 'Android', enLinea: true } }

describe('solicitudes de soporte', () => {
  it('acepta una solicitud correcta y el correo es opcional', () => {
    const r = validarSolicitud(ok)
    expect(typeof r).toBe('object')
    if (typeof r === 'object') expect(r.correo).toBeNull()
  })
  it('rechaza tipo, asunto, mensaje y correo inválidos', () => {
    expect(validarSolicitud({ ...ok, tipo: 'otro' })).toMatch(/tipo/)
    expect(validarSolicitud({ ...ok, asunto: 'ab' })).toMatch(/asunto/)
    expect(validarSolicitud({ ...ok, mensaje: 'corto' })).toMatch(/mensaje/)
    expect(validarSolicitud({ ...ok, correo: 'no-es-correo' })).toMatch(/correo/)
  })
  it('el campo trampa bloquea a los programas automáticos', () => {
    expect(validarSolicitud({ ...ok, web: 'http://spam' })).toMatch(/no válida/)
  })
  it('recorta textos largos y caracteres de control', () => {
    const r = validarSolicitud({ ...ok, mensaje: `${'a'.repeat(5000)}\u0007` })
    if (typeof r === 'object') expect(r.mensaje.length).toBe(2000)
  })
  it('genera códigos de seguimiento y los reconoce', () => {
    expect(codigoSeguimiento(2026, 42)).toBe('SOP-2026-000042')
    expect(esCodigo('SOP-2026-000042')).toBe(true)
    expect(esCodigo('SOP-2026-42')).toBe(false)
    expect(esCodigo("SOP-2026-000042'; --")).toBe(false)
  })
})

describe('capturas de pantalla', () => {
  const U = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  it('solo acepta claves de la misma solicitud', () => {
    expect(capturaValida('SOP-2026-000001', claveCaptura('SOP-2026-000001', U))).toBe(true)
    expect(capturaValida('SOP-2026-000001', claveCaptura('SOP-2026-000002', U))).toBe(false)
    expect(capturaValida('SOP-2026-000001', `soporte/SOP-2026-000001/../x/${U}.jpg`)).toBe(false)
  })
  it('la clave secreta se compara completa', () => {
    expect(iguales('abc123', 'abc123')).toBe(true)
    expect(iguales('abc123', 'abc124')).toBe(false)
    expect(iguales('', '')).toBe(false)
  })
  it('solo se puede adjuntar poco después de crear la solicitud', () => {
    const t = new Date('2026-12-11T20:00:00Z')
    expect(dentroDeVentana(new Date(t.getTime() - 5 * 60000).toISOString(), t)).toBe(true)
    expect(dentroDeVentana(new Date(t.getTime() - 30 * 60000).toISOString(), t)).toBe(false)
  })
})

describe('contactos de serenazgo', () => {
  it('normaliza nombres de distrito', () => {
    expect(normalizar('  Ate-Vitarte ')).toBe('ate vitarte')
    expect(claveContacto('Lambayeque', 'José Leonardo Ortiz')).toBe('lambayeque|jose leonardo ortiz')
  })
  it('exige fuente oficial y fecha de verificación', () => {
    const base = { departamento: 'Lambayeque', distrito: 'Chiclayo', telefono: '074 123456', fuenteUrl: 'https://www.gob.pe/institucion/x', verificadoEn: '2026-12-01' }
    expect(typeof validarContacto(base, new Date('2026-12-11'))).toBe('object')
    expect(validarContacto({ ...base, fuenteUrl: 'http://x' }, new Date('2026-12-11'))).toMatch(/enlace oficial/)
    expect(validarContacto({ ...base, telefono: 'abc' }, new Date('2026-12-11'))).toMatch(/teléfono/)
    expect(validarContacto({ ...base, verificadoEn: '2030-01-01' }, new Date('2026-12-11'))).toMatch(/fecha/)
  })
})

describe('rejilla de lluvia', () => {
  it('guarda décimas de mm y marca como -1 lo que falta (nunca cero)', () => {
    expect(aDecimas(1.26)).toBe(13)
    expect(aDecimas(0)).toBe(0)
    expect(aDecimas(null)).toBe(-1)
    expect(aDecimas(undefined)).toBe(-1)
    expect(aDecimas(-2)).toBe(-1)
  })
})
