/**
 * Puntos representativos del MVP. Cada punto describe una localidad,
 * NO todo el distrito. Los UBIGEO deben verificarse contra el listado oficial del INEI.
 */
export interface Ubicacion {
  ubigeo: string
  nombre: string
  lat: number
  lon: number
}

export const UBICACIONES: Ubicacion[] = [
  { ubigeo: '140101', nombre: 'Chiclayo', lat: -6.7714, lon: -79.8409 },
  { ubigeo: '140301', nombre: 'Lambayeque', lat: -6.7014, lon: -79.9069 },
  { ubigeo: '140201', nombre: 'Ferreñafe', lat: -6.6368, lon: -79.79 },
  { ubigeo: '200101', nombre: 'Piura', lat: -5.1945, lon: -80.6328 },
  { ubigeo: '200601', nombre: 'Sullana', lat: -4.9009, lon: -80.6854 },
  { ubigeo: '200701', nombre: 'Talara', lat: -4.5772, lon: -81.2718 },
  { ubigeo: '060101', nombre: 'Cajamarca', lat: -7.1639, lon: -78.5 },
  { ubigeo: '060901', nombre: 'Jaén', lat: -5.7069, lon: -78.8072 },
  { ubigeo: '060301', nombre: 'Chota', lat: -6.5597, lon: -78.6485 },
]
