import { describe, expect, it } from 'vitest'
import { circuloAAnillo, distanciaALineaM, distanciaM, longitudM, type Punto } from '../src/ruteo/geo.js'
import { desdeReporte, desdeRestriccion, versionAlertas, type Obstaculo } from '../src/ruteo/obstaculos.js'
import { afectaciones, planificar, planificarVerificado, reevaluar, type PuntoAtencion } from '../src/ruteo/planificar.js'
import type { ProveedorRutas } from '../src/ruteo/proveedor.js'
import type { Reporte } from '../src/reportes/logica.js'

const AHORA = new Date('2026-12-11T15:00:00Z')
const ORIGEN: Punto = { lat: -6.77, lon: -79.84 }

/** Red vial simulada: un camino directo y, si hay alternativas, un rodeo. Respeta zonas excluidas como un motor real. */
function dentroDelAnillo(anillo: [number, number][], p: Punto) {
  let d = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j]
    if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) d = !d
  }
  return d
}
function densificar(c: Punto[]): Punto[] {
  const out: Punto[] = []
  for (let i = 0; i < c.length - 1; i++) {
    const n = Math.max(1, Math.ceil(distanciaM(c[i], c[i + 1]) / 10))
    for (let k = 0; k < n; k++) out.push({ lat: c[i].lat + ((c[i + 1].lat - c[i].lat) * k) / n, lon: c[i].lon + ((c[i + 1].lon - c[i].lon) * k) / n })
  }
  out.push(c[c.length - 1])
  return out
}
function red(conRodeo: boolean, lento = 1): ProveedorRutas & { llamadas: number } {
  return {
    llamadas: 0,
    async fuente() { return { proveedor: 'red simulada', motor: 'prueba', licencia: 'n/a' } },
    async calcular(d, h, excluir) {
      this.llamadas++
      const caminos: Punto[][] = [[d, h]]
      if (conRodeo) caminos.push([d, { lat: (d.lat + h.lat) / 2 + 0.003, lon: (d.lon + h.lon) / 2 + 0.003 }, h])
      for (const c of caminos) {
        const g = densificar(c)
        if (excluir.some((a) => g.some((p) => dentroDelAnillo(a, p)))) continue
        const L = longitudM(g)
        return { geometria: g, distanciaM: Math.round(L), duracionS: Math.round((L / 10) * lento * (c.length === 3 ? 1 : 1)), pasos: [{ instruccion: 'Avance', calle: 'Calle de prueba', distanciaM: Math.round(L), duracionS: 60, desde: 0 }] }
      }
      return null
    },
  }
}

const H1: PuntoAtencion = { id: 'h1', nombre: 'Hospital Uno', tipo: 'hospital', lat: -6.76, lon: -79.84, estado: 'abierto', fuente: 'prueba' }
const H2: PuntoAtencion = { id: 'h2', nombre: 'Centro de salud Dos', tipo: 'centro_salud', lat: -6.77, lon: -79.82, estado: 'desconocido', fuente: 'prueba' }
const MEDIO: Punto = { lat: -6.765, lon: -79.84 } // sobre el camino directo a H1

function reporte(tipo: Reporte['tipo'], grado: Reporte['grado'], p: Punto, o: Partial<Reporte> = {}): Obstaculo {
  return desdeReporte({ id: `r-${tipo}-${p.lat}`, tipo, grado, lat: p.lat, lon: p.lon, creadoEn: AHORA.toISOString(), venceEn: new Date(AHORA.getTime() + 3 * 3600_000).toISOString(), perfil: 'ciudadano', verificado: false, confirman: [], ...o })
}
const base = (proveedor: ProveedorRutas, obstaculos: Obstaculo[], puntos = [H1, H2]) => ({ origen: ORIGEN, puntos, obstaculos, proveedor, ahora: AHORA })

describe('geometría', () => {
  it('el anillo contiene al círculo completo', () => {
    const c = { lat: -6.77, lon: -79.84 }
    const anillo = circuloAAnillo(c, 100)
    for (let a = 0; a < 360; a += 7) {
      const p = { lat: c.lat + (99 / 111320) * Math.cos((a * Math.PI) / 180), lon: c.lon + (99 / 111320) * Math.sin((a * Math.PI) / 180) }
      expect(dentroDelAnillo(anillo, p)).toBe(true)
    }
  })
  it('mide la distancia de un punto a una línea', () => {
    expect(Math.round(distanciaALineaM({ lat: -6.765, lon: -79.8391 }, [ORIGEN, H1]))).toBeGreaterThan(90)
  })
})

