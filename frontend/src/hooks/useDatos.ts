import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useAuth } from './useAuth'
import { boletinesPublicos, listarReportes } from '../services/api'
import { climaDe, rejilla } from '../services/clima'
import { espera, pedir, reintentar } from '../services/http'
import type { ObstaculoApi } from '../services/ruta'

const MIN = 60_000

/** Reportes vigentes. Se renuevan solos cada 30 s y el aviso en vivo los pide antes si hay un cambio. */
export function useReportes() {
  const { correo } = useAuth()
  return useQuery({
    queryKey: ['reportes', !!correo],
    queryFn: () => listarReportes(!!correo),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
    retry: reintentar, retryDelay: espera,
  })
}

export const useBoletines = () =>
  useQuery({ queryKey: ['boletines'], queryFn: boletinesPublicos, refetchInterval: MIN, placeholderData: keepPreviousData, retry: reintentar, retryDelay: espera })

export const useRestricciones = () =>
  useQuery({
    queryKey: ['restricciones'],
    queryFn: () => pedir<{ restricciones: ObstaculoApi[] }>('/restricciones'),
    refetchInterval: MIN, placeholderData: keepPreviousData, retry: reintentar, retryDelay: espera,
  })

/** Rejilla de precipitación: la renueva el servidor cada hora; aquí se pide cada 5 min. */
export const useRejilla = (activa: boolean) =>
  useQuery({
    queryKey: ['rejilla'], queryFn: rejilla, enabled: activa,
    staleTime: 5 * MIN, refetchInterval: 5 * MIN, placeholderData: keepPreviousData, retry: reintentar, retryDelay: espera,
  })

/**
 * Clima de un punto. Los puntos cercanos comparten consulta (celda de 0,1°), así que mover el mapa
 * un poco no genera solicitudes nuevas. Conserva el valor anterior mientras actualiza.
 */
export function useClima(punto: { lat: number; lon: number } | null) {
  const la = punto ? Math.round(punto.lat * 10) / 10 : null
  const lo = punto ? Math.round(punto.lon * 10) / 10 : null
  return useQuery({
    queryKey: ['clima', la, lo],
    queryFn: () => climaDe(punto!.lat, punto!.lon),
    enabled: !!punto,
    staleTime: 10 * MIN, refetchInterval: 10 * MIN, placeholderData: keepPreviousData, retry: reintentar, retryDelay: espera,
  })
}
