import { useSyncExternalStore } from 'react'

/**
 * Lugares guardados (casa, trabajo, universidad…). Solo se guarda el DISTRITO (código UBIGEO y nombres), nunca coordenadas:
 * con eso basta para saber si un aviso oficial toca ese lugar y no se conserva dónde vive la persona con precisión.
 */
export interface LugarGuardado { id: string; etiqueta: string; ubigeo: string; distrito: string; provincia: string; departamento: string }

const CLAVE = 'vigia:lugares'
const MAX = 8
const oyentes = new Set<() => void>()

function leer(): LugarGuardado[] {
  try { const v = JSON.parse(localStorage.getItem(CLAVE) ?? '[]') as LugarGuardado[]; return Array.isArray(v) ? v.slice(0, MAX) : [] } catch { return [] }
}
let copia = leer()
function escribir(l: LugarGuardado[]) {
  copia = l
  try { localStorage.setItem(CLAVE, JSON.stringify(l)) } catch { /* sin almacenamiento: dura hasta cerrar */ }
  oyentes.forEach((f) => f())
}
const suscribir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
export const lugaresGuardados = () => copia

export function useLugares() {
  const lugares = useSyncExternalStore(suscribir, () => copia, () => copia)
  return {
    lugares,
    agregar: (l: Omit<LugarGuardado, 'id'>) => escribir([...copia.filter((x) => !(x.ubigeo === l.ubigeo && x.etiqueta === l.etiqueta)), { ...l, id: crypto.randomUUID() }].slice(-MAX)),
    quitar: (id: string) => escribir(copia.filter((x) => x.id !== id)),
  }
}
