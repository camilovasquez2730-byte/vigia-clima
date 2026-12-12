import { createHash } from 'node:crypto'
import { normalizar } from '../soporte/logica.js'
import type { Fenomeno } from './tipos.js'

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ordm: 'º', deg: '°', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', iexcl: '¡', iquest: '¿' }

export function decodificar(t: string): string {
  return t
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-zA-Z]+);/g, (m, n: string) => ENTIDADES[n] ?? m)
}
export const sinEtiquetas = (h: string) => decodificar(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()

const MESES: Record<string, number> = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, setiembre: 9, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 }

/** Hora de Lima (UTC-5, sin horario de verano) a un instante ISO en UTC. */
export function limaAIso(a: number, mes: number, d: number, h = 0, mi = 0, s = 0): string {
  return new Date(Date.UTC(a, mes - 1, d, h + 5, mi, s)).toISOString()
}
/** "miércoles, 09 de diciembre de 2026 a las 00:00 horas" -> ISO UTC. */
export function fechaEnTexto(t: string): string | null {
  const m = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/(\d{1,2}) de ([a-z]+) de (\d{4})(?:.*?(\d{1,2}):(\d{2}))?/)
  if (!m || !MESES[m[2]]) return null
  return limaAIso(Number(m[3]), MESES[m[2]], Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0))
}
/** "2026-12-09" (día de Lima) -> ISO UTC al inicio o al final de ese día. */
export function diaLima(f: string, fin = false): string | null {
  const m = f.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return fin ? limaAIso(+m[1], +m[2], +m[3], 23, 59, 59) : limaAIso(+m[1], +m[2], +m[3])
}
/** "11-12-2026 (13:00 h)" -> ISO UTC. */
export function fechaDMA(t: string): string | null {
  const m = t.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s*\(?\s*(\d{1,2}):(\d{2}))?/)
  return m ? limaAIso(+m[3], +m[2], +m[1], +(m[4] ?? 0), +(m[5] ?? 0)) : null
}

export function fenomenoDe(texto: string): Fenomeno {
  const t = normalizar(texto)
  if (/sism|terremoto|tsunami/.test(t)) return 'sismo'
  if (/volcan/.test(t)) return 'volcan'
  if (/incendio|foco.* de calor/.test(t)) return 'incendio'
  if (/quebrada/.test(t)) return 'quebradas'
  if (/huaico|desliz|aluvion|derrumbe|movimiento en masa/.test(t)) return 'movimiento_masa'
  if (/caudal|nivel del rio|rio |hidrologic|inundacion|desborde/.test(t)) return 'rio_inundacion'
  if (/nevada|granizo|granizada/.test(t)) return 'nevada_granizo'
  if (/oleaje|marejada/.test(t)) return 'oleaje'
  if (/viento/.test(t)) return 'viento'
  if (/temperatura|helada|friaje|ola de calor/.test(t)) return 'temperatura'
  if (/precipitac|lluvia|llovizna|tormenta/.test(t)) return 'lluvia'
  if (/monitoreo de peligros|perspectivas/.test(t)) return 'general'
  return 'otro'
}

export const huellaDe = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 20)
