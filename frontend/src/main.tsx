import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree'
import '@fontsource-variable/bricolage-grotesque'
import './index.css'
import App from './App.tsx'
import { escucharInstalacion } from './hooks/useInstalar'

escucharInstalacion()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Permite abrir la aplicación sin internet (los números de emergencia viajan dentro del código)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Si ya había una versión instalada y llega una nueva, se recarga una vez para mostrarla
  const habia = !!navigator.serviceWorker.controller
  let recargado = false
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !recargado) { recargado = true; location.reload() } })
  // Una notificación tocada pide abrir su aviso cuando la ventana no pudo ir sola
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data as { tipo?: string; url?: string } | null
    if (d?.tipo === 'abrir' && d.url && new URL(d.url).origin === location.origin) location.assign(d.url)
  })
  // Al abrir la app, el contador del icono vuelve a cero
  const limpiarContador = () => { if (document.visibilityState === 'visible' && 'clearAppBadge' in navigator) void (navigator as Navigator & { clearAppBadge: () => Promise<void> }).clearAppBadge().catch(() => undefined) }
  document.addEventListener('visibilitychange', limpiarContador)
  limpiarContador()
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').then((r) => r.update()).catch(() => undefined) })
}
