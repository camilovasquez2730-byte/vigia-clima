import { useState } from 'react'
import type { EstadoConexion } from '../hooks/useEnVivo'
import { nombreObstaculo } from '../mapa/CapaRuta'
import { progreso, type RutaOk, type RutaSinAlternativa } from '../services/ruta'
import { I } from '../ui/iconos'
import { formatearFechaLima } from '../utils/fecha'

interface Props {
  ruta: RutaOk | null
  sinAlternativa: RutaSinAlternativa | null
  calculando: boolean
  motivo: string
  error: string
  comprobadoEn: string | null
  conexion: EstadoConexion
  pos: { lat: number; lon: number } | null
  alternativaVista: number | null
  onAlternativaVista: (i: number | null) => void
  onElegirAlternativa: (i: number) => void
  onCentrar: () => void
  onDescartarMotivo: () => void
  onDetener: () => void
  onRevisar: () => void
}

const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('es-PE', { maximumFractionDigits: 1 })} km`)
const min = (s: number) => (s < 90 ? '1 min' : `${Math.round(s / 60)} min`)

export function RutaActiva(p: Props) {
  const [alertas, setAlertas] = useState(false)
  const [detalle, setDetalle] = useState(false)
  const r = p.ruta
  const prog = r ? progreso(r, p.pos) : null
  const antiguedad = p.comprobadoEn ? Math.floor((Date.now() - new Date(p.comprobadoEn).getTime()) / 60000) : null
  const sinVivo = p.conexion !== 'conectado'

  return (
    <div className="space-y-3">
      {p.motivo && (
        <div className="flex items-start gap-2 rounded-xl bg-ruta-suave p-3 text-sm font-bold text-ruta-oscuro" role="status">
          <I.info size={18} className="mt-0.5 shrink-0" aria-hidden /><span className="flex-1">{p.motivo}</span>
          <button className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-papel/60" aria-label="Cerrar aviso" onClick={p.onDescartarMotivo}><I.cerrar size={16} aria-hidden /></button>
        </div>
      )}
      {sinVivo && (r || p.sinAlternativa) && (
        <div className="flex items-center gap-2 rounded-xl bg-fondo p-2.5 text-xs font-semibold" role="status">
          <I.sinRed size={16} className="shrink-0" aria-hidden />
          <span>Sin conexión en vivo. Las alertas pueden estar desactualizadas{antiguedad !== null ? ` (última comprobación hace ${antiguedad} min)` : ''}.</span>
          <button className="ml-auto font-bold underline" onClick={p.onRevisar}>Revisar</button>
        </div>
      )}

      {p.calculando && <div className="space-y-2" aria-busy="true" aria-label="Calculando el recorrido"><div className="esqueleto h-14 w-full" /><div className="esqueleto h-5 w-2/3" /><p className="text-sm text-apagado">Calculando con las alertas vigentes…</p></div>}
      {p.error && !p.calculando && <div role="alert" className="rounded-xl bg-fondo p-3 text-sm"><p className="font-bold text-error">{p.error}</p></div>}

      {p.sinAlternativa && (
        <div className="space-y-2 rounded-2xl border-2 border-grado-4 bg-peligro-suave p-3" role="alert">
          <p className="titulo flex items-center gap-2 font-extrabold text-peligro"><I.bloqueo size={20} aria-hidden />No hay un recorrido que podamos sugerir</p>
          <p className="text-sm">{p.sinAlternativa.motivo}</p>
          {p.sinAlternativa.bloqueosCercanos.length > 0 && (
            <ul className="list-disc pl-5 text-xs">{p.sinAlternativa.bloqueosCercanos.slice(0, 4).map((o) => <li key={o.id}>{nombreObstaculo(o)}{o.sinVerificar ? ' (sin verificar)' : ''}</li>)}</ul>
          )}
          <p className="text-xs text-apagado">No inventamos un camino. Contacta a las autoridades locales de emergencia.</p>
        </div>
      )}

      {r && prog && (
        <>
          <section aria-label="Próxima indicación" className="rounded-2xl bg-ruta p-3 text-white">
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/20"><I.flecha size={28} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-white/80">{prog.enRuta ? 'Próxima indicación' : 'Primera indicación'}</p>
                <p className="titulo font-extrabold leading-tight" aria-live="polite">{prog.siguiente?.instruccion ?? 'Sigue el recorrido hasta el destino.'}</p>
              </div>
            </div>
          </section>

          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0"><p className="text-xs font-bold text-apagado">Destino</p><p className="titulo truncate font-extrabold leading-tight">{r.destino.nombre}</p></div>
            <div className="shrink-0 text-right"><p className="cifra text-2xl font-extrabold leading-none">{min(prog.faltaS)}</p><p className="text-xs text-apagado">{km(prog.faltaM)}{prog.enRuta ? ' restantes' : ' en total'}</p></div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button className="btn" onClick={p.onCentrar}><I.ubicacion size={16} aria-hidden />Centrar mapa</button>
            <button className="btn" aria-expanded={alertas} onClick={() => setAlertas(!alertas)}><I.alerta size={16} aria-hidden />Revisar alertas{r.cercanos.length ? ` (${r.cercanos.length})` : ''}</button>
          </div>

          {alertas && (
            <div className="rounded-xl bg-fondo p-3 text-sm" aria-live="polite">
              {r.cercanos.length === 0 ? <p>No hay alertas registradas cerca de este recorrido. Eso no garantiza que sea seguro.</p> : (
                <ul className="space-y-1.5">{r.cercanos.map((o) => <li key={o.id} className="flex items-start gap-2"><I.alerta size={16} className="mt-0.5 shrink-0 text-grado-3" aria-hidden /><span>{nombreObstaculo(o)}, {o.severidad === 'bloqueo' ? 'tramo descartado' : o.severidad === 'evitar' ? 'se evita si se puede' : 'informativa'}{o.sinVerificar ? ' · sin verificar' : ''}</span></li>)}</ul>
              )}
            </div>
          )}

          {r.advertencias.map((a) => <p key={a} className="rounded-xl bg-aviso-suave p-2.5 text-xs font-semibold">{a}</p>)}

          <section aria-label="Opciones de recorrido" className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-apagado">Ruta sugerida según las alertas disponibles</p>
            <div role="radiogroup" aria-label="Elegir recorrido" className="space-y-2">
              <button role="radio" aria-checked={p.alternativaVista === null} onClick={() => p.onAlternativaVista(null)} className={`w-full rounded-xl border-2 p-3 text-left ${p.alternativaVista === null ? 'border-ruta bg-ruta-suave/50' : 'border-linea'}`}>
                <span className="flex flex-wrap items-center justify-between gap-x-2"><span className="font-extrabold">Recomendada</span><span className="cifra font-bold">{min(r.duracionS)} · {km(r.distanciaM)}</span></span>
                <span className="block text-xs text-apagado">{r.razon}</span>
              </button>
              {r.alternativas.map((a) => (
                <div key={a.indice} className={`rounded-xl border-2 p-3 ${p.alternativaVista === a.indice ? 'border-ruta bg-ruta-suave/50' : 'border-linea'}`}>
                  <button role="radio" aria-checked={p.alternativaVista === a.indice} onClick={() => p.onAlternativaVista(a.indice)} className="w-full text-left">
                    <span className="flex flex-wrap items-center justify-between gap-x-2"><span className="font-extrabold">Alternativa {a.indice + 1}</span><span className="cifra font-bold">{min(a.duracionS)} · {km(a.distanciaM)}</span></span>
                    <span className="block text-xs text-apagado">{a.razon}</span>
                  </button>
                  {p.alternativaVista === a.indice && <button className="btn btn-ruta mt-2 w-full" onClick={() => p.onElegirAlternativa(a.indice)}>Seguir esta alternativa</button>}
                </div>
              ))}
            </div>
          </section>

          <button className="flex min-h-10 w-full items-center justify-between text-sm font-bold" aria-expanded={detalle} onClick={() => setDetalle(!detalle)}>Indicaciones y datos del cálculo{detalle ? <I.arriba size={16} aria-hidden /> : <I.abajo size={16} aria-hidden />}</button>
          {detalle && (
            <div className="space-y-3 text-xs">
              <ol className="max-h-56 space-y-1.5 overflow-y-auto">{r.pasos.map((s, i) => <li key={i} className="flex gap-2"><span className="w-5 shrink-0 font-bold text-apagado">{i + 1}.</span><span>{s.instruccion}{s.distanciaM > 0 ? ` (${km(s.distanciaM)})` : ''}</span></li>)}</ol>
              <dl className="space-y-0.5 rounded-xl bg-fondo p-3">
                <div><dt className="inline font-bold">Calculado: </dt><dd className="inline">{formatearFechaLima(r.contexto.calculadoEn, 'HH:mm:ss')} (hora de Lima)</dd></div>
                <div><dt className="inline font-bold">Alertas revisadas: </dt><dd className="inline">{formatearFechaLima(p.comprobadoEn ?? r.contexto.calculadoEn, 'HH:mm:ss')} · versión {r.contexto.versionAlertas}</dd></div>
                <div><dt className="inline font-bold">Red vial: </dt><dd className="inline">{r.contexto.fuenteRed.motor}, datos de OpenStreetMap{r.contexto.fuenteRed.datosDe ? ` del ${r.contexto.fuenteRed.datosDe}` : ''}</dd></div>
                <div><dt className="inline font-bold">Destino: </dt><dd className="inline">{r.destino.estado === 'abierto' ? 'operativo' : 'estado sin confirmar'} · {r.destino.fuente}</dd></div>
                <div><dt className="inline font-bold">Tramos descartados: </dt><dd className="inline">{r.restriccionesAplicadas.length === 0 ? 'ninguno' : r.restriccionesAplicadas.map(nombreObstaculo).join(', ')}</dd></div>
              </dl>
            </div>
          )}
        </>
      )}

      <p className="text-[11px] text-apagado">Que no haya alertas en el camino no garantiza que sea seguro. Usa tu criterio y sigue las indicaciones de las autoridades.</p>
      <button className="btn w-full" onClick={p.onDetener}><I.cerrar size={16} aria-hidden />Terminar recorrido</button>
    </div>
  )
}
