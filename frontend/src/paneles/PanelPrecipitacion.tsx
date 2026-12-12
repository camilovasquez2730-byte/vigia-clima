import type { UseQueryResult } from '@tanstack/react-query'
import { CLASES, CORTES, indiceAhora, rangosLeyenda, UNIDAD, type PeriodoLluvia } from '../lluvia/modelo'
import { ErrorApi } from '../services/http'
import { num, probabilidadMaxima, valorCelda, type ClimaPuntoApi, type RejillaApi } from '../services/clima'
import { I } from '../ui/iconos'
import { formatearFechaLima } from '../utils/fecha'

const hora = (t: number, patron = 'HH:mm') => formatearFechaLima(new Date(t * 1000).toISOString(), patron)

function Antiguedad({ consultadoEn, edadMin, estado, actualizando, onReintentar }: { consultadoEn: string; edadMin: number; estado: 'vigente' | 'desactualizado'; actualizando: boolean; onReintentar: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-apagado">
      <span>Actualizado a las {formatearFechaLima(consultadoEn, 'HH:mm')} (hora de Lima){edadMin >= 2 ? `, hace ${edadMin >= 120 ? `${Math.round(edadMin / 60)} h` : `${edadMin} min`}` : ''}.</span>
      {actualizando && <span className="chip" role="status"><I.actualizar size={12} className="animate-spin" aria-hidden />Actualizando</span>}
      {estado === 'desactualizado' && !actualizando && (
        <button className="chip border-grado-2 bg-aviso-suave" onClick={onReintentar}><I.alerta size={12} aria-hidden />Última actualización disponible, con {edadMin >= 120 ? `${Math.round(edadMin / 60)} h` : `${edadMin} min`}. Actualizar</button>
      )}
    </div>
  )
}

