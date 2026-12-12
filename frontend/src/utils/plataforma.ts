/** iPhone o iPad (los iPad nuevos se presentan como Mac con pantalla táctil). */
export const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const esAndroid = () => /Android/i.test(navigator.userAgent)
export type Navegador = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'otro'
export function navegador(ua = navigator.userAgent): Navegador {
  if (/SamsungBrowser/i.test(ua)) return 'samsung'
  if (/EdgiOS|EdgA|Edg\//.test(ua)) return 'edge'
  if (/FxiOS|Firefox\//.test(ua)) return 'firefox'
  if (/CriOS|Chrome\//.test(ua)) return 'chrome'
  if (/Safari\//.test(ua)) return 'safari'
  return 'otro'
}
/** Safari de verdad (en iOS, Chrome y otros usan su motor pero no permiten instalar desde ellos en versiones antiguas). */
export const esSafariIOS = () => esIOS() && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent)
/** La app se abrió desde su icono, sin las barras del navegador. */
export const esStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
