import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeNivel } from '../components/ui/BadgeNivel'
import { BoletinesOficiales } from '../components/oficiales/BoletinesOficiales'
import { COORDS_UBIGEO, RADIO_ZONA_KM } from '../data/ubicaciones'
import { useBoletines, useReportes, useRestricciones } from '../hooks/useDatos'
import { distanciaM } from '../services/ruta'
import { infoGrado, infoTipo } from '../types/reporte'
import { I } from '../ui/iconos'
import { formatearFechaLima, tiempoTranscurrido } from '../utils/fecha'

type Pos = { lat: number; lon: number }
const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('es-PE', { maximumFractionDigits: 1 })} km`)

function Estado({ q, vacio, cargando }: { q: { isLoading: boolean; isError: boolean; refetch: () => unknown }; vacio?: string; cargando?: boolean }) {
  if (q.isLoading || cargando) return <div className="space-y-2" aria-busy="true" aria-label="Cargando"><div className="esqueleto h-16 w-full" /><div className="esqueleto h-16 w-full" /></div>
  if (q.isError) return <div role="alert" className="tarjeta p-4"><p className="font-bold">No pudimos consultar esta información.</p><button className="btn btn-ruta mt-2" onClick={() => void q.refetch()}><I.actualizar size={16} aria-hidden />Reintentar</button></div>
  return vacio ? <p className="tarjeta p-4 text-sm text-apagado">{vacio}</p> : null
}

/** Lista de alertas: boletines oficiales, restricciones y reportes. Con tu ubicación, se ordenan por cercanía. */
export function Alertas() {
  const boletines = useBoletines()
  const reportes = useReportes()
  const restricciones = useRestricciones()
  const [pos, setPos] = useState<Pos | null>(null)
  const [fallo, setFallo] = useState(false)
  const [buscando, setBuscando] = useState(false)

  const ubicar = () => {
    setBuscando(true); setFallo(false)
    navigator.geolocation?.getCurrentPosition(
      (g) => { setPos({ lat: g.coords.latitude, lon: g.coords.longitude }); setBuscando(false) },
      () => { setFallo(true); setBuscando(false) },
      { enableHighAccuracy: true, timeout: 12_000 },
    ) ?? (setFallo(true), setBuscando(false))
  }

  const bol = useMemo(() => {
    const vig = (boletines.data?.boletines ?? []).filter((b) => (b.estado === 'aprobado' || b.estado === 'enviado') && new Date(b.finVigencia) > new Date())
    const conDist = vig.map((b) => { const u = COORDS_UBIGEO[b.ubigeo]; return { b, km: pos && u ? distanciaM(pos, u) / 1000 : null } })
    return pos ? conDist.filter((x) => x.km !== null && x.km <= RADIO_ZONA_KM).sort((a, c) => (a.km ?? 0) - (c.km ?? 0)) : conDist
  }, [boletines.data, pos])

  const reps = useMemo(() => {
    const l = (reportes.data?.reportes ?? []).map((r) => ({ r, d: pos ? distanciaM(pos, r) : null }))
    return l.sort((a, c) => (pos ? (a.d ?? 0) - (c.d ?? 0) : new Date(c.r.creadoEn).getTime() - new Date(a.r.creadoEn).getTime()))
  }, [reportes.data, pos])

  return (
    <div className="space-y-6 px-4 py-6">
      <div>
        <h1 className="titulo text-2xl font-extrabold">Alertas</h1>
        <p className="text-sm text-apagado">Avisos de instituciones del Estado, boletines de Vigía, restricciones y reportes de personas. Que no haya alertas no garantiza que no haya peligro.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {pos ? <><span className="chip border-ok bg-ok-suave text-ok"><I.ok size={12} aria-hidden />Ordenado por cercanía a ti</span><button className="text-sm font-bold underline" onClick={() => setPos(null)}>Ver todas</button></>
            : <button className="btn btn-ruta" disabled={buscando} onClick={ubicar}><I.ubicacion size={16} aria-hidden />{buscando ? 'Buscando…' : 'Ver las alertas cerca de mí'}</button>}
          {fallo && <span role="alert" className="text-xs font-semibold text-error">No pudimos usar tu ubicación.</span>}
        </div>
        {!pos && <p className="mt-1 text-[11px] text-apagado">Usamos tu ubicación solo en este dispositivo, para ordenar la lista. No se envía.</p>}
      </div>

      <BoletinesOficiales />

      <section aria-labelledby="t-bol" className="space-y-2">
        <h2 id="t-bol" className="titulo text-lg font-extrabold">Boletines de Vigía Clima</h2>
        <p className="text-xs text-apagado">Predicciones propias de Vigía Clima Perú, calculadas con pronósticos del modelo Open-Meteo. No son avisos oficiales.</p>
        <Estado q={boletines} cargando={false} vacio={bol.length === 0 && !boletines.isLoading && !boletines.isError ? (pos ? `No hay boletines vigentes a ${RADIO_ZONA_KM} km o menos de ti.` : 'No hay boletines vigentes ahora.') : undefined} />
        {bol.map(({ b, km: d }) => (
          <Link key={b.codigo} to={`/boletines/${b.codigo}`} className="tarjeta block p-4 hover:bg-fondo">
            <div className="flex items-start justify-between gap-2"><p className="titulo font-extrabold leading-tight">{b.titulo}</p><BadgeNivel nivel={b.nivel} tamaño="sm" /></div>
            <p className="mt-1 text-xs text-apagado">{d !== null ? `A ${Math.round(d)} km de ti · ` : ''}Vigente hasta {formatearFechaLima(b.finVigencia)} (hora de Lima)</p>
          </Link>
        ))}
        <Link to="/boletines" className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-ruta-oscuro">Ver todos los boletines<I.derecha size={16} aria-hidden /></Link>
      </section>

      <section aria-labelledby="t-res" className="space-y-2">
        <h2 id="t-res" className="titulo text-lg font-extrabold">Restricciones oficiales</h2>
        <Estado q={restricciones} vacio={restricciones.data && restricciones.data.restricciones.length === 0 ? 'No hay restricciones oficiales registradas ahora.' : undefined} />
        {restricciones.data?.restricciones.map((o) => (
          <div key={o.id} className="tarjeta flex items-center gap-3 p-4"><I.bloqueo size={22} className="shrink-0 text-peligro" aria-hidden /><div><p className="font-bold">Zona con restricción oficial</p><p className="text-xs text-apagado">Radio de {o.radioM} m{pos ? ` · a ${km(distanciaM(pos, o))} de ti` : ''}</p></div></div>
        ))}
      </section>

      <section aria-labelledby="t-rep" className="space-y-2">
        <h2 id="t-rep" className="titulo text-lg font-extrabold">Reportes de personas</h2>
        <Estado q={reportes} vacio={reps.length === 0 && !reportes.isLoading && !reportes.isError ? 'No hay reportes vigentes ahora.' : undefined} />
        {reps.map(({ r, d }) => {
          const t = infoTipo(r.tipo); const g = infoGrado(r.grado); const Icono = I[t.icono]; const verificado = r.verificado || r.perfil === 'autoridad'
          return (
            <article key={r.id} className="tarjeta flex items-center gap-3 p-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-4 bg-papel" style={{ borderColor: g.color, borderStyle: verificado ? 'solid' : 'dashed' }}><Icono size={20} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold leading-tight">{t.etiqueta}</p>
                <p className="text-xs text-apagado">Gravedad {r.grado} de 4 · {tiempoTranscurrido(r.creadoEn)}{d !== null ? ` · a ${km(d)}` : ''}</p>
              </div>
              <span className={`chip ${verificado ? 'border-ok bg-ok-suave text-ok' : 'border-grado-2 bg-aviso-suave'}`}>{verificado ? 'Verificado' : 'Sin verificar'}</span>
            </article>
          )
        })}
        <Link to="/?t=reportar" className="btn btn-ruta w-full"><I.mas size={16} aria-hidden />Reportar algo que veas</Link>
      </section>
    </div>
  )
}
