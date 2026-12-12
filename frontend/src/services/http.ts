/**
 * Llamadas públicas a la API con tiempo límite. Una consulta nunca queda "Actualizando" para siempre:
 * a los 12 segundos se corta, se reintenta con espera creciente y, si sigue fallando, termina en error.
 */
const BASE = import.meta.env.VITE_API_URL ?? ''
export const LIMITE_MS = 12_000

export class ErrorApi extends Error {
  readonly estado: number
  constructor(mensaje: string, estado: number) {
    super(mensaje)
    this.estado = estado
  }
}

export async function pedir<T>(ruta: string, opciones: { cuerpo?: unknown; limiteMs?: number; señal?: AbortSignal } = {}): Promise<T> {
  const limite = AbortSignal.timeout(opciones.limiteMs ?? LIMITE_MS)
  const señal = opciones.señal ? AbortSignal.any([limite, opciones.señal]) : limite
  let r: Response
  try {
    r = await fetch(`${BASE}${ruta}`, {
      method: opciones.cuerpo === undefined ? 'GET' : 'POST',
      headers: opciones.cuerpo === undefined ? undefined : { 'content-type': 'application/json' },
      body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
      signal: señal,
    })
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new ErrorApi('La consulta tardó demasiado.', 0)
    if ((e as Error).name === 'AbortError') throw e
    throw new ErrorApi('No hay conexión con el servidor.', 0)
  }
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  if (!r.ok) throw new ErrorApi(j.error ?? 'No pudimos completar la consulta.', r.status)
  return j as T
}

/** Reintenta solo lo que puede mejorar: fallos de red y errores del servidor, no pedidos inválidos. */
export const reintentar = (n: number, e: Error) => n < 2 && !(e instanceof ErrorApi && e.estado >= 400 && e.estado < 500 && e.estado !== 429)
export const espera = (n: number) => Math.min(8000, 800 * 2 ** n)
