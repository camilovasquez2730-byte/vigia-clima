import { useEffect, useRef, useState } from 'react'
import { iconoNecesidad, NECESIDADES_UI, PELIGROS, TIPO_LEGIBLE, VERIFICACION_TEXTO } from '../data/necesidades'
import { buscarAyuda, type FiltrosAyuda, type Modo, type Necesidad, type Peligro, type RespuestaAyuda, type ResultadoAyuda } from '../services/ayuda'
import { I } from '../ui/iconos'
import { formatearFechaLima } from '../utils/fecha'

type Paso = 'necesidad' | 'filtros' | 'resultados'
interface Posicion { lat: number; lon: number }

interface Props {
  origen: Posicion | null
  /** De dónde sale el punto de partida: tu GPS o un lugar elegido a mano. */
  origenTipo: 'gps' | 'manual' | null
  /** Pide la ubicación del dispositivo. Devuelve null si la persona la rechaza o falla. */
  onUbicacion: () => Promise<Posicion | null>
  onElegirEnMapa: () => void
  esperandoMapa: boolean
  onResultados: (r: ResultadoAyuda[]) => void
  elegido: string | null
  onElegido: (id: string | null) => void
  onVerRecorrido: (r: ResultadoAyuda, modo: Modo) => void
  cargandoRecorrido: boolean
  errorRecorrido: string
}

