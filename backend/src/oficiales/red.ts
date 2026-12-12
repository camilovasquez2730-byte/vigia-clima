import https from 'node:https'
import zlib from 'node:zlib'
import type { Red } from './sincronizar.js'

const AGENTE = 'VigiaClimaPeru/1.0 (consulta automatizada de publicaciones oficiales para alertas ciudadanas; solo lectura)'
const MAX_BYTES = 25 * 1024 * 1024

export interface Respuesta { status: number; contentType: string; cuerpo: Buffer }
export type Transporte = (url: string, aceptar: string, timeoutMs: number) => Promise<Respuesta>

/**
 * HTTP/1.1 con `node:https`. Se evita `fetch` porque algunos portales del Estado (por ejemplo INDECI) cortan
 * las conexiones HTTP/2 de Node con ERR_HTTP2_STREAM_ERROR; con HTTP/1.1 responden bien.
 */
export const transporteHttps: Transporte = (url, aceptar, timeoutMs) => {
  const pedir = (u: string, saltos: number): Promise<Respuesta> => new Promise((resolver, rechazar) => {
    const req = https.get(u, { headers: { 'user-agent': AGENTE, accept: aceptar, 'accept-language': 'es-PE,es;q=0.9', 'accept-encoding': 'gzip, deflate, br' }, timeout: timeoutMs }, (res) => {
      const st = res.statusCode ?? 0
      if (st >= 300 && st < 400 && res.headers.location && saltos < 5) { res.resume(); resolver(pedir(new URL(res.headers.location, u).href, saltos + 1)); return }
      const enc = String(res.headers['content-encoding'] ?? '')
      const flujo = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'deflate' ? res.pipe(zlib.createInflate()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res
      const partes: Buffer[] = []
      let total = 0
      flujo.on('data', (d: Buffer) => { total += d.length; if (total > MAX_BYTES) { req.destroy(new Error('respuesta demasiado grande')); return } partes.push(d) })
      flujo.on('end', () => resolver({ status: st, contentType: String(res.headers['content-type'] ?? ''), cuerpo: Buffer.concat(partes) }))
      flujo.on('error', rechazar)
    })
    req.on('error', rechazar)
    req.on('timeout', () => req.destroy(Object.assign(new Error('tiempo de espera agotado'), { code: 'ETIMEDOUT' })))
  })
  return pedir(url, 0)
}

export interface OpcionesRed { timeoutMs?: number; reintentos?: number; esperaBaseMs?: number; transporte?: Transporte }

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Lectura de fuentes oficiales con tiempo límite y reintentos con espera creciente (1 s, 2 s, 4 s).
 * Se reintenta en fallos de red, 429 y 5xx. Un 4xx no se reintenta: reintentarlo no lo arregla.
 */
export function crearRed(o: OpcionesRed = {}): Red {
  const timeoutMs = o.timeoutMs ?? 40_000
  const reintentos = o.reintentos ?? 3
  const base = o.esperaBaseMs ?? 1000
  const transporte = o.transporte ?? transporteHttps

  async function pedir(url: string, aceptar: string): Promise<Respuesta> {
    let ultimo: Error = new Error('sin intentos')
    const host = new URL(url).host
    for (let i = 0; i <= reintentos; i++) {
      try {
        const r = await transporte(url, aceptar, timeoutMs)
        if (r.status >= 200 && r.status < 300) return r
        ultimo = new Error(`HTTP ${r.status} en ${host}`)
        if (r.status !== 429 && r.status < 500) throw Object.assign(ultimo, { definitivo: true })
      } catch (e) {
        if ((e as { definitivo?: boolean }).definitivo) throw e
        ultimo = new Error(`${host}: ${(e as { code?: string }).code ?? (e as Error).message}`)
      }
      if (i < reintentos) await dormir(base * 2 ** i)
    }
    throw ultimo
  }

  const decodificar = (r: Respuesta) => {
    const cs = /charset=([\w-]+)/i.exec(r.contentType)?.[1]?.toLowerCase() ?? 'utf-8'
    try { return new TextDecoder(cs === 'iso-8859-1' ? 'windows-1252' : cs).decode(r.cuerpo) } catch { return new TextDecoder('utf-8').decode(r.cuerpo) }
  }

  return {
    async texto(url) { return decodificar(await pedir(url, 'text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.5')) },
    async json(url) { return JSON.parse(decodificar(await pedir(url, 'application/json,application/geo+json;q=0.9,*/*;q=0.5'))) },
  }
}
