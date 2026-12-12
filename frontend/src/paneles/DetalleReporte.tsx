import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FotosReporte } from '../components/reporte/FotosReporte'
import { useCuenta } from '../hooks/useCuenta'
import { useUbicacion } from '../hooks/useUbicacion'
import { moderarReporte, verificarReporte, type RespuestaVerificacion } from '../services/api'
import { infoGrado, infoTipo, type ReporteApi } from '../types/reporte'
import { I } from '../ui/iconos'
import { formatearFechaLima, tiempoTranscurrido } from '../utils/fecha'

interface Props { r: ReporteApi; sesion: boolean; esEmisor: boolean; onCerrar: () => void; onMensaje: (m: string) => void }

/** Estados de la validación comunitaria. Cada uno con icono y texto: nunca solo color. */
const ESTADO: Record<NonNullable<ReporteApi['estado']>, { texto: string; clase: string; icono: keyof typeof I }> = {
  pendiente: { texto: 'Pendiente de confirmación', clase: 'border-linea bg-fondo', icono: 'reloj' },
  confirmada: { texto: 'Confirmada por la comunidad', clase: 'border-ok bg-ok-suave text-ok', icono: 'grupo' },
  cuestionada: { texto: 'Cuestionada', clase: 'border-grado-2 bg-aviso-suave', icono: 'alerta' },
  requiere_verificacion: { texto: 'Requiere nueva verificación', clase: 'border-grado-2 bg-aviso-suave', icono: 'actualizar' },
  solucionada: { texto: 'Solucionada', clase: 'border-linea bg-fondo', icono: 'ok' },
  incorrecta: { texto: 'Información incorrecta', clase: 'border-linea bg-fondo', icono: 'cerrar' },
  vencida: { texto: 'Vencida', clase: 'border-linea bg-fondo', icono: 'reloj' },
}