/** Tarjeta de un punto: temperatura como valor principal, sensación térmica como dato secundario. */
export function ClimaTarjeta({ q, lugar, periodo, hora: h }: { q: UseQueryResult<ClimaPuntoApi>; lugar: string; periodo: PeriodoLluvia; hora: number }) {
  const c = q.data
  // Mientras llega el clima del punto nuevo no se muestra el del punto anterior
  if (q.isLoading || (q.isPlaceholderData && q.isFetching)) {
    return <div className="tarjeta space-y-3 p-4" aria-busy="true" aria-label="Consultando el clima"><div className="esqueleto h-5 w-40" /><div className="esqueleto h-14 w-28" /><div className="esqueleto h-4 w-48" /><div className="esqueleto h-16 w-full" /></div>
  }
  if (!c) {
    return (
      <div className="tarjeta space-y-3 p-4" role="alert">
        <p className="font-bold">No pudimos consultar esta ubicación.</p>
        <p className="text-sm text-apagado">{q.error instanceof ErrorApi ? q.error.message : 'Revisa tu conexión e intenta de nuevo.'}</p>
        <button className="btn btn-ruta" onClick={() => void q.refetch()}><I.actualizar size={16} aria-hidden />Reintentar</button>
      </div>
    )
  }
  const r = c.resumen
  const desde = c.horas.inicio
  const ver = periodo === 'hora' ? Math.min(h, c.horas.mm.length - 1) : null
  const mmValor = periodo === 'hora' ? c.horas.mm[ver!] : valorCelda(c.horas.mm, 0, periodo, 0)
  const probValor = periodo === 'hora' ? c.horas.prob[ver!] : probabilidadMaxima(c.horas.prob, 0, periodo, 0)
  const etiquetaPeriodo = periodo === 'hora' ? hora(desde + (ver ?? 0) * 3600, 'EEE d, HH:mm') : `próximas ${periodo} h`
  const maxBarra = Math.max(1, ...c.horas.mm.slice(0, 24).map((v) => v ?? 0))

  return (
    <article className="tarjeta space-y-3 p-4" aria-label={`Clima en ${lugar}`}>
      <header>
        <p className="titulo text-base font-extrabold leading-tight">{lugar}</p>
        <p className="text-xs text-apagado">Punto del modelo a {num(c.puntoModelo.lat, 2)}, {num(c.puntoModelo.lon, 2)}</p>
      </header>

      <div className="flex items-end gap-4">
        <div>
          <p className="cifra text-5xl font-extrabold leading-none">{r.ahora?.temp != null ? num(r.ahora.temp, 1) : '—'}<span className="text-2xl">°C</span></p>
          <p className="mt-1 text-xs font-bold uppercase tracking-wide text-apagado">Temperatura ahora</p>
        </div>
        <div className="pb-1">
          {r.ahora?.sens != null
            ? <p className="text-sm"><span className="font-bold">Sensación térmica</span> <span className="cifra text-lg font-extrabold">{num(r.ahora.sens, 1)}°C</span></p>
            : <p className="max-w-[16ch] text-xs text-apagado">El proveedor no informa la sensación térmica para esta hora.</p>}
          {r.hoy && r.hoy.max != null && r.hoy.min != null
            ? <p className="text-sm text-apagado">Hoy: máxima {num(r.hoy.max, 1)}°C · mínima {num(r.hoy.min, 1)}°C</p>
            : <p className="text-xs text-apagado">Máxima y mínima de hoy no disponibles.</p>}
        </div>
      </div>

      <div className="rounded-xl bg-fondo p-3">
        <p className="text-xs font-bold uppercase tracking-wide text-apagado">Lluvia prevista · {etiquetaPeriodo}</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <p><span className="cifra text-2xl font-extrabold">{mmValor != null ? num(mmValor, 1) : '—'}</span> <span className="text-sm font-bold">{periodo === 'hora' ? 'mm/h' : 'mm'}</span></p>
          <p><span className="cifra text-2xl font-extrabold">{probValor != null ? num(probValor, 0) : '—'}</span> <span className="text-sm font-bold">%</span> <span className="text-xs text-apagado">{periodo === 'hora' ? 'probabilidad en esa hora' : 'máxima probabilidad horaria'}</span></p>
        </div>
        {mmValor == null && <p className="mt-1 text-xs text-apagado">{periodo === 'hora' ? 'Falta este dato para esa hora.' : 'Falta al menos una hora del período, por eso no se calcula el total.'}</p>}
        {periodo !== 'hora' && probValor != null && <p className="mt-1 text-xs text-apagado">Es la hora con más probabilidad dentro de {etiquetaPeriodo}. No es la probabilidad de todo el período ni se suma.</p>}
      </div>

      <figure>
        <figcaption className="mb-1 text-xs font-bold text-apagado">Lluvia por hora, próximas 24 h (mm/h)</figcaption>
        <svg viewBox="0 0 240 56" className="h-14 w-full" role="img" aria-label={`Lluvia por hora. Máximo ${num(maxBarra, 1)} mm por hora.`}>
          {c.horas.mm.slice(0, 24).map((v, i) => (
            <rect key={i} x={i * 10 + 1} width={8} rx={2} y={v == null ? 52 : 52 - Math.max(1, (v / maxBarra) * 48)} height={v == null ? 0 : Math.max(1, (v / maxBarra) * 48)} style={{ fill: i === ver ? 'var(--color-barra-activa)' : 'var(--color-barra)' }} />
          ))}
          <line x1="0" x2="240" y1="53" y2="53" style={{ stroke: 'var(--color-linea)' }} />
        </svg>
        <div className="flex justify-between text-[10px] text-apagado"><span>{hora(desde)}</span><span>{hora(desde + 12 * 3600)}</span><span>{hora(desde + 23 * 3600)}</span></div>
      </figure>

      <Antiguedad consultadoEn={c.consultadoEn} edadMin={c.edadMin} estado={c.estado} actualizando={q.isFetching} onReintentar={() => void q.refetch()} />
      <p className="text-[11px] text-apagado">Pronóstico de modelo (Open-Meteo), no una medición. Representa una zona de 11 a 25 km, no una calle.</p>
    </article>
  )
}

