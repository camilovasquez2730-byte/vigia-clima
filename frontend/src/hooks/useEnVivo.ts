import { useEffect, useRef, useState } from 'react'

export type EstadoConexion = 'conectando' | 'conectado' | 'sin_conexion'

/**
 * Escucha avisos de cambio por WebSocket. Si se corta, reintenta con espera creciente.
 * Un aviso no trae datos: solo dice "hubo un cambio"; quien lo recibe pregunta qué le afecta.
 */
export function useEnVivo(activo: boolean, alCambio: () => void): EstadoConexion {
  const [estado, setEstado] = useState<EstadoConexion>('conectando')
  const cb = useRef(alCambio)
  cb.current = alCambio

  useEffect(() => {
    const url = import.meta.env.VITE_WS_URL as string | undefined
    if (!activo || !url) { setEstado('sin_conexion'); return }
    let ws: WebSocket | null = null
    let cerrado = false
    let intento = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let latido: ReturnType<typeof setInterval> | undefined

    const conectar = () => {
      setEstado('conectando')
      ws = new WebSocket(url)
      ws.onopen = () => {
        intento = 0
        setEstado('conectado')
        latido = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('{"t":"ping"}'), 4 * 60_000) // evita el cierre por inactividad
      }
      ws.onmessage = (m) => {
        try { if ((JSON.parse(m.data) as { t?: string }).t === 'cambio') cb.current() } catch { /* mensaje que no entendemos: se ignora */ }
      }
      ws.onclose = () => {
        clearInterval(latido)
        if (cerrado) return
        setEstado('sin_conexion')
        timer = setTimeout(conectar, Math.min(30_000, 1000 * 2 ** intento++))
      }
      ws.onerror = () => ws?.close()
    }
    conectar()
    return () => { cerrado = true; clearTimeout(timer); clearInterval(latido); ws?.close() }
  }, [activo])

  return estado
}
