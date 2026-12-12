import type L from 'leaflet'

/** Funciones que leaflet-rotate agrega al mapa (la biblioteca no trae tipos). */
export interface MapaRotable { getBearing(): number; setBearing(grados: number): void }

export const rumboMapa = (m: L.Map | null): number => (m && typeof (m as unknown as MapaRotable).getBearing === 'function' ? (m as unknown as MapaRotable).getBearing() : 0)
export const alNorte = (m: L.Map | null) => { if (m && typeof (m as unknown as MapaRotable).setBearing === 'function') (m as unknown as MapaRotable).setBearing(0) }