interface Props {
  periodo: PeriodoLluvia
  onPeriodo: (p: PeriodoLluvia) => void
  hora: number
  onHora: (h: number) => void
  visible: boolean
  onVisible: (v: boolean) => void
  opacidad: number
  onOpacidad: (o: number) => void
  reproduciendo: boolean
  onReproducir: (v: boolean) => void
  rejilla: UseQueryResult<RejillaApi>
  clima: UseQueryResult<ClimaPuntoApi>
  seleccion: { lat: number; lon: number; nombre?: string } | null
  onMiUbicacion: () => void
}

export function PanelPrecipitacion(p: Props) {
  const r = p.rejilla.data
  const base = r ? r.inicio + indiceAhora(r) * 3600 : 0
  const horas = r ? Math.min(72, r.horas - indiceAhora(r)) : 72
  const hay = !!r && p.visible

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button role="switch" aria-checked={p.visible} onClick={() => p.onVisible(!p.visible)} className={`btn !min-h-10 !px-3 ${p.visible ? '!border-ruta !bg-ruta-suave !text-ruta-oscuro' : ''}`}>
          {p.visible ? <I.ver size={16} aria-hidden /> : <I.ocultar size={16} aria-hidden />}{p.visible ? 'Precipitación visible' : 'Precipitación oculta'}
        </button>
        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-bold text-apagado">
          <span className="shrink-0">Opacidad</span>
          <input type="range" min={20} max={100} step={5} value={Math.round(p.opacidad * 100)} onChange={(e) => p.onOpacidad(Number(e.target.value) / 100)} disabled={!p.visible} className="w-full accent-[#1565ff]" aria-label="Opacidad de la capa de precipitación" aria-valuetext={`${Math.round(p.opacidad * 100)} por ciento`} />
        </label>
      </div>

      <div className="segmentos" role="radiogroup" aria-label="Qué mostrar">
        {([['hora', 'Por hora'], ['24', '24 h'], ['48', '48 h'], ['72', '72 h']] as const).map(([v, t]) => (
          <button key={v} role="radio" aria-checked={p.periodo === v} className="segmento" onClick={() => { p.onPeriodo(v); if (v !== 'hora') p.onReproducir(false) }}>{t}</button>
        ))}
      </div>

      {p.periodo === 'hora' ? (
        <div>
          <div className="mb-1 flex items-center gap-2">
            <button className="btn !min-h-10 !w-10 !px-0" aria-label={p.reproduciendo ? 'Pausar la animación' : 'Reproducir la animación de las próximas horas'} aria-pressed={p.reproduciendo} onClick={() => p.onReproducir(!p.reproduciendo)} disabled={!hay}>
              {p.reproduciendo ? <I.pausa size={18} aria-hidden /> : <I.reproducir size={18} aria-hidden />}
            </button>
            <label htmlFor="hora-slider" className="flex min-w-0 flex-1 items-center justify-between text-sm font-bold">
              <span>Hora</span><span className="cifra text-ruta-oscuro">{r ? hora(base + p.hora * 3600, 'EEE d MMM, HH:mm') : '—'}</span>
            </label>
          </div>
          <input id="hora-slider" type="range" min={0} max={Math.max(0, horas - 1)} step={1} value={Math.min(p.hora, Math.max(0, horas - 1))} onChange={(e) => { p.onReproducir(false); p.onHora(Number(e.target.value)) }} className="w-full accent-[#1565ff]" aria-valuetext={r ? hora(base + p.hora * 3600, "EEEE d 'a las' HH:mm") : undefined} />
          <div className="flex justify-between text-[11px] text-apagado"><span>Ahora</span><span>+{Math.max(0, horas - 1)} h</span></div>
        </div>
      ) : (
        <p className="text-sm text-apagado">Lluvia acumulada desde las {r ? hora(base, 'HH:mm') : '—'} hasta {p.periodo} horas después.</p>
      )}

      <section aria-label="Leyenda de precipitación">
        <p className="mb-1.5 flex items-center justify-between text-xs font-bold uppercase tracking-wide text-apagado"><span>Precipitación prevista</span><span>{UNIDAD[p.periodo]}</span></p>
        <div className="h-3 w-full rounded-full" style={{ background: 'linear-gradient(90deg, rgba(125,211,252,.15), #7dd3fc 18%, #3f5de8 36%, #facc15 54%, #f97316 74%, #dc2626 94%)' }} aria-hidden />
        <ul className="mt-2 space-y-1">
          {rangosLeyenda(p.periodo).map(({ clase, rango }, i) => (
            <li key={clase.id} className="flex items-center gap-2 text-xs">
              <span className="h-4 w-4 shrink-0 rounded-full border border-linea" style={{ background: i === 0 ? 'repeating-linear-gradient(45deg,#fff,#fff 3px,#e5e9f0 3px,#e5e9f0 6px)' : clase.color }} aria-hidden />
              <span className="w-28 shrink-0 font-bold">{clase.nombre}</span>
              <span className="text-apagado">{rango} {p.periodo === 'hora' ? 'mm/h' : 'mm'}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-apagado">Cortes de referencia{p.periodo === 'hora' ? ' (ligera hasta 2,5 y moderada hasta 7,5 mm/h, la clasificación horaria habitual)' : ''}. No son umbrales oficiales de SENAMHI.</p>
      </section>

      <section aria-label="Fuente de los datos" className="rounded-xl bg-fondo p-3 text-xs">
        <p className="flex flex-wrap items-center gap-1.5 font-bold"><span className="chip border-ruta bg-ruta-suave text-ruta-oscuro">Pronóstico</span>Modelo meteorológico (Open-Meteo)</p>
        <p className="mt-1 text-apagado">No hay datos observados (radar o estaciones) conectados. La superficie se calcula entre puntos del modelo cada {r ? String(r.paso).replace('.', ',') : '0,25'}° (unos 28 km), en el norte del Perú. Fuera de esa zona no se dibuja nada.</p>
        {r && <div className="mt-1.5"><Antiguedad consultadoEn={r.consultadoEn} edadMin={r.edadMin} estado={r.estado} actualizando={p.rejilla.isFetching} onReintentar={() => void p.rejilla.refetch()} /></div>}
      </section>

      {p.rejilla.isLoading && <div className="space-y-2" aria-busy="true" aria-label="Cargando la capa de precipitación"><div className="esqueleto h-4 w-3/4" /><div className="esqueleto h-4 w-1/2" /></div>}
      {p.rejilla.isError && !r && (
        <div className="rounded-xl border border-linea bg-fondo p-3" role="alert">
          <p className="text-sm font-bold">No pudimos consultar la precipitación prevista.</p>
          <button className="btn btn-ruta mt-2" onClick={() => void p.rejilla.refetch()}><I.actualizar size={16} aria-hidden />Reintentar</button>
        </div>
      )}

      {p.seleccion ? (
        <ClimaTarjeta q={p.clima} lugar={p.seleccion.nombre ?? 'Punto seleccionado'} periodo={p.periodo} hora={p.hora} />
      ) : (
        <div className="rounded-xl border border-dashed border-linea p-4 text-center">
          <p className="text-sm text-apagado">Toca un lugar del mapa para ver su temperatura, sensación térmica y lluvia prevista.</p>
          <button className="btn mt-2" onClick={p.onMiUbicacion}><I.ubicacion size={16} aria-hidden />Usar mi ubicación</button>
        </div>
      )}
      <p className="sr-only">Clases: {CLASES.map((c) => c.nombre).join(', ')}. Cortes en {UNIDAD[p.periodo]}: {CORTES[p.periodo].join(', ')}.</p>
    </div>
  )
}
