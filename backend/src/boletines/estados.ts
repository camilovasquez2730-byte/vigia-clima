import type { Boletin, EstadoBoletin, Rol } from './tipos.js'

/**
 * Quién puede hacer cada paso. Se valida en el backend.
 * Supuesto: el analista prepara y pide revisión; el administrador aprueba y envía.
 */
const TRANSICIONES: Record<string, { desde: EstadoBoletin[]; hacia: EstadoBoletin; roles: Rol[] }> = {
  pedir_revision: { desde: ['borrador'], hacia: 'en_revision', roles: ['analista', 'admin'] },
  devolver: { desde: ['en_revision'], hacia: 'borrador', roles: ['analista', 'admin'] },
  aprobar: { desde: ['en_revision'], hacia: 'aprobado', roles: ['admin'] },
  marcar_enviado: { desde: ['aprobado'], hacia: 'enviado', roles: ['admin'] },
  vencer: { desde: ['aprobado', 'enviado'], hacia: 'vencido', roles: ['admin'] },
  cancelar: { desde: ['borrador', 'en_revision', 'aprobado', 'enviado'], hacia: 'cancelado', roles: ['analista', 'admin'] },
}

export class ErrorPermiso extends Error {
  readonly status = 403
}
export class ErrorTransicion extends Error {
  readonly status = 409
}

export function aplicarAccion(
  b: Boletin,
  accion: keyof typeof TRANSICIONES | string,
  usuario: { id: string; rol: Rol },
  ahora: Date,
  nota?: string,
): Boletin {
  const t = TRANSICIONES[accion]
  if (!t) throw new ErrorTransicion(`Acción desconocida: ${accion}`)
  if (!t.roles.includes(usuario.rol)) throw new ErrorPermiso('No tienes permiso para esta acción.')
  if (!t.desde.includes(b.estado)) throw new ErrorTransicion(`No se puede pasar de "${b.estado}" a "${t.hacia}".`)
  // Un boletín simulado nunca puede aprobarse ni enviarse como operativo.
  if (b.esSimulado && (t.hacia === 'aprobado' || t.hacia === 'enviado')) {
    throw new ErrorTransicion('Este boletín viene de una regla simulada y no puede aprobarse ni enviarse.')
  }
  return {
    ...b,
    estado: t.hacia,
    responsableRevision: t.hacia === 'aprobado' ? usuario.id : b.responsableRevision,
    historial: [...b.historial, { estado: t.hacia, usuario: usuario.id, fecha: ahora.toISOString(), nota }],
  }
}

/** Marca como vencido todo boletín cuya vigencia terminó. */
export function vencerSiCorresponde(b: Boletin, ahora: Date): Boletin {
  const activo = b.estado === 'aprobado' || b.estado === 'enviado'
  if (activo && new Date(b.finVigencia) <= ahora) {
    return {
      ...b,
      estado: 'vencido',
      historial: [...b.historial, { estado: 'vencido', usuario: 'sistema', fecha: ahora.toISOString(), nota: 'Vigencia terminada' }],
    }
  }
  return b
}
