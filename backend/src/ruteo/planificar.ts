import { circuloAAnillo, distanciaALineaM, distanciaM, type Punto } from './geo.js'
import { FRASE_MOTIVO, VERSION_REGLAS_RUTA, versionAlertas, type Obstaculo } from './obstaculos.js'
import type { FuenteRed, ModoViaje, Paso, ProveedorRutas, RutaCalculada } from './proveedor.js'

export type TipoPunto = 'hospital' | 'centro_salud' | 'punto_evacuacion' | 'refugio' | 'asistencia' | 'distribucion' | 'servicio'
export type Verificacion = 'oficial' | 'corroborada' | 'ciudadana'

export interface PuntoAtencion {
  id: string
  nombre: string
  tipo: TipoPunto
  lat: number
  lon: number
  /** "desconocido" = nadie confirmó si está operativo. No se presenta como abierto. */
  estado: 'abierto' | 'cerrado' | 'desconocido'
  fuente: string
  actualizadoEn?: string
  /** Quién respalda el dato. Los puntos importados de OpenStreetMap son "ciudadana". */
  verificacion?: Verificacion
  /** Hora de la última comprobación de que está operativo. Vacío si nunca se comprobó. */
  verificadoEn?: string
  /** true / false solo si hay dato; null o ausente = no se sabe. */
  accesible?: boolean | null
  capacidad?: number | null
  mascotas?: boolean | null
  suministro?: ('alimentos' | 'agua')[]
  atencion?: 'emergencia' | 'general' | null
  /** Peligros para los que el punto está designado: inundacion, huaico_deslizamiento, lluvia_intensa o todos. */
  peligros?: string[]
  servicios?: string[]
  detalle?: string
}

export interface AltPlan {
  geometria: Punto[]
  distanciaM: number
  duracionS: number
  pasos: Paso[]
  cruzados: Obstaculo[]
  /** Por qué existe esta opción y en qué se diferencia de la principal. */
  razon: string
}

export interface RutaPlan {
  destino: PuntoAtencion
  modo: ModoViaje
  /** Por qué se sugiere esta ruta. */
  razon: string
  alternativas: AltPlan[]
  geometria: Punto[]
  distanciaM: number
  duracionS: number
  pasos: Paso[]
  /** Obstáculos que se excluyeron del cálculo. */
  excluidos: string[]
  /** Obstáculos que la ruta cruza porque no había alternativa razonable (solo "evitar"). */
  cruzados: Obstaculo[]
  cercanos: Obstaculo[]
  advertencias: string[]
  /** Foto de las alertas conocidas al calcular: id -> huella. Sirve para detectar cambios. */
  conocidos: Record<string, string>
}

export interface Contexto {
  calculadoEn: string
  versionAlertas: string
  versionReglas: string
  fuenteRed: FuenteRed
}

export type Resultado =
  | { estado: 'ok'; ruta: RutaPlan; contexto: Contexto }
  | { estado: 'sin_alternativa'; motivo: string; bloqueosCercanos: Obstaculo[]; contexto: Contexto }

export interface EntradaPlan {
  origen: Punto
  puntos: PuntoAtencion[]
  obstaculos: Obstaculo[]
  proveedor: ProveedorRutas
  ahora: Date
  /** Destino que no se debe usar (por ejemplo, el que dejó de estar disponible). */
  descartarDestinoId?: string
  /** Destino al que ya se iba: se prefiere si sigue siendo válido. */
  preferirDestinoId?: string
  candidatos?: number
  modo?: ModoViaje
  /** Si se indica, solo se calcula hacia este destino. */
  destinoId?: string
  /** Pedir caminos alternativos al motor (cuesta una consulta más). */
  conAlternativas?: boolean
}

const MARGEN_DESTINO_M = 30
const FACTOR_DESVIO_ACEPTADO = 1.5
const HOLGURA_S = 300
const PENALIZACION_EXPOSICION_S = 900

export const huella = (o: Obstaculo) => `${o.severidad}|${o.radioM}|${o.confirman}|${o.sinVerificar ? 1 : 0}`

const cruza = (g: Punto[], o: Obstaculo) => distanciaALineaM(o, g) < o.radioM
const dentro = (p: Punto, o: Obstaculo, margen = 0) => distanciaM(p, o) < o.radioM + margen
const anillos = (os: Obstaculo[]) => os.map((o) => circuloAAnillo(o, o.radioM))

