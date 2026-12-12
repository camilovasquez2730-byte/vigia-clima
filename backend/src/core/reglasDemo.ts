import type { Regla } from './tipos.js'

/**
 * REGLAS DE DEMOSTRACIÓN.
 * Los umbrales son valores inventados para probar la aplicación.
 * NO son criterios de SENAMHI ni están validados científicamente.
 * Por eso esSimulada = true y no activan envíos operativos.
 */
const base = {
  version: 1,
  temporada: 'todo' as const,
  esSimulada: true,
  modificadaPor: 'sistema-demo',
  modificadaEn: '2026-12-11T00:00:00-05:00',
}

export const REGLAS_DEMO: Regla[] = [
  {
    ...base,
    nombre: 'demo-costa-norte',
    zonas: ['14', '20'], // Lambayeque, Piura (UBIGEO prefijo)
    niveles: [
      { nivel: 'vigilancia', condiciones: [{ metrica: 'acumulado_24h_mm', umbral: 10 }] },
      { nivel: 'peligro_alto', condiciones: [{ metrica: 'acumulado_24h_mm', umbral: 30 }] },
      { nivel: 'peligro_muy_alto', condiciones: [{ metrica: 'acumulado_24h_mm', umbral: 60 }] },
    ],
  },
  {
    ...base,
    nombre: 'demo-sierra-norte',
    zonas: ['06'], // Cajamarca
    niveles: [
      { nivel: 'vigilancia', condiciones: [{ metrica: 'acumulado_24h_mm', umbral: 20 }] },
      { nivel: 'peligro_alto', condiciones: [{ metrica: 'acumulado_24h_mm', umbral: 40 }] },
      { nivel: 'peligro_muy_alto', condiciones: [{ metrica: 'acumulado_24h_mm', umbral: 70 }] },
    ],
  },
]
