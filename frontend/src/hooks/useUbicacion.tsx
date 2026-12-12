import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export interface Fix { lat: number; lon: number; precision: number; rumbo: number | null; velocidad: number | null; t: number }
export type EstadoGps = 'inactivo' | 'solicitando' | 'activo' | 'denegado' | 'no_disponible' | 'sin_senal'

interface Ubicacion {
  estado: EstadoGps
  fix: Fix | null
  /** Texto que explica el estado cuando algo falla. */
  mensaje: string
  /** El mapa sigue a la persona. Se apaga al mover el mapa a mano. */
  seguir: boolean
  setSeguir: (v: boolean) => void
  /** Pide permiso (si falta) y empieza a seguir. Devuelve la primera lectura, o null si no se pudo. */
  iniciar: () => Promise<Fix | null>
  detener: () => void
  /** Cambia cada pocos segundos para actualizar textos como "hace 12 s". */
  reloj: number
}

const Ctx = createContext<Ubicacion | null>(null)

const MENSAJES = {
  denegado: 'No tienes permiso de ubicación activado. Actívalo en los ajustes del navegador, o elige un punto en el mapa.',
  no_disponible: 'Este dispositivo no permite usar la ubicación. Elige un punto en el mapa.',
  sin_senal: 'No pudimos obtener tu ubicación. Revisa que el GPS esté encendido o elige un punto en el mapa.',
  obsoleta: 'Sin señal GPS reciente. Mostramos tu última posición conocida.',
}

/** Una sola lectura de GPS para toda la aplicación: marcador, reportes, búsqueda de ayuda y rutas. */
export function UbicacionProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoGps>('inactivo')
  const [fix, setFix] = useState<Fix | null>(null)
  const [mensaje, setMensaje] = useState('')
  const [seguir, setSeguir] = useState(false)
  const [reloj, setReloj] = useState(0)
  const idRef = useRef<number | null>(null)
  const pendientes = useRef<((f: Fix | null) => void)[]>([])
  const fixRef = useRef<Fix | null>(null)

  const resolver = (f: Fix | null) => { pendientes.current.splice(0).forEach((r) => r(f)) }

  const alLeer = useCallback((p: GeolocationPosition) => {
    const h = p.coords.heading
    const f: Fix = {
      lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy,
      rumbo: typeof h === 'number' && Number.isFinite(h) ? h : null,
      velocidad: typeof p.coords.speed === 'number' && Number.isFinite(p.coords.speed) ? p.coords.speed : null,
      t: p.timestamp || Date.now(),
    }
    fixRef.current = f
    setFix(f); setEstado('activo'); setMensaje('')
    resolver(f)
  }, [])

  const alFallar = useCallback((e: GeolocationPositionError) => {
    if (e.code === e.PERMISSION_DENIED) { setEstado('denegado'); setMensaje(MENSAJES.denegado); setSeguir(false); stop(); resolver(null); return }
    if (e.code === e.POSITION_UNAVAILABLE) { setEstado(fixRef.current ? 'activo' : 'sin_senal'); setMensaje(fixRef.current ? MENSAJES.obsoleta : MENSAJES.sin_senal); resolver(null); return }
    // Tiempo agotado: si ya había una lectura se conserva y se avisa; si no, se informa
    setEstado(fixRef.current ? 'activo' : 'sin_senal'); setMensaje(fixRef.current ? MENSAJES.obsoleta : MENSAJES.sin_senal); resolver(null)
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
  }, [])

  function stop() {
    if (idRef.current !== null) { navigator.geolocation.clearWatch(idRef.current); idRef.current = null }
  }

  const iniciar = useCallback((): Promise<Fix | null> => {
    if (!('geolocation' in navigator)) { setEstado('no_disponible'); setMensaje(MENSAJES.no_disponible); return Promise.resolve(null) }
    if (idRef.current !== null && fixRef.current && Date.now() - fixRef.current.t < 30_000) return Promise.resolve(fixRef.current)
    return new Promise((ok) => {
      pendientes.current.push(ok)
      if (idRef.current === null) {
        setEstado((e) => (e === 'activo' ? e : 'solicitando'))
        idRef.current = navigator.geolocation.watchPosition(alLeer, alFallar, { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 })
      }
    })
  }, [alLeer, alFallar])

  const detener = useCallback(() => { stop(); setEstado('inactivo'); setSeguir(false); resolver(null) }, [])

  // Si el permiso ya estaba concedido, se empieza sin volver a preguntar; si estaba denegado, se avisa.
  useEffect(() => {
    let cancelado = false
    let permiso: PermissionStatus | null = null
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((p) => {
      if (cancelado) return
      permiso = p
      const revisar = () => { if (p.state === 'granted') void iniciar(); else if (p.state === 'denied') { setEstado('denegado'); setMensaje(MENSAJES.denegado) } }
      revisar()
      p.onchange = revisar
    }).catch(() => undefined)
    return () => { cancelado = true; if (permiso) permiso.onchange = null; stop() }
  }, [iniciar])

  useEffect(() => { const t = setInterval(() => setReloj((n) => n + 1), 5_000); return () => clearInterval(t) }, [])

  return <Ctx.Provider value={{ estado, fix, mensaje, seguir, setSeguir, iniciar, detener, reloj }}>{children}</Ctx.Provider>
}

export function useUbicacion(): Ubicacion {
  const c = useContext(Ctx)
  if (!c) throw new Error('useUbicacion debe usarse dentro de UbicacionProvider')
  return c
}