describe('planificación con alertas', () => {
  it('sin alertas va al destino más cercano por ruta', async () => {
    const r = await planificar(base(red(true), []))
    expect(r.estado).toBe('ok')
    if (r.estado === 'ok') {
      expect(r.ruta.destino.id).toBe('h1')
      expect(r.contexto.fuenteRed.proveedor).toBe('red simulada')
      expect(r.contexto.versionAlertas).toBeTruthy()
    }
  })

  it('una vía bloqueada sobre el camino descarta ese tramo y usa el rodeo', async () => {
    const bloqueo = reporte('via_bloqueada', 1, MEDIO)
    const r = await planificar(base(red(true), [bloqueo]))
    expect(r.estado).toBe('ok')
    if (r.estado === 'ok') {
      expect(distanciaALineaM(MEDIO, r.ruta.geometria)).toBeGreaterThan(bloqueo.radioM)
      expect(r.ruta.excluidos).toContain(bloqueo.id)
    }
  })

  it('si no hay alternativa lo dice y NO inventa un recorrido', async () => {
    const r = await planificar(base(red(false), [reporte('via_bloqueada', 1, MEDIO)], [H1]))
    expect(r.estado).toBe('sin_alternativa')
    expect('ruta' in r).toBe(false)
    if (r.estado === 'sin_alternativa') expect(r.bloqueosCercanos.length).toBe(1)
  })

  it('descarta un destino que quedó dentro de una zona bloqueada', async () => {
    const r = await planificar(base(red(true), [reporte('huaico_deslizamiento', 3, { lat: H1.lat, lon: H1.lon })]))
    expect(r.estado).toBe('ok')
    if (r.estado === 'ok') expect(r.ruta.destino.id).toBe('h2')
  })

  it('descarta un destino marcado como cerrado', async () => {
    const r = await planificar(base(red(true), [], [{ ...H1, estado: 'cerrado' }, H2]))
    if (r.estado === 'ok') expect(r.ruta.destino.id).toBe('h2')
    else throw new Error('debía haber ruta')
  })

  it('un destino de estado desconocido se avisa, no se presenta como abierto', async () => {
    const r = await planificar(base(red(true), [], [H2]))
    if (r.estado === 'ok') expect(r.ruta.advertencias.join(' ')).toMatch(/no hay confirmación/i)
    else throw new Error('debía haber ruta')
  })

  it('lluvia fuerte de grado bajo es solo informativa y no desvía', async () => {
    const r = await planificar(base(red(true), [reporte('lluvia_fuerte', 1, MEDIO)]))
    if (r.estado === 'ok') {
      expect(r.ruta.excluidos).toEqual([])
      expect(r.ruta.cercanos.length).toBe(1)
    } else throw new Error('debía haber ruta')
  })

  it('una inundación leve se esquiva si hay rodeo razonable', async () => {
    const r = await planificar(base(red(true), [reporte('calle_inundada', 1, MEDIO)]))
    if (r.estado === 'ok') expect(r.ruta.cruzados).toEqual([])
    else throw new Error('debía haber ruta')
  })

  it('una inundación leve sin rodeo se cruza, pero con advertencia', async () => {
    const r = await planificar(base(red(false), [reporte('calle_inundada', 1, MEDIO)], [H1]))
    if (r.estado === 'ok') {
      expect(r.ruta.cruzados.length).toBe(1)
      expect(r.ruta.advertencias.join(' ')).toMatch(/cruza/i)
    } else throw new Error('debía haber ruta')
  })

  it('un reporte sin verificar se marca como tal', async () => {
    const r = await planificar(base(red(true), [reporte('lluvia_fuerte', 1, MEDIO)]))
    if (r.estado === 'ok') expect(r.ruta.advertencias.join(' ')).toMatch(/sin verificar/i)
  })

  it('una inundación de grado 2 respaldada por 2 confirmaciones pasa a bloqueo', () => {
    expect(reporte('calle_inundada', 2, MEDIO).severidad).toBe('evitar')
    expect(reporte('calle_inundada', 2, MEDIO, { confirman: ['a', 'b'] }).severidad).toBe('bloqueo')
    expect(reporte('calle_inundada', 2, MEDIO, { verificado: true }).severidad).toBe('bloqueo')
  })

  it('una restricción oficial siempre bloquea', () => {
    const o = desdeRestriccion({ id: 'x', titulo: 'Puente cerrado', lat: MEDIO.lat, lon: MEDIO.lon, radioM: 100, fuenteUrl: 'https://ejemplo.invalid', creadoEn: '', venceEn: '' })
    expect(o.severidad).toBe('bloqueo')
  })

  it('la versión de alertas cambia cuando alguien confirma', () => {
    const a = reporte('via_bloqueada', 1, MEDIO)
    const b = reporte('via_bloqueada', 1, MEDIO, { confirman: ['z'] })
    expect(versionAlertas([a])).not.toBe(versionAlertas([b]))
    expect(versionAlertas([a])).toBe(versionAlertas([a]))
  })
})

