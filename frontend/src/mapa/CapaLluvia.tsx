import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import { armarMalla, colorEn, indiceAhora, muestrear, opacidadBorde, posicionContinua, valoresMalla, type Malla, type PeriodoLluvia, type RejillaDatos } from '../lluvia/modelo'

const PX = 3 // cada muestra cubre 3 x 3 píxeles; el navegador interpola al agrandar (sin filtro de desenfoque)

interface Props {
  map: L.Map | null
  activa: boolean
  datos: RejillaDatos | undefined
  periodo: PeriodoLluvia
  hora: number
  opacidad: number
}

/**
 * Capa continua de precipitación PREVISTA: se dibuja una superficie suave interpolada entre los puntos del modelo.
 * Es transparente donde no se prevé lluvia o falta el dato, así se ven calles, distritos y referencias.
 * No es un radar ni una medición.
 */
export function CapaLluvia({ map, activa, datos, periodo, hora, opacidad }: Props) {
  const lienzo = useRef<HTMLCanvasElement | null>(null)
  const malla = useMemo<Malla | null>(() => (datos ? armarMalla(datos) : null), [datos])
  const valores = useMemo(() => (malla ? valoresMalla(malla, indiceAhora(malla), periodo, hora) : null), [malla, periodo, hora])
  const estado = useRef({ malla, valores, periodo })
  estado.current = { malla, valores, periodo }

  const dibujar = useRef(() => undefined as void)
  dibujar.current = () => {
    const c = lienzo.current
    if (!map || !c) return
    const { malla: m, valores: v, periodo: p } = estado.current
    // El lienzo vive en el panel que gira con el mapa: se dibuja en coordenadas de capa y cubre la vista aunque esté rotada
    const tam = map.getSize()
    const esquinas = [[0, 0], [tam.x, 0], [0, tam.y], [tam.x, tam.y]].map((q) => map.containerPointToLayerPoint(q as [number, number]))
    const x0 = Math.min(...esquinas.map((q) => q.x)), y0 = Math.min(...esquinas.map((q) => q.y))
    const x1 = Math.max(...esquinas.map((q) => q.x)), y1 = Math.max(...esquinas.map((q) => q.y))
    const w = Math.max(1, Math.ceil((x1 - x0) / PX)), h = Math.max(1, Math.ceil((y1 - y0) / PX))
    c.width = w; c.height = h
    c.style.width = `${w * PX}px`; c.style.height = `${h * PX}px`
    L.DomUtil.setPosition(c, L.point(x0, y0))
    const ctx = c.getContext('2d')
    if (!ctx) return
    if (!m || !v) { ctx.clearRect(0, 0, w, h); return }
    const img = ctx.createImageData(w, h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ll = map.layerPointToLatLng([x0 + x * PX + PX / 2, y0 + y * PX + PX / 2])
        const val = muestrear(m, v, ll.lat, ll.lng)
        if (val === null) continue // sin dato: transparente, nunca "poca lluvia"
        const [r, g, b, a] = colorEn(posicionContinua(val, p))
        const alfa = a * opacidadBorde(m.caja, ll.lat, ll.lng)
        if (alfa <= 0.01) continue
        const i = (y * w + x) * 4
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = Math.round(alfa * 255)
      }
    }
    ctx.putImageData(img, 0, 0)
  }

  // Crear y quitar el lienzo
  useEffect(() => {
    if (!map || !activa) return
    const c = document.createElement('canvas')
    c.className = 'vg-lluvia leaflet-zoom-hide'
    c.setAttribute('aria-hidden', 'true')
    c.style.pointerEvents = 'none'
    map.getPane('overlayPane')!.appendChild(c)
    lienzo.current = c
    // Un dibujo por cuadro como máximo: al girar con dos dedos llegan muchos eventos seguidos
    let cuadro = 0
    const redibujar = () => { c.style.visibility = 'visible'; if (cuadro) return; cuadro = requestAnimationFrame(() => { cuadro = 0; dibujar.current() }) }
    const ocultar = () => { c.style.visibility = 'hidden' }
    map.on('moveend zoomend resize rotate', redibujar)
    map.on('zoomstart', ocultar)
    redibujar()
    return () => { cancelAnimationFrame(cuadro); map.off('moveend zoomend resize rotate', redibujar); map.off('zoomstart', ocultar); c.remove(); lienzo.current = null }
  }, [map, activa])

  useEffect(() => { dibujar.current() }, [malla, valores, periodo])
  useEffect(() => { if (lienzo.current) lienzo.current.style.opacity = String(opacidad) }, [opacidad, activa, map])

  return null
}
