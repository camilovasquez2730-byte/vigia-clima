import L from 'leaflet'

// leaflet-rotate se engancha a la instancia global de Leaflet: hay que publicarla antes de importarlo.
;(globalThis as unknown as { L: typeof L }).L = L
