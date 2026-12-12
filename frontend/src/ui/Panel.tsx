import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { I } from './iconos'

export const useMedia = (consulta: string) => {
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia(consulta).matches)
  useEffect(() => {
    const m = window.matchMedia(consulta)
    const f = () => setV(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [consulta])
  return v
}

/** Alturas a las que se acomoda la hoja en el celular, como fracción del alto disponible. */
const AJUSTES = [0.2, 0.5, 0.78]
const ALTO_MINIMO = 132 // en el celular, el panel minimizado nunca es más bajo que su encabezado
export type TamañoHoja = 0 | 1 | 2

interface Props {
  titulo: string
  subtitulo?: string
  onCerrar?: () => void
  children: ReactNode
  /** Tamaño con el que abre en el celular: 0 asomado, 1 medio, 2 alto. */
  inicial?: TamañoHoja
  /** Cambia para pedir un tamaño distinto desde fuera (por ejemplo, al abrir un resultado). */
  pedido?: { tamaño: TamañoHoja; n: number }
  /** Altura actual en píxeles; el mapa la usa para acomodar sus botones sin taparlos. 0 en escritorio. */
  onAltura?: (px: number) => void
  pie?: ReactNode
  /** Oculta el panel sin desmontarlo: lo escrito en un formulario no se pierde. */
  oculto?: boolean
}

/** En escritorio: panel lateral. En el celular: hoja inferior que se arrastra. Nunca cambia el tamaño del mapa. */
export function Panel({ titulo, subtitulo, onCerrar, children, inicial = 1, pedido, onAltura, pie, oculto }: Props) {
  const escritorio = useMedia('(min-width: 768px)')
  const raiz = useRef<HTMLElement>(null)
  const [tam, setTam] = useState<TamañoHoja>(inicial)
  const [alto, setAlto] = useState(0)
  const arrastre = useRef<{ y: number; h: number } | null>(null)

  const medida = useCallback(() => raiz.current?.parentElement?.clientHeight ?? window.innerHeight, [])
  useLayoutEffect(() => { if (!escritorio) setAlto(Math.max(ALTO_MINIMO, Math.round(medida() * AJUSTES[tam]))) }, [tam, escritorio, medida])
  useEffect(() => { if (pedido) setTam(pedido.tamaño) }, [pedido])
  useEffect(() => { onAltura?.(escritorio || oculto ? 0 : alto) }, [alto, escritorio, oculto, onAltura])
  useEffect(() => () => onAltura?.(0), [onAltura])

  const alSoltar = () => {
    const a = arrastre.current
    arrastre.current = null
    if (!a) return
    const fr = alto / medida()
    const cercano = AJUSTES.reduce((mejor, v, i) => (Math.abs(v - fr) < Math.abs(AJUSTES[mejor] - fr) ? i : mejor), 0)
    setTam(cercano as TamañoHoja)
  }

  const siguiente = () => setTam(((tam + 1) % 3) as TamañoHoja)

  return (
    <section
      ref={raiz}
      aria-label={titulo}
      style={{ ...(escritorio ? {} : { height: alto }), ...(oculto ? { display: 'none' } : {}) }}
      className="hoja pointer-events-auto absolute inset-x-0 bottom-0 z-[700] flex flex-col overflow-hidden rounded-t-[24px] bg-papel shadow-[0_-6px_24px_rgb(15_27_45/0.18)] md:static md:z-auto md:min-h-0 md:flex-1 md:rounded-[24px] md:shadow-flota"
    >
      <div className="shrink-0 md:hidden">
        <button
          className="mx-auto flex h-7 w-full touch-none items-center justify-center"
          aria-label={`Cambiar tamaño del panel. Tamaño actual: ${['pequeño', 'mediano', 'grande'][tam]}`}
          onClick={siguiente}
          onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); setTam(Math.min(2, tam + 1) as TamañoHoja) } if (e.key === 'ArrowDown') { e.preventDefault(); setTam(Math.max(0, tam - 1) as TamañoHoja) } }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); arrastre.current = { y: e.clientY, h: alto } }}
          onPointerMove={(e) => { const a = arrastre.current; if (a) setAlto(Math.max(96, Math.min(medida() * 0.92, a.h + (a.y - e.clientY)))) }}
          onPointerUp={alSoltar}
          onPointerCancel={alSoltar}
        >
          <span className="h-1.5 w-10 rounded-full bg-linea" />
        </button>
      </div>

      <header className="flex shrink-0 items-start gap-2 px-4 pb-2 pt-1 md:pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="titulo truncate text-lg font-extrabold leading-tight">{titulo}</h2>
          {subtitulo && <p className="truncate text-xs text-apagado">{subtitulo}</p>}
        </div>
        {onCerrar && (
          <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-fondo" aria-label={`Cerrar: ${titulo}`} onClick={onCerrar}>
            <I.cerrar size={20} aria-hidden />
          </button>
        )}
      </header>

      {/* El contenido se desplaza solo; el espacio inferior evita que lo último quede tapado por el pie o la barra de navegación */}
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6`}>{children}</div>
      {/* La barra de navegación inferior ya respeta el área segura de iOS: aquí no se suma otra vez */}
      {pie && <div className="shrink-0 border-t border-linea bg-papel px-4 pb-3 pt-3">{pie}</div>}
    </section>
  )
}
