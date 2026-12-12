import { fetchAuthSession } from 'aws-amplify/auth'

const BASE = import.meta.env.VITE_API_URL ?? ''

async function llamar<T>(ruta: string, cuerpo: unknown): Promise<T> {
  const token = (await fetchAuthSession()).tokens?.idToken?.toString()
  const r = await fetch(`${BASE}${ruta}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(cuerpo) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `Error ${r.status}`)
  return j as T
}

export interface ResultadoFotos { subidas: number; errores: string[] }

/** Sube las fotos de un reporte ya creado: pide permiso, sube directo a S3 y el servidor las revisa. */
export async function subirFotos(reporteId: string, fotos: Blob[]): Promise<ResultadoFotos> {
  const { permisos } = await llamar<{ permisos: { clave: string; url: string; campos: Record<string, string> }[] }>(`/usuario/reportes/${reporteId}/fotos/solicitar`, { cantidad: fotos.length })
  const errores: string[] = []
  const claves: string[] = []
  await Promise.all(permisos.map(async (p, i) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(p.campos)) f.append(k, v)
    f.append('file', fotos[i]) // el archivo va siempre al final
    try {
      const r = await fetch(p.url, { method: 'POST', body: f })
      if (r.ok) claves.push(p.clave)
      else errores.push('Una foto no se pudo subir.')
    } catch {
      errores.push('Una foto no se pudo subir. Revisa tu conexión.')
    }
  }))
  if (claves.length === 0) return { subidas: 0, errores }
  const res = await llamar<{ aceptadas: number; rechazadas: { motivo: string }[] }>(`/usuario/reportes/${reporteId}/fotos/confirmar`, { claves })
  return { subidas: res.aceptadas, errores: [...errores, ...res.rechazadas.map((x) => x.motivo)] }
}

export async function direccionesDeFotos(reporteId: string): Promise<string[]> {
  const r = await fetch(`${BASE}/reportes/${reporteId}/fotos`)
  if (!r.ok) throw new Error('No se pudieron cargar las fotos.')
  return ((await r.json()) as { fotos: string[] }).fotos
}
