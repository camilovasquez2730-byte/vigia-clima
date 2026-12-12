/**
 * Reglas de las fotos de un reporte. El navegador siempre convierte la imagen a JPEG
 * (eso además borra los datos ocultos de la foto, como la ubicación y el modelo del celular).
 * El servidor no se fía: revisa tamaño, tipo real y contenido.
 */
export const MAX_FOTOS = 3
export const MAX_BYTES = 3 * 1024 * 1024
export const MIN_BYTES = 1024
/** Minutos que dura el permiso para subir una foto. */
export const VIGENCIA_SUBIDA_S = 300

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

export const prefijoFotos = (reporteId: string) => `reportes/${reporteId}/`
export const claveFoto = (reporteId: string, uuid: string) => `${prefijoFotos(reporteId)}${uuid}.jpg`

/** Una persona solo puede confirmar claves que el servidor le dio para ESE reporte. */
export function claveValida(reporteId: string, clave: unknown): clave is string {
  return typeof clave === 'string' && new RegExp(`^reportes/${reporteId}/${ID}\\.jpg$`).test(clave)
}

/** ¿Los primeros bytes son los de un JPEG? (FF D8 FF) */
export function esJpeg(inicio: Uint8Array): boolean {
  return inicio.length >= 3 && inicio[0] === 0xff && inicio[1] === 0xd8 && inicio[2] === 0xff
}

export function tamañoValido(bytes: number | undefined): boolean {
  return typeof bytes === 'number' && bytes >= MIN_BYTES && bytes <= MAX_BYTES
}

/** Categorías que hacen rechazar una foto. "Visually Disturbing" no se incluye: marcaría fotos de desastres reales. */
const PROHIBIDAS = new Set(['Explicit', 'Explicit Nudity', 'Non-Explicit Nudity of Intimate parts and Kissing', 'Violence', 'Hate Symbols'])
export const CONFIANZA_MINIMA = 75

export function decidirModeracion(etiquetas: { Name?: string; ParentName?: string; Confidence?: number }[]): { permitida: boolean; motivo?: string } {
  const mala = etiquetas.find((e) => (e.Confidence ?? 0) >= CONFIANZA_MINIMA && (PROHIBIDAS.has(e.Name ?? '') || PROHIBIDAS.has(e.ParentName ?? '')))
  return mala ? { permitida: false, motivo: 'La foto parece tener contenido no permitido.' } : { permitida: true }
}

/** Cuántas fotos más puede agregar un reporte. */
export function cupoDisponible(actuales: number): number {
  return Math.max(0, MAX_FOTOS - actuales)
}
