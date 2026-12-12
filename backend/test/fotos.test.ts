import { describe, expect, it } from 'vitest'
import { claveFoto, claveValida, cupoDisponible, decidirModeracion, esJpeg, tamañoValido } from '../src/reportes/fotos.js'

const ID = '11111111-2222-3333-4444-555555555555'
const OTRO = '99999999-2222-3333-4444-555555555555'
const U = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

describe('claves de fotos', () => {
  it('acepta solo claves del mismo reporte', () => {
    expect(claveValida(ID, claveFoto(ID, U))).toBe(true)
    expect(claveValida(ID, claveFoto(OTRO, U))).toBe(false)
  })
  it('rechaza intentos de salir de la carpeta o claves raras', () => {
    expect(claveValida(ID, `reportes/${ID}/../${OTRO}/${U}.jpg`)).toBe(false)
    expect(claveValida(ID, `reportes/${ID}/${U}.png`)).toBe(false)
    expect(claveValida(ID, `otra/${ID}/${U}.jpg`)).toBe(false)
    expect(claveValida(ID, 42)).toBe(false)
  })
})

describe('contenido', () => {
  it('reconoce un JPEG por sus primeros bytes', () => {
    expect(esJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true)
    expect(esJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBe(false) // PNG
    expect(esJpeg(Uint8Array.from([0x3c, 0x68, 0x74, 0x6d]))).toBe(false) // texto HTML
    expect(esJpeg(Uint8Array.from([]))).toBe(false)
  })
  it('limita el tamaño', () => {
    expect(tamañoValido(500_000)).toBe(true)
    expect(tamañoValido(10)).toBe(false)
    expect(tamañoValido(4 * 1024 * 1024)).toBe(false)
    expect(tamañoValido(undefined)).toBe(false)
  })
  it('máximo 3 fotos por reporte', () => {
    expect(cupoDisponible(0)).toBe(3)
    expect(cupoDisponible(2)).toBe(1)
    expect(cupoDisponible(5)).toBe(0)
  })
})

describe('moderación', () => {
  it('rechaza contenido explícito o violento con buena confianza', () => {
    expect(decidirModeracion([{ Name: 'Explicit Nudity', ParentName: 'Explicit', Confidence: 92 }]).permitida).toBe(false)
    expect(decidirModeracion([{ Name: 'Graphic Violence', ParentName: 'Violence', Confidence: 80 }]).permitida).toBe(false)
  })
  it('ignora etiquetas dudosas y las de desastres', () => {
    expect(decidirModeracion([{ Name: 'Explicit Nudity', Confidence: 40 }]).permitida).toBe(true)
    expect(decidirModeracion([{ Name: 'Visually Disturbing', Confidence: 95 }]).permitida).toBe(true)
    expect(decidirModeracion([]).permitida).toBe(true)
  })
})
