import { describe, expect, it } from 'vitest'
import type { Clasificacion } from '../src/core/tipos.js'
import { ErrorPermiso, ErrorTransicion, aplicarAccion, vencerSiCorresponde } from '../src/boletines/estados.js'
import { claveEnvio, cuerpoCorreoHtml, elegirDestinatarios, pendientes } from '../src/boletines/envio.js'
import { generarBorrador, requiereNuevaVersion } from '../src/boletines/generar.js'
import type { Boletin, Destinatario } from '../src/boletines/tipos.js'

const AHORA = new Date('2026-12-11T15:00:00Z')
const M = { acumulado_24h_mm: 35, acumulado_48h_mm: 40, acumulado_72h_mm: 45, intensidad_max_mm_h: 5, maxProbabilidadHorariaPct: 90 }

function clas(nivel: Clasificacion['nivel'], simulada = false, mm = 35): Clasificacion {
  return {
    nivel,
    motivo: 'El acumulado previsto supera el umbral configurado para esta zona',
    esSimulada: simulada,
    permiteEnvioOperativo: !simulada,
    metricas: { ...M, acumulado_24h_mm: mm },
    reglaNombre: 'r',
    reglaVersion: 1,
  }
}

function borrador(simulada = false, nivel: Clasificacion['nivel'] = 'peligro_alto'): Boletin {
  return generarBorrador({
    clasificacion: clas(nivel, simulada),
    ubigeo: '140101',
    localidad: 'Chiclayo',
    horaConsulta: AHORA.toISOString(),
    proveedor: 'Open-Meteo',
    secuencia: 1,
    usuario: 'u1',
    ahora: AHORA,
  })!
}

const dest = (o: Partial<Destinatario>): Destinatario => ({
  id: 'd', institucion: 'Prueba', cargo: 'Prueba', correo: 'prueba@example.invalid',
  correoVerificado: true, ubigeos: ['14'], niveles: ['vigilancia'], activo: true, esPrueba: false, ...o,
})

describe('borradores', () => {
  it('no genera borrador con nivel bajo ni sin datos', () => {
    for (const n of ['bajo', 'sin_datos'] as const) {
      expect(generarBorrador({ clasificacion: clas(n), ubigeo: '140101', localidad: 'x', horaConsulta: '', proveedor: 'p', secuencia: 1, usuario: 'u', ahora: AHORA })).toBeNull()
    }
  })
  it('las cifras del boletín coinciden con la clasificación', () => {
    const b = borrador()
    expect(b.metricas.acumulado_24h_mm).toBe(35)
    expect(b.reglaVersion).toBe(1)
    expect(b.codigo).toBe('VCP-2026-001')
  })
})

describe('estados y permisos', () => {
  it('un visitante no puede pedir revisión (403)', () => {
    expect(() => aplicarAccion(borrador(), 'pedir_revision', { id: 'v', rol: 'visitante' }, AHORA)).toThrow(ErrorPermiso)
  })
  it('un analista no puede aprobar (403)', () => {
    const b = aplicarAccion(borrador(), 'pedir_revision', { id: 'a', rol: 'analista' }, AHORA)
    expect(() => aplicarAccion(b, 'aprobar', { id: 'a', rol: 'analista' }, AHORA)).toThrow(ErrorPermiso)
  })
  it('no se puede saltar de borrador a aprobado', () => {
    expect(() => aplicarAccion(borrador(), 'aprobar', { id: 'x', rol: 'admin' }, AHORA)).toThrow(ErrorTransicion)
  })
  it('flujo completo y con historial', () => {
    let b = borrador()
    b = aplicarAccion(b, 'pedir_revision', { id: 'a', rol: 'analista' }, AHORA)
    b = aplicarAccion(b, 'aprobar', { id: 'adm', rol: 'admin' }, AHORA)
    expect(b.estado).toBe('aprobado')
    expect(b.responsableRevision).toBe('adm')
    expect(b.historial.map((h) => h.estado)).toEqual(['borrador', 'en_revision', 'aprobado'])
  })
  it('un boletín simulado no puede aprobarse', () => {
    const b = aplicarAccion(borrador(true), 'pedir_revision', { id: 'a', rol: 'analista' }, AHORA)
    expect(() => aplicarAccion(b, 'aprobar', { id: 'adm', rol: 'admin' }, AHORA)).toThrow(ErrorTransicion)
  })
  it('vence cuando termina su vigencia', () => {
    let b = aplicarAccion(borrador(), 'pedir_revision', { id: 'a', rol: 'analista' }, AHORA)
    b = aplicarAccion(b, 'aprobar', { id: 'adm', rol: 'admin' }, AHORA)
    expect(vencerSiCorresponde(b, new Date('2026-12-12T16:00:00Z')).estado).toBe('vencido')
  })
})

describe('destinatarios y envíos', () => {
  const b = borrador(false)
  it('elige por jurisdicción y nivel', () => {
    const lista = [dest({ id: '1' }), dest({ id: '2', ubigeos: ['20'] }), dest({ id: '3', correoVerificado: false }), dest({ id: '4', activo: false })]
    expect(elegirDestinatarios(b, lista, 'operativo').map((d) => d.id)).toEqual(['1'])
  })
  it('modo prueba solo usa destinatarios de prueba', () => {
    const lista = [dest({ id: '1' }), dest({ id: '2', esPrueba: true })]
    expect(elegirDestinatarios(b, lista, 'prueba').map((d) => d.id)).toEqual(['2'])
    expect(elegirDestinatarios(b, lista, 'operativo').map((d) => d.id)).toEqual(['1'])
  })
  it('boletín simulado no se envía en modo operativo', () => {
    expect(elegirDestinatarios(borrador(true), [dest({})], 'operativo')).toEqual([])
  })
  it('un reintento no duplica envíos', () => {
    const d = dest({})
    const ya = new Set([claveEnvio(b, d)])
    expect(pendientes(b, [d], ya)).toEqual([])
  })
  it('escapa HTML inyectado en el correo', () => {
    const malo = { ...b, titulo: '<script>alert(1)</script>' }
    expect(cuerpoCorreoHtml(malo, 'https://x.test')).not.toContain('<script>')
  })
})

describe('nuevas versiones', () => {
  const b = borrador(false, 'vigilancia')
  it('una actualización horaria igual no genera versión', () => {
    expect(requiereNuevaVersion(b, clas('vigilancia', false, 35), new Date(AHORA.getTime() + 3600_000))).toBe(false)
  })
  it('una subida de nivel sí la genera', () => {
    expect(requiereNuevaVersion(b, clas('peligro_alto'), new Date(AHORA.getTime() + 3600_000))).toBe(true)
  })
  it('un cambio grande tras el enfriamiento sí la genera', () => {
    expect(requiereNuevaVersion(b, clas('vigilancia', false, 60), new Date(AHORA.getTime() + 7 * 3600_000))).toBe(true)
  })
  it('un cambio grande dentro del enfriamiento no', () => {
    expect(requiereNuevaVersion(b, clas('vigilancia', false, 60), new Date(AHORA.getTime() + 2 * 3600_000))).toBe(false)
  })
})
