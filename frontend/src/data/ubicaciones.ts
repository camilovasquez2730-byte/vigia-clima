/** Punto representativo de cada localidad con boletines. No cubre todo el distrito. */
export const COORDS_UBIGEO: Record<string, { lat: number; lon: number; nombre: string }> = {
  '140101': { lat: -6.7714, lon: -79.8409, nombre: 'Chiclayo' },
  '140301': { lat: -6.7014, lon: -79.9069, nombre: 'Lambayeque' },
  '140201': { lat: -6.6368, lon: -79.79, nombre: 'Ferreñafe' },
  '200101': { lat: -5.1945, lon: -80.6328, nombre: 'Piura' },
  '200601': { lat: -4.9009, lon: -80.6854, nombre: 'Sullana' },
  '200701': { lat: -4.5772, lon: -81.2718, nombre: 'Talara' },
  '060101': { lat: -7.1639, lon: -78.5, nombre: 'Cajamarca' },
  '060901': { lat: -5.7069, lon: -78.8072, nombre: 'Jaén' },
  '060301': { lat: -6.5597, lon: -78.6485, nombre: 'Chota' },
}

/** Un boletín se considera "de tu zona" si su localidad está a esta distancia o menos. */
export const RADIO_ZONA_KM = 50