const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('es-PE', { maximumFractionDigits: 1 })} km`)
const min = (s: number) => (s < 90 ? 'menos de 2 min' : `${Math.round(s / 60)} min`)

function Opcion({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" role="radio" aria-checked={activo} className="segmento" onClick={onClick}>{children}</button>
}

export function BuscarAyuda(p: Props) {
  const [paso, setPaso] = useState<Paso>('necesidad')
  const [necesidad, setNecesidad] = useState<Necesidad | null>(null)
  const [extras, setExtras] = useState<Necesidad[]>([])
  const [desplaza, setDesplaza] = useState<'a_pie' | 'vehiculo'>('vehiculo')
  const [sinEscaleras, setSinEscaleras] = useState(false)
  const [peligro, setPeligro] = useState<Peligro | undefined>()
  const [cambiarPeligro, setCambiarPeligro] = useState(false)
  const [atencion, setAtencion] = useState<'emergencia' | 'general'>('emergencia')
  const [suministro, setSuministro] = useState<'alimentos' | 'agua' | 'ambos'>('ambos')
  const [grupo, setGrupo] = useState(0)
  const [mascotas, setMascotas] = useState(false)
  const [radioKm, setRadioKm] = useState<number | undefined>()
  const [ubicando, setUbicando] = useState(false)
  const [falloUbicacion, setFalloUbicacion] = useState(false)

  const [datos, setDatos] = useState<RespuestaAyuda | null>(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const control = useRef<AbortController | null>(null)

  const modo: Modo = sinEscaleras && desplaza === 'a_pie' ? 'silla_ruedas' : desplaza
  const info = NECESIDADES_UI.find((x) => x.id === necesidad)

  async function usarUbicacion() {
    setUbicando(true); setFalloUbicacion(false)
    const r = await p.onUbicacion()
    setUbicando(false)
    if (!r) setFalloUbicacion(true)
  }

  async function buscar(radio?: number) {
    if (!necesidad || !p.origen) return
    control.current?.abort()
    control.current = new AbortController()
    setCargando(true); setError('')
    const f: FiltrosAyuda = {
      origen: p.origen, necesidad, extras: extras.filter((x) => x !== necesidad), modo, radioKm: radio ?? radioKm,
      accesible: sinEscaleras || undefined, peligro,
      ...(necesidad === 'atencion_medica' ? { atencion } : {}),
      ...(necesidad === 'alimentos_agua' ? { suministro } : {}),
      ...(necesidad === 'refugio' ? { grupo: grupo > 0 ? grupo : undefined, mascotas: mascotas || undefined } : {}),
    }
    try {
      const r = await buscarAyuda(f, control.current.signal)
      setDatos(r); setRadioKm(r.radioKm); p.onResultados(r.resultados); p.onElegido(null)
      setPaso('resultados')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message || 'No pudimos buscar ahora.')
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => () => { control.current?.abort(); p.onResultados([]) }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const alternar = (n: Necesidad) => setExtras((e) => (e.includes(n) ? e.filter((x) => x !== n) : [...e, n]))
  const listo = !!p.origen

  /* ─── Paso 1: qué necesitas ─── */
  if (paso === 'necesidad') {
    return (
      <div className="space-y-4">
        <h3 className="titulo text-xl font-extrabold leading-tight">¿Qué necesitas en este momento?</h3>
        <div className="grid gap-2" role="radiogroup" aria-label="Necesidad principal">
          {NECESIDADES_UI.map((n) => {
            const Icono = I[n.icono]
            const activo = necesidad === n.id
            return (
              <button key={n.id} role="radio" aria-checked={activo} onClick={() => { setNecesidad(n.id); setExtras((e) => e.filter((x) => x !== n.id)) }}
                className={`flex min-h-[72px] items-center gap-3 rounded-2xl border-2 p-3 text-left transition-colors ${activo ? 'border-ruta bg-ruta-suave' : 'border-linea bg-papel hover:bg-fondo'}`}>
                <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${activo ? 'bg-ruta text-white' : 'bg-fondo text-ruta-oscuro'}`}><Icono size={24} aria-hidden /></span>
                <span className="min-w-0"><span className="titulo block font-extrabold leading-tight">{n.titulo}</span><span className="block text-xs leading-snug text-apagado">{n.desc}</span></span>
                {activo && <I.ok size={20} className="ml-auto shrink-0 text-ruta" aria-hidden />}
              </button>
            )
          })}
        </div>

        {necesidad && (
          <fieldset>
            <legend className="mb-1 text-sm font-bold">¿Necesitas algo más? <span className="font-normal text-apagado">(opcional)</span></legend>
            <div className="flex flex-wrap gap-2">
              {NECESIDADES_UI.filter((n) => n.id !== necesidad).map((n) => (
                <button key={n.id} type="button" aria-pressed={extras.includes(n.id)} onClick={() => alternar(n.id)}
                  className={`chip min-h-9 px-3 ${extras.includes(n.id) ? 'border-ruta bg-ruta-suave text-ruta-oscuro' : ''}`}>
                  {extras.includes(n.id) && <I.ok size={12} aria-hidden />}{n.corto}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-apagado">Cada tipo de lugar se muestra por separado: un punto de reunión no se mezcla con un albergue.</p>
          </fieldset>
        )}
        <button className="btn btn-ruta w-full" disabled={!necesidad} onClick={() => setPaso('filtros')}>Continuar<I.derecha size={18} aria-hidden /></button>
      </div>
    )
  }

  /* ─── Paso 2: filtros útiles ─── */
  if (paso === 'filtros') {
    const sugerido = datos?.peligro.sugerido ?? null
    return (
      <div className="space-y-4">
        <button className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-ruta-oscuro" onClick={() => setPaso('necesidad')}><I.izquierda size={16} aria-hidden />Cambiar necesidad</button>
        <h3 className="titulo text-lg font-extrabold">{info?.titulo}</h3>

        <section aria-label="Punto de partida" className="space-y-2">
          <p className="text-sm font-bold">¿Desde dónde sales?</p>
          {p.origen ? (
            <div className="space-y-2 rounded-xl bg-ok-suave p-3 text-sm">
              <p className="flex items-center gap-2 font-bold"><I.ok size={18} className="text-ok" aria-hidden />{p.origenTipo === 'gps' ? 'Sales desde tu ubicación actual (GPS)' : 'Sales desde una ubicación elegida en el mapa'}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <button className="min-h-9 font-bold underline" disabled={ubicando} onClick={() => void usarUbicacion()}>{ubicando ? 'Buscando…' : 'Usar mi ubicación'}</button>
                <button className="min-h-9 font-bold underline" onClick={p.onElegirEnMapa}>Elegir otro lugar en el mapa</button>
              </div>
              {falloUbicacion && <p role="alert" className="text-xs font-semibold text-error">No pudimos usar tu ubicación. Elige un lugar en el mapa.</p>}
            </div>
          ) : (
            <>
              <p className="text-xs text-apagado">Usamos tu ubicación solo para calcular distancias y recorridos. El punto de partida se guarda 24 horas junto al recorrido, sin tu nombre.</p>
              <div className="grid grid-cols-2 gap-2">
                <button className="btn btn-ruta" disabled={ubicando} onClick={() => void usarUbicacion()}><I.ubicacion size={16} aria-hidden />{ubicando ? 'Buscando…' : 'Mi ubicación'}</button>
                <button className={`btn ${p.esperandoMapa ? 'border-ruta bg-ruta-suave' : ''}`} onClick={p.onElegirEnMapa}><I.mira size={16} aria-hidden />Elegir en el mapa</button>
              </div>
              {falloUbicacion && <p role="alert" className="text-xs font-semibold text-error">No pudimos usar tu ubicación. Toca el mapa para elegir dónde estás.</p>}
              
            </>
          )}
        </section>

        <section aria-label="Cómo te desplazas" className="space-y-2">
          <p className="text-sm font-bold">¿Cómo te desplazas?</p>
          <div className="segmentos" role="radiogroup" aria-label="Forma de desplazarte">
            <Opcion activo={desplaza === 'a_pie'} onClick={() => setDesplaza('a_pie')}><I.peatón size={16} aria-hidden />A pie</Opcion>
            <Opcion activo={desplaza === 'vehiculo'} onClick={() => setDesplaza('vehiculo')}><I.auto size={16} aria-hidden />En vehículo</Opcion>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#1565ff]" checked={sinEscaleras} onChange={(e) => setSinEscaleras(e.target.checked)} /><I.accesible size={18} aria-hidden />Necesito acceso sin escaleras o para silla de ruedas</label>
        </section>

        <section aria-label="Tipo de peligro" className="space-y-1">
          <p className="text-sm font-bold">Peligro actual</p>
          <div className="flex items-center gap-2 rounded-xl bg-fondo p-3 text-sm">
            <I.alerta size={18} className="shrink-0 text-grado-3" aria-hidden />
            <span className="min-w-0 flex-1">{peligro ? PELIGROS.find((x) => x.id === peligro)?.etiqueta : sugerido ? `${PELIGROS.find((x) => x.id === sugerido)?.etiqueta} (según reportes cercanos)` : 'Se tomará de los reportes cercanos al buscar'}</span>
            <button className="font-bold text-ruta-oscuro underline" onClick={() => setCambiarPeligro(!cambiarPeligro)}>Corregir</button>
          </div>
          {cambiarPeligro && (
            <div className="segmentos flex-wrap" role="radiogroup" aria-label="Elegir el peligro">
              {PELIGROS.map((x) => <Opcion key={x.id} activo={peligro === x.id} onClick={() => { setPeligro(x.id); setCambiarPeligro(false) }}>{x.etiqueta}</Opcion>)}
            </div>
          )}
        </section>

        {necesidad === 'atencion_medica' && (
          <section aria-label="Tipo de atención" className="space-y-1">
            <p className="text-sm font-bold">Tipo de atención</p>
            <div className="segmentos" role="radiogroup"><Opcion activo={atencion === 'emergencia'} onClick={() => setAtencion('emergencia')}>Emergencia</Opcion><Opcion activo={atencion === 'general'} onClick={() => setAtencion('general')}>Atención general</Opcion></div>
            <p className="text-[11px] text-apagado">Solo ubicamos lugares. No hacemos diagnósticos.</p>
          </section>
        )}
        {necesidad === 'alimentos_agua' && (
          <section aria-label="Qué necesitas recibir" className="space-y-1">
            <p className="text-sm font-bold">Qué necesitas</p>
            <div className="segmentos" role="radiogroup"><Opcion activo={suministro === 'alimentos'} onClick={() => setSuministro('alimentos')}>Alimentos</Opcion><Opcion activo={suministro === 'agua'} onClick={() => setSuministro('agua')}>Agua</Opcion><Opcion activo={suministro === 'ambos'} onClick={() => setSuministro('ambos')}>Ambos</Opcion></div>
          </section>
        )}
        {necesidad === 'refugio' && (
          <section aria-label="Datos del grupo" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-bold"><I.grupo size={18} aria-hidden />Personas en tu grupo <span className="font-normal text-apagado">(opcional)</span></p>
              <div className="flex items-center gap-1">
                <button className="btn !min-h-10 !w-10 !px-0" aria-label="Una persona menos" onClick={() => setGrupo(Math.max(0, grupo - 1))}><I.menos size={16} aria-hidden /></button>
                <span className="cifra w-8 text-center text-lg font-extrabold" aria-live="polite">{grupo || '—'}</span>
                <button className="btn !min-h-10 !w-10 !px-0" aria-label="Una persona más" onClick={() => setGrupo(Math.min(500, grupo + 1))}><I.mas size={16} aria-hidden /></button>
              </div>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#1565ff]" checked={mascotas} onChange={(e) => setMascotas(e.target.checked)} /><I.mascota size={18} aria-hidden />Voy con mascotas</label>
            <p className="text-[11px] text-apagado">Capacidad y mascotas solo se usan cuando el refugio las informa. Si no lo hace, te lo avisamos.</p>
          </section>
        )}

        {error && <p role="alert" className="text-sm font-semibold text-error">{error}</p>}
        <div className="sticky bottom-0 -mx-4 border-t border-linea bg-papel px-4 py-3">
          <button className="btn btn-ruta w-full" disabled={!listo || cargando} onClick={() => void buscar()}>{cargando ? 'Buscando…' : <>Buscar {info?.corto.toLowerCase()}<I.buscar size={18} aria-hidden /></>}</button>
          {!listo && <p className="mt-1 text-center text-xs text-apagado">Primero indica tu punto de partida.</p>}
        </div>
      </div>
    )
  }

  /* ─── Paso 3: resultados ─── */
  const res = datos
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-ruta-oscuro" onClick={() => setPaso('filtros')}><I.izquierda size={16} aria-hidden />Cambiar filtros</button>
        {cargando && <span className="chip" role="status"><I.actualizar size={12} className="animate-spin" aria-hidden />Actualizando</span>}
      </div>
      <p className="text-sm"><span className="font-bold">{info?.titulo}</span> · {modo === 'vehiculo' ? 'en vehículo' : modo === 'a_pie' ? 'a pie' : 'a pie, sin escaleras'} · hasta {res?.radioKm} km</p>

      {error && <div role="alert" className="rounded-xl bg-fondo p-3 text-sm"><p className="font-bold">No pudimos actualizar la búsqueda.</p><p className="text-apagado">{error}</p><button className="btn mt-2" onClick={() => void buscar()}><I.actualizar size={16} aria-hidden />Reintentar</button></div>}

      {res && res.resultados.length === 0 && (
        <div className="rounded-xl border border-linea bg-fondo p-4" role="status">
          <p className="titulo font-extrabold">No encontramos lugares que cumplan lo que pides.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-apagado">{res.limitantes.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      )}

      {res && res.resultados.length > 0 && res.limitantes.length > 0 && (
        <details className="rounded-xl bg-fondo p-3 text-xs text-apagado"><summary className="cursor-pointer font-bold text-tinta">Por qué no ves más lugares</summary><ul className="mt-1 list-disc space-y-1 pl-5">{res.limitantes.map((l) => <li key={l}>{l}</li>)}</ul></details>
      )}

      <ol className="space-y-3">
        {res?.resultados.map((r, i) => <Tarjeta key={r.id} r={r} n={i + 1} modo={res.modo} activo={p.elegido === r.id} onElegir={() => p.onElegido(r.id)} onVer={() => p.onVerRecorrido(r, res.modo)} ocupado={p.cargandoRecorrido} />)}
      </ol>
      {p.errorRecorrido && <p role="alert" className="text-sm font-semibold text-error">{p.errorRecorrido}</p>}

      {res?.puedeAmpliar && (
        <button className="btn w-full" disabled={cargando} onClick={() => void buscar(Math.min(80, (res.radioKm || 5) * 2))}><I.mas size={16} aria-hidden />Ampliar la búsqueda a {Math.min(80, (res.radioKm || 5) * 2)} km</button>
      )}
      <p className="text-[11px] text-apagado">Distancias y tiempos por calles reales con las alertas vigentes ({res ? formatearFechaLima(res.contexto.calculadoEn, 'HH:mm') : ''}). No confirmamos disponibilidad de cupos, camas, alimentos ni atención.</p>
    </div>
  )
}

function Tarjeta({ r, n, modo, activo, onElegir, onVer, ocupado }: { r: ResultadoAyuda; n: number; modo: Modo; activo: boolean; onElegir: () => void; onVer: () => void; ocupado: boolean }) {
  const Icono = I[iconoNecesidad(r.categoria)]
  const v = VERIFICACION_TEXTO[r.verificacion]
  return (
    <li>
      <article className={`rounded-2xl border-2 p-3 transition-colors ${activo ? 'border-ruta bg-ruta-suave/40' : 'border-linea bg-papel'}`} onClick={onElegir}>
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ruta-suave text-ruta-oscuro"><Icono size={20} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h4 className="titulo font-extrabold leading-tight">{n}. {r.nombre}</h4>
            <p className="text-xs text-apagado">{r.detalle ?? TIPO_LEGIBLE[r.tipo] ?? 'Punto de ayuda'}{r.atencion === 'emergencia' ? ' · con emergencia' : ''}</p>
          </div>
          <div className="shrink-0 text-right"><p className="cifra text-lg font-extrabold leading-none">{min(r.duracionS)}</p><p className="text-xs text-apagado">{km(r.distanciaM)}</p></div>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className={`chip ${v.clase}`}>{r.verificacion === 'oficial' && <I.verificado size={12} aria-hidden />}{v.etiqueta}</span>
          <span className="chip">{r.estado === 'abierto' ? 'Operativo' : 'Estado sin confirmar'}{r.verificadoEn ? ` · verificado ${formatearFechaLima(r.verificadoEn, 'HH:mm')}` : ''}</span>
          <span className="chip">{r.accesible === true ? <><I.accesible size={12} aria-hidden />Acceso sin escaleras</> : r.accesible === false ? 'Con escaleras' : 'Accesibilidad sin confirmar'}</span>
        </div>

        <p className="mt-2 text-xs"><span className="font-bold">Trayecto: </span>
          {r.trayecto ? (r.trayecto.cruzadas > 0 ? `cruza ${r.trayecto.cruzadas} ${r.trayecto.cruzadas === 1 ? 'zona reportada' : 'zonas reportadas'}.` : r.trayecto.alertasCerca > 0 ? `${r.trayecto.alertasCerca} ${r.trayecto.alertasCerca === 1 ? 'alerta cerca' : 'alertas cerca'}, sin cruzar ninguna.` : 'sin alertas registradas en el camino. Eso no garantiza que sea seguro.')
            : 'se revisa al abrir el recorrido.'}
          {modo !== 'vehiculo' ? ' Calculado para ir a pie.' : ''}
        </p>
        {r.avisos.map((a) => <p key={a} className="mt-1 text-xs text-apagado">{a}</p>)}
        {r.suministro.length > 0 && <p className="mt-1 text-xs">Entrega: {r.suministro.map((x) => (x === 'agua' ? 'agua' : 'alimentos')).join(' y ')}.</p>}
        {r.capacidad !== null && <p className="mt-1 text-xs">Capacidad informada: {r.capacidad} personas.</p>}
        <p className="mt-1 text-[11px] text-apagado">Fuente: {r.fuente}</p>

        <button className="btn btn-ruta mt-3 w-full" disabled={ocupado} onClick={(e) => { e.stopPropagation(); onVer() }}><I.navegar size={16} aria-hidden />{ocupado ? 'Calculando…' : 'Ver recorrido'}</button>
      </article>
    </li>
  )
}
