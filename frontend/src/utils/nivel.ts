/**
 * Niveles de los boletines. Los colores de peligro se usan SOLO para alertas.
 * El nivel siempre va con texto y forma: el color nunca es lo único que lo distingue.
 */
export type NivelPeligro = 'bajo' | 'vigilancia' | 'peligro_alto' | 'peligro_muy_alto' | 'sin_datos'

export interface NivelConfig {
  etiqueta: string
  color: string
  claseTexto: string
  claseFondo: string
  claseBorde: string
  descripcion: string
}

export const NIVELES: Record<NivelPeligro, NivelConfig> = {
  bajo: { etiqueta: 'Bajo', color: '#1a8a4f', claseTexto: 'text-grado-1', claseFondo: 'bg-green-50', claseBorde: 'border-grado-1', descripcion: 'Ningún umbral configurado fue superado.' },
  vigilancia: { etiqueta: 'Vigilancia', color: '#c28a00', claseTexto: 'text-grado-2', claseFondo: 'bg-yellow-50', claseBorde: 'border-grado-2', descripcion: 'Condiciones que requieren seguimiento.' },
  peligro_alto: { etiqueta: 'Peligro alto', color: '#e0620d', claseTexto: 'text-grado-3', claseFondo: 'bg-orange-50', claseBorde: 'border-grado-3', descripcion: 'Umbrales de alerta superados.' },
  peligro_muy_alto: { etiqueta: 'Peligro muy alto', color: '#c8261b', claseTexto: 'text-grado-4', claseFondo: 'bg-red-50', claseBorde: 'border-grado-4', descripcion: 'Umbrales críticos superados.' },
  sin_datos: { etiqueta: 'En revisión', color: '#55657b', claseTexto: 'text-apagado', claseFondo: 'bg-gray-100', claseBorde: 'border-linea', descripcion: 'Aún no se puede clasificar.' },
}

export const colorNivel = (n: NivelPeligro) => NIVELES[n].color
