import { useEffect, useState } from 'react'
import { serenazgoLima } from '../data/emergencias'
import type { Direccion } from './useDireccion'
import { pedir } from '../services/http'

export interface ContactoSerenazgo {
  telefonos: string[]
  distrito: string
  fuenteUrl: string
  verificadoEn: string | null
  origen: 'estado' | 'registro'
}

export type EstadoSerenazgo = 'sin_ubicacion' | 'buscando' | 'encontrado' | 'sin_numero' | 'sin_conexion'

const FUENTE_LIMA = 'https://www.gob.pe/547-telefonos-de-emergencia'
const CLAVE = 'vigia:serenazgo:'

/**
 * Serenazgo del distrito donde estás. Solo se muestran números con fuente oficial:
 * los de Lima y Callao vienen de la lista del Estado; los demás, del registro del sistema.
 * Nunca se inventa un número. El último resultado queda guardado para consultarlo sin internet.
 */
export function useSerenazgo(dir: Direccion | null, listo: boolean) {
  const [contacto, setContacto] = useState<ContactoSerenazgo | null>(null)
  const [estado, setEstado] = useState<EstadoSerenazgo>('sin_ubicacion')

  useEffect(() => {
    if (!dir || !dir.departamento || dir.candidatos.length === 0) { setContacto(null); setEstado(listo ? 'sin_numero' : 'sin_ubicacion'); return }
    const lima = serenazgoLima(dir.departamento, dir.candidatos)
    if (lima) { setContacto({ telefonos: lima, distrito: dir.distrito ?? dir.candidatos[0], fuenteUrl: FUENTE_LIMA, verificadoEn: '2024-01-14', origen: 'estado' }); setEstado('encontrado'); return }

    const clave = `${CLAVE}${dir.departamento}|${dir.candidatos[0]}`
    try { const g = localStorage.getItem(clave); if (g) { const c = JSON.parse(g) as ContactoSerenazgo | null; setContacto(c); setEstado(c ? 'encontrado' : 'sin_numero') } } catch { /* sin caché */ }
    if (!navigator.onLine) { setEstado((e) => (e === 'encontrado' || e === 'sin_numero' ? e : 'sin_conexion')); return }
    const c = new AbortController()
    setEstado((e) => (e === 'encontrado' ? e : 'buscando'))
    pedir<{ contacto: { distrito: string; telefono: string; fuenteUrl: string; verificadoEn: string } | null }>(`/contactos/serenazgo?departamento=${encodeURIComponent(dir.departamento)}&candidatos=${encodeURIComponent(dir.candidatos.join('|'))}`, { señal: c.signal })
      .then((r) => {
        const val: ContactoSerenazgo | null = r.contacto ? { telefonos: [r.contacto.telefono], distrito: r.contacto.distrito, fuenteUrl: r.contacto.fuenteUrl, verificadoEn: r.contacto.verificadoEn, origen: 'registro' } : null
        try { localStorage.setItem(clave, JSON.stringify(val)) } catch { /* sin espacio */ }
        setContacto(val); setEstado(val ? 'encontrado' : 'sin_numero')
      })
      .catch((e: Error) => { if (e.name !== 'AbortError') setEstado((x) => (x === 'encontrado' ? x : 'sin_conexion')) })
    return () => c.abort()
  }, [dir, listo])

  return { contacto, estado }
}
