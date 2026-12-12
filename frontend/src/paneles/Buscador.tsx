import { useEffect, useRef, useState } from 'react'
import { Isotipo } from '../brand/Marca'
import { useAuth } from '../hooks/useAuth'
import { useCuenta } from '../hooks/useCuenta'

const PENDIENTE = 'vigia:busqueda-pendiente'
import { I } from '../ui/iconos'

export interface Lugar { nombre: string; lat: number; lon: number }

/**
 * Búsqueda de lugares con Nominatim (OpenStreetMap), limitada a Perú.
 * Se consulta solo al enviar el texto (no letra por letra), como pide la política de uso del servicio.
 */
/** `libre`: no pide cuenta (por ejemplo, para consultar boletines oficiales de otro lugar). */
export function Buscador({ onLugar, libre = false }: { onLugar: (l: Lugar) => void; libre?: boolean }) {
  const [texto, setTexto] = useState('')
  const [lista, setLista] = useState<Lugar[] | null>(null)
  const [estado, setEstado] = useState<'libre' | 'buscando' | 'error'>('libre')
  const control = useRef<AbortController | null>(null)
  const { exigir } = useCuenta()
  const { correo } = useAuth()
  useEffect(() => {
    if (!correo) return
    let q: string | null = null
    try { q = sessionStorage.getItem(PENDIENTE); sessionStorage.removeItem(PENDIENTE) } catch { q = null }
    if (q) { setTexto(q); void buscar(undefined, q) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correo])

  async function buscar(e?: React.FormEvent, textoDado?: string) {
    e?.preventDefault()
    const q = (textoDado ?? texto).trim()
    if (q.length < 3) return
    // Sin sesión: se guarda la búsqueda y se retoma después de iniciar sesión
    if (!libre && !exigir()) { try { sessionStorage.setItem(PENDIENTE, q) } catch { /* sin almacenamiento */ } return }
    control.current?.abort()
    control.current = new AbortController()
    setEstado('buscando')
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=pe&accept-language=es&q=${encodeURIComponent(q)}`
      const r = await fetch(url, { signal: AbortSignal.any([control.current.signal, AbortSignal.timeout(10_000)]) })
      if (!r.ok) throw new Error('fallo')
      const j = (await r.json()) as { display_name: string; lat: string; lon: string }[]
      setLista(j.map((x) => ({ nombre: x.display_name.split(',').slice(0, 3).join(',').trim(), lat: Number(x.lat), lon: Number(x.lon) })))
      setEstado('libre')
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      setLista(null)
      setEstado('error')
    }
  }

  const elegir = (l: Lugar) => { setLista(null); setTexto(l.nombre); onLugar(l) }

  return (
    <div className="relative">
      <form onSubmit={(e) => void buscar(e)} role="search" className="flota flex items-center gap-2 rounded-2xl px-3">
        <Isotipo tamaño={28} />
        <label htmlFor="buscar-lugar" className="sr-only">Buscar un lugar en el Perú</label>
        <input
          id="buscar-lugar" type="search" inputMode="search" autoComplete="off" enterKeyHint="search"
          value={texto} onChange={(e) => { setTexto(e.target.value); setEstado('libre') }}
          placeholder="Buscar un lugar en el Perú"
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-apagado"
        />
        {texto && <button type="button" className="grid h-10 w-10 place-items-center rounded-full hover:bg-fondo" aria-label="Borrar búsqueda" onClick={() => { setTexto(''); setLista(null) }}><I.cerrar size={18} aria-hidden /></button>}
        <button type="submit" className="grid h-10 w-10 place-items-center rounded-full bg-ruta text-white disabled:opacity-50" aria-label="Buscar" disabled={texto.trim().length < 3 || estado === 'buscando'}>
          {estado === 'buscando' ? <I.actualizar size={18} className="animate-spin" aria-hidden /> : <I.buscar size={18} aria-hidden />}
        </button>
      </form>

      {(lista || estado === 'error') && (
        <ul className="flota absolute inset-x-0 top-14 z-[800] max-h-72 overflow-y-auto rounded-2xl p-1" role="listbox" aria-label="Resultados de la búsqueda">
          {estado === 'error' && <li className="p-3 text-sm text-apagado">No pudimos buscar ahora. Intenta de nuevo.</li>}
          {lista?.length === 0 && <li className="p-3 text-sm text-apagado">No encontramos ese lugar. Prueba con otro nombre.</li>}
          {lista?.map((l) => (
            <li key={`${l.lat},${l.lon}`} role="option" aria-selected={false}>
              <button className="flex min-h-12 w-full items-center gap-2 rounded-xl px-3 text-left text-sm hover:bg-fondo" onClick={() => elegir(l)}>
                <I.ubicacion size={16} className="shrink-0 text-ruta" aria-hidden /><span>{l.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
