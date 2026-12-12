import { useSyncExternalStore } from 'react'

const suscribir = (f: () => void) => {
  window.addEventListener('online', f); window.addEventListener('offline', f)
  return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f) }
}

/** Si el dispositivo tiene conexión. Se actualiza solo cuando se pierde o vuelve. */
export const useEnLinea = () => useSyncExternalStore(suscribir, () => navigator.onLine, () => true)
