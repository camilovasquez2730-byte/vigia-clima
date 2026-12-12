import type { Boletin, Destinatario } from './tipos.js'

export type ModoEnvio = 'prueba' | 'operativo'

const RANGO = { sin_datos: -1, bajo: 0, vigilancia: 1, peligro_alto: 2, peligro_muy_alto: 3 } as const

/** Escapa texto para HTML de correo y PDF. Evita inyección de contenido. */
export function escaparHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Destinatarios para un boletín: misma jurisdicción, nivel de interés,
 * correo verificado y suscripción activa.
 * - Modo prueba: solo destinatarios de prueba.
 * - Modo operativo: nunca destinatarios de prueba, y nunca boletines simulados.
 */
export function elegirDestinatarios(b: Boletin, lista: Destinatario[], modo: ModoEnvio): Destinatario[] {
  if (modo === 'operativo' && b.esSimulado) return []
  return lista.filter((d) => {
    if (!d.activo || !d.correoVerificado) return false
    if (modo === 'prueba' ? !d.esPrueba : d.esPrueba) return false
    if (!d.ubigeos.some((u) => b.ubigeo.startsWith(u))) return false
    // Recibe el nivel del boletín si lo pidió, o si su interés mínimo es menor o igual.
    return d.niveles.some((n) => RANGO[n] <= RANGO[b.nivel] && RANGO[n] >= RANGO.vigilancia)
  })
}

/** Clave que impide enviar dos veces la misma versión a la misma persona. */
export function claveEnvio(b: Boletin, d: Destinatario): string {
  return `${b.codigo}#v${b.version}#${d.correo.toLowerCase()}`
}

/** Filtra los envíos que todavía no se hicieron. `yaEnviadas` viene de DynamoDB. */
export function pendientes(b: Boletin, ds: Destinatario[], yaEnviadas: Set<string>): Destinatario[] {
  return ds.filter((d) => !yaEnviadas.has(claveEnvio(b, d)))
}

export function cuerpoCorreoHtml(b: Boletin, enlace: string): string {
  const e = escaparHtml
  const m = b.metricas
  const f = (v: number | null) => (v === null ? 'sin datos' : `${v} mm`)
  return `<h2>${e(b.titulo)}</h2>
<p><b>Código:</b> ${e(b.codigo)} (versión ${b.version})</p>
<p><b>Vigencia:</b> ${e(b.inicioVigencia)} a ${e(b.finVigencia)}</p>
<p><b>Nivel estimado:</b> ${e(b.nivel)}</p>
<p>${e(b.motivo)}</p>
<ul>
<li>Máxima probabilidad horaria (24 h): ${m.maxProbabilidadHorariaPct ?? 'sin datos'} %</li>
<li>Acumulado 24 h: ${f(m.acumulado_24h_mm)}</li>
<li>Acumulado 48 h: ${f(m.acumulado_48h_mm)}</li>
<li>Acumulado 72 h: ${f(m.acumulado_72h_mm)}</li>
</ul>
<h3>Recomendaciones</h3>
<ul>${b.recomendaciones.map((r) => `<li>${e(r)}</li>`).join('')}</ul>
<p>Fuentes: ${b.fuentes.map(e).join('; ')}</p>
<p><a href="${e(enlace)}">Ver detalle</a></p>
<p><small>Herramienta de apoyo al monitoreo. No reemplaza los avisos oficiales de SENAMHI.
"Aceptado por SES" no significa "entregado".</small></p>`
}