/**
 * Calcula una ruta con las alertas vigentes.
 * Nunca devuelve una ruta que cruce un bloqueo: si no existe, devuelve "sin_alternativa".
 */
export async function planificar(e: EntradaPlan): Promise<Resultado> {
  const fuenteRed = await e.proveedor.fuente()
  const contexto: Contexto = { calculadoEn: e.ahora.toISOString(), versionAlertas: versionAlertas(e.obstaculos), versionReglas: VERSION_REGLAS_RUTA, fuenteRed }

  const bloqueos = e.obstaculos.filter((o) => o.severidad === 'bloqueo')
  const evitar = e.obstaculos.filter((o) => o.severidad === 'evitar')
  // Si la persona ya está dentro de una zona, esa zona no puede excluirse: tiene que poder salir de ella.
  const origenEn = new Set(e.obstaculos.filter((o) => dentro(e.origen, o)).map((o) => o.id))

  const posibles = e.puntos
    .filter((p) => p.estado !== 'cerrado' && p.id !== e.descartarDestinoId)
    .filter((p) => !bloqueos.some((o) => dentro(p, o, MARGEN_DESTINO_M))) // el destino mismo no puede estar afectado
    .sort((a, b) => distanciaM(e.origen, a) - distanciaM(e.origen, b))
  const candidatos = e.destinoId ? posibles.filter((p) => p.id === e.destinoId) : posibles.slice(0, e.candidatos ?? 3)
  const opciones = { modo: e.modo ?? 'vehiculo' }
  if (e.preferirDestinoId) {
    const pref = posibles.find((p) => p.id === e.preferirDestinoId)
    if (pref && !candidatos.includes(pref)) candidatos.push(pref)
  }

  const sinBloqueosAfuera = (os: Obstaculo[], destino: Punto) => os.filter((o) => !origenEn.has(o.id) && !dentro(destino, o))

  const evaluados = await Promise.all(
    candidatos.map(async (destino): Promise<RutaPlan | null> => {
      const duros = sinBloqueosAfuera(bloqueos, destino)
      const blandos = sinBloqueosAfuera(evitar, destino)
      // 1) Solo bloqueos. 2) Si esa ruta cruza zonas "evitar", se intenta también esquivarlas.
      const conBloqueos = await e.proveedor.calcular(e.origen, destino, anillos(duros), opciones)
      if (!conBloqueos || bloqueos.some((o) => !origenEn.has(o.id) && cruza(conBloqueos.geometria, o))) return null
      let elegida: RutaCalculada = conBloqueos
      let excluidos = duros
      const expuestaA = blandos.filter((o) => cruza(conBloqueos.geometria, o))
      if (expuestaA.length > 0) {
        const esquivando = await e.proveedor.calcular(e.origen, destino, anillos([...duros, ...blandos]), opciones)
        const valida = esquivando && ![...bloqueos, ...evitar].some((o) => !origenEn.has(o.id) && !dentro(destino, o) && cruza(esquivando.geometria, o))
        if (valida && esquivando.duracionS <= conBloqueos.duracionS * FACTOR_DESVIO_ACEPTADO + HOLGURA_S) {
          elegida = esquivando
          excluidos = [...duros, ...blandos]
        }
      }
      const cruzados = evitar.filter((o) => cruza(elegida.geometria, o))
      const cercanos = e.obstaculos.filter((o) => distanciaALineaM(o, elegida.geometria) < o.radioM + 150)
      const advertencias: string[] = []
      if (cruzados.length) advertencias.push(`El recorrido cruza ${cruzados.length === 1 ? 'una zona reportada' : `${cruzados.length} zonas reportadas`} que no se pudo${cruzados.length === 1 ? '' : 'ieron'} esquivar. Avanza con precaución.`)
      if (cercanos.some((o) => o.sinVerificar)) advertencias.push('Hay reportes cercanos sin verificar. Pueden ser inexactos.')
      if (origenEn.size) advertencias.push('Estás dentro de una zona reportada. Sal de ella con precaución.')
      if (destino.estado === 'desconocido') advertencias.push('No hay confirmación de que este destino esté operativo. Si puedes, llama antes.')
      const razon = cruzados.length
        ? `Es el camino disponible: cruza ${cruzados.length === 1 ? 'una zona reportada' : `${cruzados.length} zonas reportadas`} y no hay un rodeo razonable.`
        : excluidos.length
          ? `Es la de menor tiempo entre las que evitan ${excluidos.length === 1 ? 'la alerta vigente cercana' : `las ${excluidos.length} alertas vigentes cercanas`}.`
          : 'Es la de menor tiempo según las alertas disponibles.'
      return {
        destino, modo: e.modo ?? 'vehiculo', razon, alternativas: [],
        geometria: elegida.geometria, distanciaM: elegida.distanciaM, duracionS: elegida.duracionS, pasos: elegida.pasos,
        excluidos: excluidos.map((o) => o.id), cruzados, cercanos, advertencias,
        conocidos: Object.fromEntries(e.obstaculos.map((o) => [o.id, huella(o)])),
      }
    }),
  )

  const validas = evaluados.filter((r): r is RutaPlan => r !== null)
  if (validas.length === 0) {
    const cerca = bloqueos.filter((o) => distanciaM(e.origen, o) < 10000).sort((a, b) => distanciaM(e.origen, a) - distanciaM(e.origen, b)).slice(0, 10)
    const motivo = candidatos.length === 0
      ? 'No hay un centro de atención o punto de evacuación disponible y sin restricciones cerca de ti.'
      : 'Con las restricciones vigentes no hay un recorrido transitable hacia los destinos cercanos. No se recomienda ningún recorrido.'
    return { estado: 'sin_alternativa', motivo, bloqueosCercanos: cerca, contexto }
  }

  const puntaje = (r: RutaPlan) => r.duracionS + r.cruzados.length * PENALIZACION_EXPOSICION_S - (r.destino.id === e.preferirDestinoId ? 300 : 0)
  validas.sort((a, b) => puntaje(a) - puntaje(b))
  const mejor = validas[0]

  // Caminos alternativos hacia el mismo destino. Solo se ofrecen los que no cruzan ningún bloqueo.
  if (e.conAlternativas && e.proveedor.calcularVarias) {
    try {
      const usados = e.obstaculos.filter((o) => mejor.excluidos.includes(o.id))
      const todas = await e.proveedor.calcularVarias(e.origen, mejor.destino, anillos(usados), opciones, 2)
      for (const alt of todas.slice(1)) {
        const parecida = Math.abs(alt.distanciaM - mejor.distanciaM) < mejor.distanciaM * 0.02 && Math.abs(alt.duracionS - mejor.duracionS) < mejor.duracionS * 0.02
        const cruzaBloqueo = bloqueos.some((o) => !origenEn.has(o.id) && !dentro(mejor.destino, o) && cruza(alt.geometria, o))
        if (parecida || cruzaBloqueo) continue
        const cruzados = evitar.filter((o) => cruza(alt.geometria, o))
        mejor.alternativas.push({ geometria: alt.geometria, distanciaM: alt.distanciaM, duracionS: alt.duracionS, pasos: alt.pasos, cruzados, razon: razonAlternativa(mejor, alt, cruzados.length) })
      }
    } catch (err) {
      console.error(JSON.stringify({ evento: 'fallo_alternativas', error: String(err) })) // sin alternativas, la principal sigue válida
    }
  }
  return { estado: 'ok', ruta: mejor, contexto }
}

