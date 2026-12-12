import type { Boletin, Estado } from './tipos.js'

type Base = Pick<Boletin, 'fuente' | 'inicioEn' | 'finEn' | 'huella'> & { canceladoPorFuente?: boolean }
type Previo = Pick<Boletin, 'estado' | 'huella' | 'version'> | undefined

/**
 * Estado de un documento oficial.
 *  - Con fin conocido: programado, vigente o vencido según las fechas.
 *  - PHISIS no publica hora de fin: mientras figure en la capa de avisos vigentes está vigente.
 *  - Sin fechas (boletines informativos, reportes): "sin vigencia especificada"; nunca se inventa una vigencia.
 *  - "actualizado": sigue vigente pero cambió desde la primera vez que se registró.
 *  - "cancelado": estaba vigente y la fuente dejó de listarlo antes de su fin.
 */
export function calcularEstado(b: Base, ahora: Date, previo: Previo, presente: boolean): { estado: Estado; motivoEstado?: string } {
  if (b.canceladoPorFuente) return { estado: 'cancelado', motivoEstado: 'La institución canceló este aviso.' }
  const t = ahora.getTime()
  const ini = b.inicioEn ? Date.parse(b.inicioEn) : null
  const fin = b.finEn ? Date.parse(b.finEn) : null
  if (!presente) {
    if (previo && (previo.estado === 'vencido' || previo.estado === 'cancelado')) return { estado: previo.estado }
    if (fin !== null && t > fin) return { estado: 'vencido' }
    return { estado: 'cancelado', motivoEstado: 'La fuente dejó de listar este aviso entre los vigentes.' }
  }
  if (fin !== null && t > fin) return { estado: 'vencido' }
  if (ini !== null && t < ini) return { estado: 'programado' }
  const cambio = !!previo && previo.huella !== b.huella && previo.version >= 1
  if (fin !== null || b.fuente === 'phisis') {
    const yaActualizado = previo?.estado === 'actualizado'
    return cambio || yaActualizado ? { estado: 'actualizado', motivoEstado: 'El documento cambió desde su primera publicación registrada.' } : { estado: 'vigente' }
  }
  return { estado: 'sin_vigencia' }
}

const HORAS_RECIENTE = 36

/**
 * ¿Se muestra como "vigente"? Vigente, programado y actualizado, sí. "Sin vigencia" solo si es reciente
 * (36 horas): un reporte de ayer sigue siendo noticia; uno de hace un mes ya es historia.
 */
export function esActivo(b: Pick<Boletin, 'estado' | 'emitidoEn'>, ahora: Date): boolean {
  if (b.estado === 'vigente' || b.estado === 'programado' || b.estado === 'actualizado') return true
  if (b.estado === 'sin_vigencia') return ahora.getTime() - Date.parse(b.emitidoEn) <= HORAS_RECIENTE * 3600_000
  return false
}
