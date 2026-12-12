/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Se lee el archivo tal cual (no el CSS procesado) para comprobar los colores que se escribieron
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

/** Variables de un bloque del CSS: el @theme (claro) o el bloque del modo oscuro. */
function variables(inicio: string): Record<string, string> {
  const i = css.indexOf(inicio)
  const bloque = css.slice(i, css.indexOf('\n}', i))
  return Object.fromEntries([...bloque.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]))
}
const claro = variables('@theme {')
const oscuro = { ...claro, ...variables(':root[data-tema="oscuro"] {') }

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

const TEXTO: [string, string][] = [
  ['tinta', 'papel'], ['tinta', 'fondo'], ['apagado', 'papel'], ['apagado', 'fondo'], ['ruta-oscuro', 'papel'], ['ruta-oscuro', 'ruta-suave'],
  ['error', 'papel'], ['ok', 'papel'], ['ok', 'ok-suave'], ['error', 'peligro-suave'], ['peligro', 'papel'], ['peligro', 'peligro-suave'], ['grado-3', 'papel'],
]
const BOTON_BLANCO: [string, string][] = [['ruta', 'white'], ['ruta-hover', 'white'], ['grado-4', 'white'], ['toast', 'white']]

describe('modo oscuro: contraste de color (WCAG)', () => {
  it('define los mismos colores que el modo claro más los propios', () => {
    for (const k of Object.keys(claro)) expect(oscuro[k], k).toBeDefined()
  })
  it.each(TEXTO)('texto %s sobre %s llega a 4,5:1', (t, f) => {
    expect(contraste(oscuro[t], oscuro[f])).toBeGreaterThanOrEqual(4.5)
  })
  it.each(BOTON_BLANCO)('texto blanco sobre %s llega a 4,5:1 (3:1 en texto grande)', (f) => {
    const c = contraste('#ffffff', oscuro[f])
    expect(c).toBeGreaterThanOrEqual(4.5)
  })
  it('no usa negro puro en superficies', () => {
    for (const k of ['fondo', 'papel', 'toast']) expect(oscuro[k].toLowerCase()).not.toBe('#000000')
  })
  it('el azul institucional se mantiene', () => { expect(oscuro['ruta']).toBe(claro['ruta']) })
  it('el modo claro conserva sus valores', () => {
    expect(claro['fondo']).toBe('#f3f6fb'); expect(claro['papel']).toBe('#ffffff'); expect(claro['tinta']).toBe('#0f1b2d'); expect(claro['grado-4']).toBe('#c8261b')
  })
})

describe('el mapa no depende del tema de la interfaz', () => {
  const mapaBase = readFileSync(new URL('../mapa/MapaBase.tsx', import.meta.url), 'utf8')
  const pantalla = readFileSync(new URL('../pages/Mapa.tsx', import.meta.url), 'utf8')
  it('usa solo las teselas claras de OpenStreetMap', () => {
    expect(mapaBase).toContain('tile.openstreetmap.org')
    expect(mapaBase).not.toMatch(/dark|arcgisonline|cartocdn|oscuro/i)
  })
  it('la pantalla del mapa no pasa el tema al mapa', () => {
    expect(pantalla).not.toMatch(/useTema|oscuro=/)
  })
  it('el CSS no aplica filtros ni colores del tema al mapa', () => {
    expect(css).not.toMatch(/vg-teselas-oscuras|vg-nombres-oscuros|--color-mapa/)
    const reglasMapa = css.split('\n').filter((l) => /leaflet|vg-lluvia|vg-yo|vg-punto|vg-halo/.test(l))
    for (const l of reglasMapa) expect(l, l).not.toMatch(/filter:\s*(invert|brightness|contrast)|var\(--color-/)
  })
})
