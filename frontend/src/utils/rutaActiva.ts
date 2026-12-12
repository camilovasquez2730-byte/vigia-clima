/** Recorrido activo en este dispositivo, para avisar de incidentes sobre él. Caduca a las 6 horas. */
const CLAVE = 'vigia:rutaActiva'
export function rutaActivaId(): string | null {
  try { const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as { id: string; hasta: number } | null; return v && v.hasta > Date.now() ? v.id : null } catch { return null }
}
export function marcarRutaActiva(id: string | null) {
  try { if (id) localStorage.setItem(CLAVE, JSON.stringify({ id, hasta: Date.now() + 6 * 3600_000 })); else localStorage.removeItem(CLAVE) } catch { /* sin almacenamiento */ }
}
