import { useCallback, useEffect, useRef, useState } from 'react'
import { ErrorApi } from '../services/http'
import {
  calcularRuta, distanciaALineaM, distanciaM, elegirAlternativa, reevaluarRuta,
  type RutaOk, type RutaSinAlternativa,
} from '../services/ruta'
import { useEnVivo } from './useEnVivo'

export interface Posicion { lat: number; lon: number }

const UMBRAL_DESVIO_M = 60 // igual que el servidor
const MOVIMIENTO_MINIMO_M = 25 // saltos de GPS menores no se envían
const ESPERA_AVISO_MS = 2500 // agrupa varios avisos seguidos en una sola consulta
const REVISION_RESPALDO_MS = 60_000 // por si un aviso se pierde

/**
 * Ruta activa y su actualización automática.
 * Se reevalúa por: aviso en vivo, desvío real o revisión periódica de respaldo.
 * Una sola consulta a la vez; los avisos que llegan mientras tanto se juntan en una.
 */
export function useRuta() {
  const [ruta, setRuta] = useState<RutaOk | null>(null)
  const [sinAlternativa, setSinAlternativa] = useState<RutaSinAlternativa | null>(null)
  const [calculando, setCalculando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [comprobadoEn, setComprobadoEn] = useState<string | null>(null)
  const [pos, setPos] = useState<Posicion | null>(null)

  const rutaRef = useRef<RutaOk | null>(null)
  rutaRef.current = ruta
  const posRef = useRef<Posicion | null>(null)
  const enCurso = useRef(false)
  const pendiente = useRef(false)
  const ultimoEnvio = useRef<Posicion | null>(null)
  const fuera = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const aplicar = useCallback((r: RutaOk | RutaSinAlternativa, texto?: string) => {
    if (r.estado === 'ok') { setRuta(r); setSinAlternativa(null) } else { setRuta(null); setSinAlternativa(r) }
    setComprobadoEn(new Date().toISOString())
    if (texto) setMotivo(texto)
  }, [])

  const revisar = useCallback(async () => {
    const actual = rutaRef.current
    if (!actual) return
    if (enCurso.current) { pendiente.current = true; return }
    enCurso.current = true
    try {
      const p = posRef.current ?? undefined
      if (p) ultimoEnvio.current = p
      const r = await reevaluarRuta(actual.id, p)
      if (r.cambio === 'sin_cambios') setComprobadoEn(r.comprobadoEn)
      else { const { cambio: _c, motivo: m, ...resto } = r; aplicar(resto as RutaOk | RutaSinAlternativa, m) }
      setError('')
    } catch (e) {
      setError(e instanceof ErrorApi && e.estado === 404 ? 'El recorrido ya no está guardado. Calcula uno nuevo.' : 'No pudimos comprobar el recorrido. Las alertas podrían estar desactualizadas.')
    } finally {
      enCurso.current = false
      if (pendiente.current) { pendiente.current = false; void revisar() }
    }
  }, [aplicar])

  const programar = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void revisar(), ESPERA_AVISO_MS)
  }, [revisar])

  const conexion = useEnVivo(!!ruta || !!sinAlternativa, programar)

  const iniciar = useCallback(async (origen: Posicion, opciones: { destinoId?: string; modo?: string } = {}) => {
    setCalculando(true); setError(''); setMotivo(''); setRuta(null); setSinAlternativa(null)
    posRef.current = origen; setPos(origen); ultimoEnvio.current = origen; fuera.current = 0
    try {
      aplicar(await calcularRuta(origen, opciones))
    } catch (e) {
      setError(e instanceof ErrorApi && e.estado === 0 ? 'No pudimos calcular el recorrido ahora. Revisa tu conexión e intenta de nuevo.' : (e as Error).message)
    } finally {
      setCalculando(false)
    }
  }, [aplicar])

  const elegir = useCallback(async (indice: number | null) => {
    const actual = rutaRef.current
    if (!actual) return
    if (indice === null) return // la principal ya es la activa
    try {
      const r = await elegirAlternativa(actual.id, indice)
      setRuta({ ...actual, id: r.id, geometria: r.geometria, distanciaM: r.distanciaM, duracionS: r.duracionS, pasos: r.pasos, razon: r.razon, alternativas: [] })
      setMotivo('Cambiaste a un camino alternativo.')
    } catch {
      setError('No pudimos cambiar de camino. Intenta de nuevo.')
    }
  }, [])

  const detener = useCallback(() => {
    clearTimeout(timer.current)
    setRuta(null); setSinAlternativa(null); setMotivo(''); setError('')
  }, [])

  /** Una lectura de GPS. Solo dispara una consulta si la persona se salió de la ruta de verdad. */
  const actualizarPosicion = useCallback((p: Posicion) => {
    posRef.current = p
    setPos(p)
    const r = rutaRef.current
    if (!r) return
    const movio = !ultimoEnvio.current || distanciaM(ultimoEnvio.current, p) >= MOVIMIENTO_MINIMO_M
    if (!movio) return
    fuera.current = distanciaALineaM(p, r.geometria) > UMBRAL_DESVIO_M ? fuera.current + 1 : 0
    if (fuera.current >= 2) { fuera.current = 0; void revisar() }
  }, [revisar])

  useEffect(() => {
    if (!ruta) return
    const t = setInterval(() => void revisar(), REVISION_RESPALDO_MS)
    return () => clearInterval(t)
  }, [ruta, revisar])

  useEffect(() => () => clearTimeout(timer.current), [])

  return { ruta, sinAlternativa, calculando, motivo, error, comprobadoEn, pos, conexion, iniciar, elegir, detener, revisarAhora: revisar, actualizarPosicion, descartarMotivo: () => setMotivo('') }
}
