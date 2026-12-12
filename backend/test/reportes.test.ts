import { describe, expect, it } from 'vitest'
import {
  buscarDuplicado, coordenadasValidas, distanciaMetros, estaVigente, nuevoVencimiento,
  esGrado, publico, superaLimite, votar, type Reporte,
} from '../src/reportes/logica.js'
import { aplicarVerificacion, comprobarPresencia, estadoComunidad, type R } from '../src/reportes/verificacion.js'

const AHORA = new Date('2026-12-11T15:00:00Z')

function rep(o: Partial<Reporte> = {}): Reporte {
  const creadoEn = AHORA.toISOString()
  return {
    id: 'r1', tipo: 'calle_inundada', grado: 2, lat: -6.7714, lon: -79.8409, creadoEn,
    venceEn: nuevoVencimiento(creadoEn), usuario: 'u1', perfil: 'ciudadano',
    confirman: [], niegan: [], verificado: false, oculto: false, ...o,
  }
}

describe('validación', () => {
  it('acepta Chiclayo y rechaza fuera del Perú', () => {
    expect(coordenadasValidas(-6.77, -79.84)).toBe(true)
    expect(coordenadasValidas(40.4, -3.7)).toBe(false) // Madrid
    expect(coordenadasValidas(NaN, -79)).toBe(false)
    expect(coordenadasValidas('a', 'b')).toBe(false)
  })
  it('mide distancias', () => {
    expect(distanciaMetros({ lat: -6.77, lon: -79.84 }, { lat: -6.77, lon: -79.84 })).toBe(0)
    expect(distanciaMetros({ lat: -6.77, lon: -79.84 }, { lat: -6.771, lon: -79.84 })).toBeGreaterThan(100)
  })
})

describe('grado', () => {
  it('solo acepta 1, 2, 3 o 4', () => {
    expect([1, 2, 3, 4].every(esGrado)).toBe(true)
    for (const x of [0, 5, 2.5, '3', null, undefined]) expect(esGrado(x)).toBe(false)
  })
  it('se muestra el grado del reporte', () => {
    expect(publico(rep({ grado: 4 })).grado).toBe(4)
  })
})

describe('vigencia', () => {
  it('vence a las 3 horas', () => {
    expect(estaVigente(rep(), new Date(AHORA.getTime() + 2 * 3600_000))).toBe(true)
    expect(estaVigente(rep(), new Date(AHORA.getTime() + 4 * 3600_000))).toBe(false)
  })
  it('se oculta si 3 personas lo niegan y superan a las que confirman', () => {
    expect(estaVigente(rep({ niegan: ['a', 'b', 'c'] }), AHORA)).toBe(false)
  })
  it('un reporte verificado no se oculta por votos', () => {
    expect(estaVigente(rep({ niegan: ['a', 'b', 'c'], verificado: true }), AHORA)).toBe(true)
  })
  it('un reporte ocultado por el emisor no se ve', () => {
    expect(estaVigente(rep({ oculto: true }), AHORA)).toBe(false)
  })
})

describe('votos', () => {
  it('no puedes votar tu propio reporte', () => {
    expect(votar(rep(), 'u1', 'confirma', AHORA).confirman).toEqual([])
  })
  it('un voto por persona: el último reemplaza', () => {
    let r = votar(rep(), 'u2', 'confirma', AHORA)
    r = votar(r, 'u2', 'niega', AHORA)
    expect(r.confirman).toEqual([])
    expect(r.niegan).toEqual(['u2'])
  })
  it('un voto sin GPS (reporte duplicado) se cuenta pero no alarga la vigencia', () => {
    expect(votar(rep(), 'u2', 'confirma', AHORA).venceEn).toBe(rep().venceEn)
  })
})