const distancia = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const k = Math.PI / 180, R = 6371000
  const h = Math.sin(((b.lat - a.lat) * k) / 2) ** 2 + Math.cos(a.lat * k) * Math.cos(b.lat * k) * Math.sin(((b.lon - a.lon) * k) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
const restante = (venceEn: string) => {
  const m = Math.max(0, Math.round((Date.parse(venceEn) - Date.now()) / 60000))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}

export function DetalleReporte({ r, sesion, esEmisor, onCerrar, onMensaje }: Props) {
  const qc = useQueryClient()
  const U = useUbicacion()
  const { exigir } = useCuenta()
  const [gracias, setGracias] = useState('')
  const t = infoTipo(r.tipo)
  const g = infoGrado(r.grado)
  const Icono = I[t.icono]
  const refrescar = () => void qc.invalidateQueries({ queryKey: ['reportes'] })
  const falla = (e: Error) => onMensaje(e.message.replace(/^API \d+: /, '').replace(/[{}"]|error:/g, ''))
  const moderar = useMutation({ mutationFn: (a: 'verificar' | 'ocultar') => moderarReporte(r.id, a), onSuccess: (_x, a) => { refrescar(); if (a === 'ocultar') onCerrar() }, onError: falla })
  const verificado = r.verificado || r.perfil === 'autoridad'
  const est = ESTADO[r.estado ?? 'pendiente']
  const EIcono = I[est.icono]

  // ¿Puede verificar? Solo con GPS (no con un punto elegido a mano), preciso y cerca del reporte
  const radio = r.radioVerificacionM ?? 200
  const fix = U.fix
  const dist = fix ? distancia(fix, r) : null
  const reciente = fix ? Date.now() - fix.t < 120_000 : false
  const preciso = fix ? fix.precision <= 100 : false
  const cerca = dist !== null && dist - Math.min(fix!.precision, 50) <= radio
  const yaVerifique = !!r.yoVerifique || !!r.yoVote

  const verificar = useMutation({
    mutationFn: (v: RespuestaVerificacion) => verificarReporte(r.id, v, { lat: fix!.lat, lon: fix!.lon, precision: fix!.precision, t: fix!.t }),
    onSuccess: (x, v) => {
      refrescar()
      setGracias(v === 'sigue' ? 'Gracias por confirmar. La vigencia de esta alerta se ha extendido 3 horas' : x.retirado ? 'Gracias. Con tu verificación, la comunidad retiró este reporte del mapa.' : 'Gracias. Registramos tu verificación.')
    },
    onError: falla,
  })

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-4 bg-papel" style={{ borderColor: g.color, borderStyle: verificado ? 'solid' : 'dashed' }}><Icono size={24} aria-hidden /></span>
        <div className="min-w-0"><p className="titulo text-lg font-extrabold leading-tight">{t.etiqueta}</p><p className="text-xs text-apagado">Reportado {tiempoTranscurrido(r.creadoEn)}</p></div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <span className={`chip ${est.clase}`}><EIcono size={12} aria-hidden />{est.texto}</span>
        <span className="chip" style={{ borderColor: g.color, color: g.color }}>Gravedad {r.grado} de 4 · {g.etiqueta} (según quien reportó)</span>
        {verificado ? <span className="chip border-ok bg-ok-suave text-ok"><I.verificado size={12} aria-hidden />{r.perfil === 'autoridad' && !r.verificado ? 'Reporte de una autoridad' : 'Verificado por un emisor'}</span> : <span className="chip border-grado-2 bg-aviso-suave">Sin verificar oficialmente</span>}
      </div>

      <dl className="tarjeta divide-y divide-linea text-sm">
        {[
          ['Ubicación', `${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}`],
          ['Reportado', `${formatearFechaLima(r.creadoEn)} (hora de Lima)`],
          ['Siguen ocurriendo', String(r.siguen ?? r.confirman)],
          ['Ya no ocurre', String(r.yaNo ?? r.niegan)],
          ['Información incorrecta', String(r.incorrectas ?? 0)],
          ['Última verificación', r.ultimaVerificacion ? `${tiempoTranscurrido(r.ultimaVerificacion)}` : 'Ninguna todavía'],
          ['Vigencia restante', restante(r.venceEn)],
        ].map(([a, b]) => <div key={a} className="flex gap-3 px-3 py-2"><dt className="w-40 shrink-0 text-xs font-bold text-apagado">{a}</dt><dd className="min-w-0 flex-1">{b}</dd></div>)}
      </dl>
      {r.estado === 'requiere_verificacion' && <p className="rounded-xl bg-aviso-suave p-2.5 text-xs font-semibold">Nadie lo confirmó en las últimas horas. Puede no estar actualizado.</p>}

      <FotosReporte id={r.id} cantidad={r.fotos ?? 0} />

      {/* Validación comunitaria */}
      {!r.esMio && (
        <section aria-label="Validación comunitaria" className="space-y-2 rounded-2xl border border-linea p-3">
          <p className="titulo font-extrabold">¿Esta situación continúa ocurriendo?</p>
          {gracias ? <p role="status" className="rounded-xl bg-ok-suave p-2.5 text-sm font-semibold">{gracias}</p>
            : !sesion ? <button className="btn btn-ruta w-full" onClick={() => exigir()}>Inicia sesión para verificar</button>
            : yaVerifique ? <p className="text-sm text-apagado">Ya verificaste este reporte. Gracias.</p>
            : !fix ? <button className="btn w-full" onClick={() => void U.iniciar()}><I.ubicacion size={16} aria-hidden />Activar mi ubicación para verificar</button>
            : !reciente || !preciso ? <p className="text-sm text-apagado">Esperando una lectura precisa de tu GPS (ahora ±{Math.round(fix.precision)} m).</p>
            : !cerca ? <p className="text-sm text-apagado">Solo puede verificar quien está a menos de {radio} m. Estás a unos {Math.round(dist!)} m.</p>
            : (
              <div className="grid gap-2">
                <button className="btn" disabled={verificar.isPending} onClick={() => verificar.mutate('sigue')}><I.ok size={16} aria-hidden />Sí, sigue ocurriendo</button>
                <button className="btn" disabled={verificar.isPending} onClick={() => verificar.mutate('ya_no')}><I.cerrar size={16} aria-hidden />No, ya no ocurre</button>
                <button className="btn" disabled={verificar.isPending} onClick={() => verificar.mutate('incorrecta')}><I.alerta size={16} aria-hidden />La información es incorrecta</button>
              </div>
            )}
          <p className="text-[11px] text-apagado">Responde solo si lo ves desde un lugar seguro. No te acerques a un peligro para verificarlo. Usamos tu GPS solo para comprobar que estás cerca; no guardamos tu ubicación exacta en el reporte.</p>
        </section>
      )}

      {esEmisor && (
        <div className="grid grid-cols-2 gap-2 border-t border-linea pt-3">
          <button className="btn" disabled={moderar.isPending || r.verificado} onClick={() => moderar.mutate('verificar')}><I.verificado size={16} aria-hidden />Marcar verificado</button>
          <button className="btn" disabled={moderar.isPending} onClick={() => moderar.mutate('ocultar')}>Ocultar</button>
        </div>
      )}
      <p className="text-[11px] text-apagado">Observación de una persona. No es un aviso oficial ni cambia el nivel de peligro.</p>
    </div>
  )
}
