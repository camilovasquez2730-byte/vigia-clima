import { crearAlmacen, soltarCandado, tomarCandado } from '../oficiales/almacenAws.js'
import { ubigeoCargado } from '../oficiales/datosUbigeo.js'
import { listarSuscripciones, notificar, notificarReportes, type ConfigPush } from '../oficiales/push.js'
import { crearRed } from '../oficiales/red.js'
import { reportesDesdeUltimaRevision, rutasActivas } from '../oficiales/reportesNuevos.js'
import { sincronizar } from '../oficiales/sincronizar.js'

const TABLA = process.env.TABLA_OFICIALES!
const BUCKET = process.env.BUCKET_FOTOS!

/**
 * Ciclo programado (EventBridge Scheduler, cada 5 minutos por defecto): consulta las fuentes oficiales, guarda lo nuevo y
 * avisa a quien corresponde. También avisa de reportes de personas nuevos cerca de los lugares o del recorrido activo.
 * Funciona aunque nadie tenga la aplicación abierta. Si un ciclo anterior sigue corriendo, este se omite.
 */
export async function handler() {
  const ahora = new Date()
  if (!(await tomarCandado(TABLA, ahora, 270))) { console.log(JSON.stringify({ evento: 'oficiales_omitido', motivo: 'ciclo anterior en curso' })); return { omitido: true } }
  const mensajes: string[] = []
  const log = (m: string) => mensajes.push(m)
  try {
    const ubigeo = ubigeoCargado()
    const r = await sincronizar({ red: crearRed(), almacen: crearAlmacen(TABLA, BUCKET), ubigeo, ahora, log })
    const cfg: ConfigPush = {
      tabla: process.env.TABLA_SUSCRIPCIONES!, publica: process.env.VAPID_PUBLICA ?? '', parametroPrivada: process.env.VAPID_PARAMETRO ?? '',
      contacto: process.env.APP_URL ?? 'https://example.org', appUrl: process.env.APP_URL ?? '',
    }
    const subs = await listarSuscripciones(cfg.tabla)
    const p = await notificar(cfg, r.eventos, ahora, log, ubigeo, subs)
    let pr = { enviadas: 0, omitidas: 0, caducadas: 0 }, nuevos = 0
    try {
      const reportes = await reportesDesdeUltimaRevision(process.env.TABLA_REPORTES!, TABLA, ahora)
      nuevos = reportes.length
      if (reportes.length && subs.length) pr = await notificarReportes(cfg, reportes, ubigeo, await rutasActivas(process.env.TABLA_RUTAS!, subs, ahora), ahora, log, subs)
    } catch (e) { log(`reportes: ${(e as Error).message}`) }
    console.log(JSON.stringify({
      evento: 'oficiales_ciclo', semilla: r.semilla, eventos: r.eventos.map((e) => e.tipo), push: p, reportesNuevos: nuevos, pushReportes: pr, suscripciones: subs.length,
      fuentes: r.fuentes.map((f) => ({ id: f.id, registros: f.registros, errores: f.errores, error: f.ultimoError })), avisos: mensajes.slice(0, 20),
    }))
    return { fuentes: r.fuentes.map((f) => ({ id: f.id, ok: f.errores === 0 })), eventos: r.eventos.length, push: p, pushReportes: pr }
  } finally {
    await soltarCandado(TABLA)
  }
}
