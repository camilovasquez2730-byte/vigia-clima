import { calcularMetricas } from './metricas.js'
import type {
  Clasificacion,
  Metricas,
  NivelPeligro,
  Pronostico,
  Regla,
} from './tipos.js'

/** Datos con más de 180 min se consideran vencidos. */
export const MINUTOS_VENCIDO = 180

const ORDEN: Record<NivelPeligro, number> = {
  sin_datos: -1,
  bajo: 0,
  vigilancia: 1,
  peligro_alto: 2,
  peligro_muy_alto: 3,
}

const NOMBRE_METRICA: Record<string, string> = {
  acumulado_24h_mm: 'El acumulado previsto en 24 h',
  acumulado_48h_mm: 'El acumulado previsto en 48 h',
  acumulado_72h_mm: 'El acumulado previsto en 72 h',
  intensidad_max_mm_h: 'La intensidad máxima horaria prevista',
}

/** Temporada lluviosa en la costa norte y sierra: diciembre a abril. */
export function temporadaDe(fecha: Date): 'lluviosa' | 'seca' {
  const mes = fecha.getUTCMonth() + 1
  return mes >= 12 || mes <= 4 ? 'lluviosa' : 'seca'
}

function reglaAplica(regla: Regla, ubigeo: string, ahora: Date): boolean {
  const zonaOk = regla.zonas.some((z) => z === '*' || ubigeo.startsWith(z))
  const temp = temporadaDe(ahora)
  const tempOk = regla.temporada === 'todo' || regla.temporada === temp
  return zonaOk && tempOk
}

function sinDatos(motivo: string, metricas: Metricas): Clasificacion {
  return {
    nivel: 'sin_datos',
    motivo,
    esSimulada: false,
    permiteEnvioOperativo: false,
    metricas,
  }
}

/**
 * Clasifica un pronóstico. Reglas de oro:
 * - Datos vencidos o incompletos => sin_datos (nunca verde).
 * - La probabilidad de lluvia NO sube el nivel por sí sola.
 * - Una regla simulada nunca permite envío operativo.
 */
export function clasificar(
  pronostico: Pronostico,
  ubigeo: string,
  reglas: Regla[],
  ahora: Date = new Date(),
): Clasificacion {
  const vacias: Metricas = {
    acumulado_24h_mm: null,
    acumulado_48h_mm: null,
    acumulado_72h_mm: null,
    intensidad_max_mm_h: null,
    maxProbabilidadHorariaPct: null,
  }

  const edadMin = (ahora.getTime() - new Date(pronostico.horaConsulta).getTime()) / 60000
  if (!(edadMin <= MINUTOS_VENCIDO)) {
    return sinDatos('El pronóstico está vencido. No se clasifica.', vacias)
  }

  const metricas = calcularMetricas(pronostico.horas, ahora)
  if (metricas.acumulado_24h_mm === null) {
    return sinDatos('El pronóstico de las próximas 24 h está incompleto.', metricas)
  }

  const aplicables = reglas.filter((r) => reglaAplica(r, ubigeo, ahora))
  if (aplicables.length === 0) {
    return sinDatos('No hay una regla configurada para esta zona y temporada.', metricas)
  }

  let mejor: Clasificacion | null = null

  for (const regla of aplicables) {
    let nivelRegla: NivelPeligro = 'bajo'
    let motivoRegla = 'Ningún umbral configurado fue superado. Esto no garantiza ausencia de peligro.'

    for (const n of regla.niveles) {
      const cumple = n.condiciones.every((c) => {
        const v = metricas[c.metrica]
        return v !== null && v >= c.umbral
      })
      if (cumple && ORDEN[n.nivel] > ORDEN[nivelRegla]) {
        nivelRegla = n.nivel
        motivoRegla = n.condiciones
          .map(
            (c) =>
              `${NOMBRE_METRICA[c.metrica]} (${metricas[c.metrica]} mm) supera el umbral configurado para esta zona (${c.umbral} mm)`,
          )
          .join('; ')
      }
    }

    const candidata: Clasificacion = {
      nivel: nivelRegla,
      motivo: regla.esSimulada ? `${motivoRegla}. Regla simulada de demostración.` : motivoRegla,
      reglaNombre: regla.nombre,
      reglaVersion: regla.version,
      esSimulada: regla.esSimulada,
      permiteEnvioOperativo: !regla.esSimulada,
      metricas,
    }
    if (!mejor || ORDEN[candidata.nivel] > ORDEN[mejor.nivel]) mejor = candidata
  }

  return mejor!
}
