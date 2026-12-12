import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listarOficiales, type Consulta, type RespuestaOficiales } from '../services/oficiales'

const CLAVE = 'vigia:oficiales:ultimo:'

const clave = (c: Consulta) => JSON.stringify([c.alcance, c.vista, c.punto ? 'p' : c.ubigeo ?? '-', c.inst ?? [], c.fenomeno ?? [], c.nivelMin ?? 0])

/**
 * Boletines oficiales de la consulta. Se renuevan cada 5 minutos.
 * Si la consulta falla, se muestra lo último que se obtuvo (guardado en este dispositivo) con su antigüedad.
 * Del lugar solo se guarda el resultado, no las coordenadas.
 */
export function useOficiales(c: Consulta, activa: boolean) {
  const k = useMemo(() => clave(c), [c])
  const q = useQuery({
    queryKey: ['oficiales', k, c.punto ? Math.round(c.punto.lat * 1000) : null, c.punto ? Math.round(c.punto.lon * 1000) : null],
    queryFn: ({ signal }) => listarOficiales(c, signal),
    enabled: activa,
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
  useEffect(() => { if (q.data && !q.isPlaceholderData) { try { localStorage.setItem(CLAVE + k, JSON.stringify(q.data)) } catch { /* sin espacio */ } } }, [q.data, q.isPlaceholderData, k])
  const [guardado, setGuardado] = useState<RespuestaOficiales | null>(null)
  useEffect(() => {
    try { const g = localStorage.getItem(CLAVE + k); setGuardado(g ? (JSON.parse(g) as RespuestaOficiales) : null) } catch { setGuardado(null) }
  }, [k, q.isError])
  const desdeGuardado = q.isError && !q.data && !!guardado
  return { ...q, datos: q.data ?? (q.isError ? guardado : null) ?? undefined, desdeGuardado }
}