function razonAlternativa(principal: RutaPlan, alt: RutaCalculada, cruzadas: number): string {
  const dMin = Math.round((alt.duracionS - principal.duracionS) / 60)
  const dKm = (alt.distanciaM - principal.distanciaM) / 1000
  const tiempo = dMin === 0 ? 'tarda lo mismo' : dMin > 0 ? `tarda ${dMin} min más` : `tarda ${-dMin} min menos`
  if (cruzadas < principal.cruzados.length) return `Cruza menos zonas reportadas (${cruzadas} frente a ${principal.cruzados.length}) y ${tiempo}.`
  if (cruzadas > principal.cruzados.length) return `Cruza más zonas reportadas (${cruzadas}) y ${tiempo}. Úsala solo si la principal no te sirve.`
  if (dKm < -0.05) return `Es ${Math.abs(dKm).toFixed(1)} km más corta, pero ${tiempo}.`
  return `Otro camino con las mismas alertas: ${tiempo}.`
}

/** ¿Las alertas actuales afectan una ruta ya calculada? Devuelve las que la afectan. */
export function afectaciones(ruta: Pick<RutaPlan, 'geometria' | 'conocidos' | 'destino'>, obstaculos: Obstaculo[]): Obstaculo[] {
  return obstaculos.filter((o) => {
    if (!cruza(ruta.geometria, o) && !(o.severidad === 'bloqueo' && dentro(ruta.destino, o, MARGEN_DESTINO_M))) return false
    if (o.severidad === 'bloqueo') return true // un bloqueo sobre la ruta siempre obliga a recalcular
    if (o.severidad === 'evitar') return ruta.conocidos[o.id] !== huella(o) // "evitar" nuevo o modificado
    return false
  })
}

