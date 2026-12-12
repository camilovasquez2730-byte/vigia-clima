import { useEffect, useRef, useState } from 'react'
import { useDireccion } from '../hooks/useDireccion'
import { I } from '../ui/iconos'
import { enPeru, formatoCoord, leerCoordenadas, type Pt } from '../utils/coordenadas'

interface Props {
  titulo: string
  punto: Pt | null
  onPunto: (p: Pt) => void
  onConfirmar: () => void
  onCancelar: () => void
  /** Altura de la tarjeta en píxeles, para que los botones del mapa no la tapen. */
  onAltura: (px: number) => void
}

/** Elegir una ubicación a mano: tocar el mapa, arrastrar el pin, buscar arriba o escribir coordenadas. */
export function SeleccionUbicacion({ titulo, punto, onPunto, onConfirmar, onCancelar, onAltura }: Props) {
  const raiz = useRef<HTMLElement>(null)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const { dir, estado } = useDireccion(punto)
  const fuera = !!punto && !enPeru(punto)

  useEffect(() => {
    const el = raiz.current
    if (!el) return
    const medir = () => onAltura(window.matchMedia('(min-width: 768px)').matches ? 0 : el.offsetHeight)
    medir()
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => { o.disconnect(); onAltura(0) }
  }, [onAltura])

  function ir(e: React.FormEvent) {
    e.preventDefault()
    const r = leerCoordenadas(texto)
    if (typeof r === 'string') { setError(r); return }
    setError(''); onPunto(r)
  }

  return (
    <section ref={raiz} aria-label={titulo} className="hoja pointer-events-auto absolute inset-x-0 bottom-0 z-[720] flex flex-col rounded-t-[24px] bg-papel shadow-[0_-6px_24px_rgb(15_27_45/0.18)] md:static md:z-auto md:rounded-[24px] md:shadow-flota">
      <div className="max-h-[calc(100dvh-12rem)] space-y-3 overflow-y-auto overscroll-contain px-4 pb-3 pt-4 md:pb-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><h2 className="titulo text-lg font-extrabold leading-tight">{titulo}</h2>
            <p className="text-xs text-apagado">Toca el mapa, arrastra el pin, busca un lugar arriba o escribe coordenadas.</p></div>
          <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-fondo" aria-label="Cancelar la selección" onClick={onCancelar}><I.cerrar size={20} aria-hidden /></button>
        </div>

        <form onSubmit={ir} className="flex gap-2" aria-label="Escribir coordenadas">
          <label htmlFor="sel-coord" className="sr-only">Coordenadas: latitud y longitud</label>
          <input id="sel-coord" className="campo min-w-0 flex-1" inputMode="text" autoComplete="off" placeholder="Latitud, longitud (-6.77, -79.84)" value={texto} onChange={(e) => { setTexto(e.target.value); setError('') }} aria-invalid={!!error} />
          <button className="btn" type="submit" disabled={texto.trim().length < 3}>Ir</button>
        </form>
        {error && <p role="alert" className="text-xs font-semibold text-error">{error}</p>}

        <div className="rounded-xl bg-fondo p-2.5 text-sm" role="status" aria-live="polite">
          {punto ? (
            <>
              <p className="flex items-center gap-1.5 font-bold"><I.bandera size={16} aria-hidden />Lugar elegido: <span className="cifra">{formatoCoord(punto, 5)}</span></p>
              <p className="text-xs text-apagado">{estado === 'cargando' ? 'Buscando la dirección…' : dir?.texto ? `${dir.texto}${dir.distrito ? ` · ${dir.distrito}` : ''}` : 'Dirección no disponible. Las coordenadas son las que importan.'}</p>
              {fuera && <p className="mt-1 text-xs font-bold text-error">Este punto queda fuera del Perú. Elige otro.</p>}
            </>
          ) : <p className="text-apagado">Aún no elegiste un lugar.</p>}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-ruta" disabled={!punto || fuera} onClick={onConfirmar}><I.ok size={16} aria-hidden />Confirmar lugar</button>
        </div>
      </div>
    </section>
  )
}