describe('CRITERIO DE ACEPTACIÓN: bloqueo sobre una ruta activa', () => {
  it('detecta la afectación, descarta el tramo y actualiza con una alternativa válida', async () => {
    const proveedor = red(true)
    const inicial = await planificar(base(proveedor, []))
    if (inicial.estado !== 'ok') throw new Error('debía haber ruta')
    expect(distanciaALineaM(MEDIO, inicial.ruta.geometria)).toBeLessThan(10) // la ruta pasa por la calle

    // Llega un reporte de bloqueo que cruza esa calle
    const bloqueo = reporte('via_bloqueada', 1, MEDIO)
    expect(afectaciones(inicial.ruta, [bloqueo]).map((o) => o.id)).toEqual([bloqueo.id])

    const r = await reevaluar({ ...base(proveedor, [bloqueo]), ruta: inicial.ruta })
    expect(r.cambio).toBe('nueva')
    if (r.cambio === 'nueva' && r.resultado.estado === 'ok') {
      expect(r.motivo).toBe('Recorrido actualizado por una vía bloqueada reportada en el trayecto.')
      expect(distanciaALineaM(MEDIO, r.resultado.ruta.geometria)).toBeGreaterThan(bloqueo.radioM)
      expect(r.resultado.ruta.geometria.at(-1)).toMatchObject({ lat: r.resultado.ruta.destino.lat })
    }
  })

  it('si no existe alternativa lo informa y no deja un recorrido recomendado', async () => {
    const proveedor = red(false)
    const inicial = await planificar(base(proveedor, [], [H1]))
    if (inicial.estado !== 'ok') throw new Error('debía haber ruta')
    const r = await reevaluar({ ...base(proveedor, [reporte('via_bloqueada', 1, MEDIO)], [H1]), ruta: inicial.ruta })
    expect(r.cambio).toBe('sin_alternativa')
    if (r.cambio === 'sin_alternativa') {
      expect(r.motivo).toMatch(/vía bloqueada/)
      expect(r.motivo).toMatch(/No se recomienda ningún recorrido/)
      expect(r.resultado.estado).toBe('sin_alternativa')
    }
  })

  it('un reporte lejano de la ruta no provoca recálculo ni llamadas al motor', async () => {
    const proveedor = red(true)
    const inicial = await planificar(base(proveedor, []))
    if (inicial.estado !== 'ok') throw new Error('debía haber ruta')
    const antes = proveedor.llamadas
    const lejano = reporte('via_bloqueada', 1, { lat: -6.9, lon: -79.5 })
    const r = await reevaluar({ ...base(proveedor, [lejano]), ruta: inicial.ruta })
    expect(r.cambio).toBe('sin_cambios')
    expect(proveedor.llamadas).toBe(antes)
  })

  it('un reporte duplicado ya conocido no vuelve a recalcular', async () => {
    const proveedor = red(true)
    const cerca = reporte('calle_inundada', 1, { lat: MEDIO.lat, lon: MEDIO.lon + 0.0003 }) // evitar, ya conocido
    const inicial = await planificar(base(proveedor, [cerca]))
    if (inicial.estado !== 'ok') throw new Error('debía haber ruta')
    const r = await reevaluar({ ...base(proveedor, [cerca]), ruta: inicial.ruta })
    expect(r.cambio).toBe('sin_cambios')
  })
})

describe('desvíos y destino', () => {
  it('no recalcula por pequeños saltos de GPS, sí por un desvío real', async () => {
    const proveedor = red(true)
    const inicial = await planificar(base(proveedor, []))
    if (inicial.estado !== 'ok') throw new Error('debía haber ruta')
    const casi = { lat: MEDIO.lat, lon: MEDIO.lon + 0.0002 } // ~22 m
    expect((await reevaluar({ ...base(proveedor, []), ruta: inicial.ruta, posicion: casi })).cambio).toBe('sin_cambios')
    const lejos = { lat: MEDIO.lat, lon: MEDIO.lon + 0.002 } // ~220 m
    const r = await reevaluar({ ...base(proveedor, []), ruta: inicial.ruta, posicion: lejos })
    expect(r.cambio).toBe('nueva')
    if (r.cambio === 'nueva') expect(r.motivo).toMatch(/desviaste/)
  })

  it('si el destino se cierra elige otro y lo explica', async () => {
    const proveedor = red(true)
    const inicial = await planificar(base(proveedor, []))
    if (inicial.estado !== 'ok') throw new Error('debía haber ruta')
    const r = await reevaluar({ ...base(proveedor, [], [{ ...H1, estado: 'cerrado' }, H2]), ruta: inicial.ruta })
    expect(r.cambio).toBe('nueva')
    if (r.cambio === 'nueva' && r.resultado.estado === 'ok') {
      expect(r.motivo).toMatch(/destino dejó de estar disponible/)
      expect(r.resultado.ruta.destino.id).toBe('h2')
    }
  })
})

describe('verificación antes de mostrar', () => {
  it('si surge una alerta crítica mientras se calcula, entrega la ruta ya corregida', async () => {
    const bloqueo = reporte('via_bloqueada', 1, MEDIO)
    let n = 0
    const cargar = async () => (n++ === 0 ? [] : [bloqueo]) // el bloqueo aparece durante el procesamiento
    const r = await planificarVerificado({ origen: ORIGEN, puntos: [H1, H2], proveedor: red(true), ahora: AHORA }, cargar)
    expect(r.estado).toBe('ok')
    if (r.estado === 'ok') {
      expect(distanciaALineaM(MEDIO, r.ruta.geometria)).toBeGreaterThan(bloqueo.radioM)
      expect(r.contexto.versionAlertas).toBe(versionAlertas([bloqueo]))
    }
  })
})