export const textoMotivo = (os: Obstaculo[]) => {
  const o = os.find((x) => x.severidad === 'bloqueo') ?? os[0]
  return `Recorrido actualizado por ${FRASE_MOTIVO[o.tipo] ?? 'una alerta'} en el trayecto.`
}

export type Reevaluacion =
  | { cambio: 'sin_cambios'; versionAlertas: string }
  | { cambio: 'nueva'; motivo: string; resultado: Resultado }
  | { cambio: 'sin_alternativa'; motivo: string; resultado: Resultado }

export const UMBRAL_DESVIO_M = 60

export interface EntradaReevaluar extends Omit<EntradaPlan, 'origen' | 'descartarDestinoId' | 'preferirDestinoId'> {
  ruta: Pick<RutaPlan, 'geometria' | 'conocidos' | 'destino'>
  /** Posición actual de la persona, si se conoce. */
  posicion?: Punto
}

/** Decide si hay que recalcular y, si hace falta, recalcula. No recalcula si nada relevante cambió. */
export async function reevaluar(e: EntradaReevaluar): Promise<Reevaluacion> {
  const version = versionAlertas(e.obstaculos)
  const inicio = e.posicion ?? e.ruta.geometria[0]
  const destinoActual = e.puntos.find((p) => p.id === e.ruta.destino.id)
  const bloqueos = e.obstaculos.filter((o) => o.severidad === 'bloqueo')

  let motivo: string | null = null
  let descartar: string | undefined
  if (!destinoActual || destinoActual.estado === 'cerrado' || bloqueos.some((o) => dentro(e.ruta.destino, o, MARGEN_DESTINO_M))) {
    motivo = 'Recorrido actualizado: el destino dejó de estar disponible.'
    descartar = e.ruta.destino.id
  }
  const afectan = afectaciones(e.ruta, e.obstaculos)
  if (!motivo && afectan.length) motivo = textoMotivo(afectan)
  if (!motivo && e.posicion && distanciaALineaM(e.posicion, e.ruta.geometria) > UMBRAL_DESVIO_M) motivo = 'Recorrido actualizado: te desviaste del trayecto.'
  if (!motivo) return { cambio: 'sin_cambios', versionAlertas: version }

  const resultado = await planificar({ ...e, origen: inicio, descartarDestinoId: descartar, preferirDestinoId: descartar ? undefined : e.ruta.destino.id })
  if (resultado.estado === 'ok') return { cambio: 'nueva', motivo, resultado }
  return { cambio: 'sin_alternativa', motivo: `${motivo.replace(/\.$/, '')}. ${resultado.motivo}`, resultado }
}

/**
 * Calcula y, antes de entregar, comprueba que no apareció una alerta crítica mientras se procesaba.
 * Si apareció una que afecta la ruta, la recalcula una vez con la información más nueva.
 */
export async function planificarVerificado(
  e: Omit<EntradaPlan, 'obstaculos'>,
  cargar: () => Promise<Obstaculo[]>,
): Promise<Resultado> {
  const antes = await cargar()
  const r = await planificar({ ...e, obstaculos: antes })
  const despues = await cargar()
  if (versionAlertas(despues) === versionAlertas(antes)) return r
  if (r.estado === 'ok' && afectaciones(r.ruta, despues).length === 0) {
    return { ...r, contexto: { ...r.contexto, versionAlertas: versionAlertas(despues) } }
  }
  return planificar({ ...e, obstaculos: despues })
}
