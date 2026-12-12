/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const pub = (f: string) => new URL(`../../public/${f}`, import.meta.url)
const manifiesto = JSON.parse(readFileSync(pub('manifest.webmanifest'), 'utf8'))
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const sw = readFileSync(pub('sw.js'), 'utf8')

describe('PWA instalable', () => {
  it('manifiesto con nombre, id, inicio, alcance y modo independiente', () => {
    expect(manifiesto).toMatchObject({ name: 'Vigía Clima Perú', short_name: 'Vigía Clima', id: '/', start_url: '/', scope: '/', display: 'standalone' })
  })
  it('iconos de 192 y 512, normales y maskable, y Apple de 180, todos presentes', () => {
    for (const [t, p] of [['192x192', 'any'], ['512x512', 'any'], ['192x192', 'maskable'], ['512x512', 'maskable']]) expect(manifiesto.icons.some((i: { sizes: string; purpose: string }) => i.sizes === t && i.purpose === p), `${t} ${p}`).toBe(true)
    for (const i of manifiesto.icons) expect(existsSync(pub(i.src.slice(1))), i.src).toBe(true)
    expect(html).toContain('rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"')
    expect(existsSync(pub('apple-touch-icon.png'))).toBe(true)
    expect(html).toContain('apple-mobile-web-app-capable')
  })
  it('el service worker muestra notificaciones, abre el aviso y mantiene el contador', () => {
    expect(sw).toMatch(/addEventListener\('push'/); expect(sw).toMatch(/notificationclick/); expect(sw).toMatch(/setAppBadge/); expect(sw).toMatch(/openWindow\(respaldo\)/)
  })
})

describe('rotación del mapa', () => {
  const base = readFileSync(new URL('../mapa/MapaBase.tsx', import.meta.url), 'utf8')
  it('usa la rotación nativa de leaflet-rotate, sin girar el contenedor con CSS', () => {
    expect(base).toMatch(/import 'leaflet-rotate'/); expect(base).toMatch(/touchRotate: true/)
    expect(base).not.toMatch(/style\.transform|rotate\(/)
  })
})

describe('navegador y nitidez', () => {
  it('reconoce los navegadores principales', async () => {
    const { navegador } = await import('../utils/plataforma')
    expect(navegador('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')).toBe('safari')
    expect(navegador('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1')).toBe('chrome')
    expect(navegador('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36')).toBe('samsung')
    expect(navegador('Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0')).toBe('firefox')
    expect(navegador('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('edge')
  })
  it('ninguna capa usa desenfoque CSS', () => {
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
    expect(css).not.toMatch(/filter:\s*blur|backdrop-filter/)
  })
})