describe('validación comunitaria con GPS', () => {
  const h = (n: number) => new Date(AHORA.getTime() + n * 3600_000)
  const cerca = (t: Date, d = 0.0005) => ({ lat: -6.7714 + d, lon: -79.8409, precision: 15, t: t.getTime() }) // ~55 m
  it('cada confirmación de otra persona suma 3 horas al vencimiento vigente (10:00 → 13:00 → 16:00 → 19:00 → 22:00)', () => {
    let r: R = rep()
    expect(r.venceEn).toBe(h(3).toISOString())
    r = aplicarVerificacion(r, 'a', 'sigue', 50, 15, h(1)); expect(r.venceEn).toBe(h(6).toISOString())
    r = aplicarVerificacion(r, 'b', 'sigue', 50, 15, h(2)); expect(r.venceEn).toBe(h(9).toISOString())
    r = aplicarVerificacion(r, 'c', 'sigue', 50, 15, h(3)); expect(r.venceEn).toBe(h(12).toISOString())
    expect(estadoComunidad(r, h(3))).toBe('confirmada')
  })
  it('no se puede autoconfirmar ni verificar dos veces', () => {
    expect(() => aplicarVerificacion(rep(), 'u1', 'sigue', 10, 10, AHORA)).toThrow(/propio/)
    const r = aplicarVerificacion(rep(), 'a', 'sigue', 10, 10, AHORA)
    expect(() => aplicarVerificacion(r, 'a', 'sigue', 10, 10, AHORA)).toThrow(/Ya verificaste/)
    expect(() => aplicarVerificacion(r, 'a', 'ya_no', 10, 10, AHORA)).toThrow(/Ya verificaste/)
  })
  it('exige GPS preciso, reciente y cerca (200 m; 300 m para ríos y huaicos)', () => {
    expect(comprobarPresencia(rep(), cerca(AHORA), AHORA)).toMatchObject({ ok: true })
    expect(comprobarPresencia(rep(), cerca(AHORA, 0.004), AHORA)).toMatchObject({ ok: false }) // ~440 m
    expect(comprobarPresencia(rep({ tipo: 'rio_crecido' }), cerca(AHORA, 0.0025), AHORA)).toMatchObject({ ok: true }) // ~275 m
    expect(comprobarPresencia(rep(), { ...cerca(AHORA), precision: 300 }, AHORA)).toMatchObject({ ok: false })
    expect(comprobarPresencia(rep(), cerca(new Date(AHORA.getTime() - 10 * 60_000)), AHORA)).toMatchObject({ ok: false })
    expect(comprobarPresencia(rep(), { lat: NaN, lon: 1, precision: 1, t: 1 }, AHORA)).toMatchObject({ ok: false })
  })
  it('un solo negativo no retira; el consenso distingue solucionado de incorrecto', () => {
    let r: R = aplicarVerificacion(rep(), 'a', 'ya_no', 20, 10, AHORA)
    expect(estaVigente(r, AHORA)).toBe(true); expect(estadoComunidad(r, AHORA)).toBe('cuestionada')
    r = aplicarVerificacion(r, 'b', 'ya_no', 20, 10, AHORA)
    expect(r.resuelto?.motivo).toBe('solucionado'); expect(estaVigente(r, AHORA)).toBe(false); expect(estadoComunidad(r, AHORA)).toBe('solucionada')
    let x: R = aplicarVerificacion(rep(), 'a', 'incorrecta', 20, 10, AHORA)
    x = aplicarVerificacion(x, 'b', 'incorrecta', 20, 10, AHORA)
    expect(x.resuelto?.motivo).toBe('incorrecto')
  })
  it('gravedad alta necesita más negativos, y uno verificado por la autoridad no se retira por votos', () => {
    let r: R = rep({ grado: 4 })
    for (const u of ['a', 'b']) r = aplicarVerificacion(r, u, 'ya_no', 20, 10, AHORA)
    expect(r.resuelto).toBeUndefined()
    r = aplicarVerificacion(r, 'c', 'ya_no', 20, 10, AHORA)
    expect(r.resuelto?.motivo).toBe('solucionado')
    let v: R = rep({ verificado: true })
    for (const u of ['a', 'b', 'c']) v = aplicarVerificacion(v, u, 'ya_no', 20, 10, AHORA)
    expect(v.resuelto).toBeUndefined()
  })
  it('la gravedad original no cambia por los votos', () => {
    const r = aplicarVerificacion(rep({ grado: 2 }), 'a', 'sigue', 10, 10, AHORA)
    expect(r.grado).toBe(2)
  })
  it('sin confirmaciones recientes pide verificarse y luego deja de mostrarse, aunque tenga horas acumuladas', () => {
    let r: R = rep()
    for (const u of ['a', 'b', 'c']) r = aplicarVerificacion(r, u, 'sigue', 10, 10, AHORA) // vence a las +12 h
    expect(estadoComunidad(r, h(2.5))).toBe('requiere_verificacion')
    expect(estaVigente(r, h(5))).toBe(true)
    expect(estaVigente(r, h(7))).toBe(false); expect(estadoComunidad(r, h(7))).toBe('vencida')
  })
  it('lo público no revela quién verificó', () => {
    const r = aplicarVerificacion(rep(), 'persona-secreta', 'sigue', 10, 10, AHORA)
    const p = publico(r, 'otra')
    expect(JSON.stringify(p)).not.toMatch(/persona-secreta/)
    expect(p).toMatchObject({ siguen: 1, yaNo: 0, incorrectas: 0, yoVerifique: null, radioVerificacionM: 200 })
  })
})

describe('duplicados y límite', () => {
  it('un reporte igual a menos de 150 m es duplicado', () => {
    const d = buscarDuplicado({ tipo: 'calle_inundada', lat: -6.7715, lon: -79.8409 }, [rep()], AHORA)
    expect(d?.id).toBe('r1')
  })
  it('distinto tipo o más lejos no es duplicado', () => {
    expect(buscarDuplicado({ tipo: 'via_bloqueada', lat: -6.7714, lon: -79.8409 }, [rep()], AHORA)).toBeNull()
    expect(buscarDuplicado({ tipo: 'calle_inundada', lat: -6.7814, lon: -79.8409 }, [rep()], AHORA)).toBeNull()
  })
  it('máximo 5 reportes por hora por persona', () => {
    const lista = Array.from({ length: 5 }, (_, i) => rep({ id: `x${i}` }))
    expect(superaLimite('u1', lista, AHORA)).toBe(true)
    expect(superaLimite('otro', lista, AHORA)).toBe(false)
  })
})

describe('privacidad', () => {
  it('no expone quién reportó ni quién votó', () => {
    const p = publico(rep({ confirman: ['a'] }), 'a') as Record<string, unknown>
    expect(JSON.stringify(p)).not.toContain('u1')
    expect(p.yoVote).toBe('confirma')
    expect('usuario' in p).toBe(false)
  })
  it('redondea la ubicación a unos 11 metros', () => {
    expect(publico(rep({ lat: -6.771412345 })).lat).toBe(-6.7714)
  })
})
