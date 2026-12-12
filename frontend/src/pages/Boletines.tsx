import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileText } from 'lucide-react'
import { BadgeNivel } from '../components/ui/BadgeNivel'
import { boletinPublico, boletinesPublicos } from '../services/api'
import { ETIQUETA_ESTADO, type BoletinApi } from '../types/boletin'
import { formatearFechaLima } from '../utils/fecha'

const mm = (v: number | null) => (v === null ? '—' : `${v} mm`)

export function EtiquetaEstado({ estado }: { estado: BoletinApi['estado'] }) {
  const color =
    estado === 'aprobado' || estado === 'enviado' ? 'bg-ok-suave text-ok' : estado === 'vencido' || estado === 'cancelado' ? 'bg-fondo text-apagado' : 'bg-marca-suave text-tinta'
  return <span className={`text-xs font-bold rounded-full px-2.5 py-1 ${color}`}>{ETIQUETA_ESTADO[estado]}</span>
}

export function TarjetaBoletin({ b, acciones }: { b: BoletinApi; acciones?: React.ReactNode }) {
  return (
    <article className="tarjeta p-4 space-y-2">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <p className="text-xs text-apagado font-semibold">{b.codigo} · versión {b.version}</p>
          <h3 className="font-extrabold text-lg leading-tight">{b.titulo}</h3>
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          <BadgeNivel nivel={b.nivel} tamaño="sm" />
          <EtiquetaEstado estado={b.estado} />
        </div>
      </div>
      <p className="text-sm text-apagado">{b.motivo}</p>
      <p className="text-xs text-apagado">Vigente hasta {formatearFechaLima(b.finVigencia)} (hora de Lima)</p>
      {b.esSimulado && <p className="inline-block rounded-lg bg-aviso-suave px-2 py-1 text-xs font-bold">Regla sin validar: no se puede aprobar ni enviar.</p>}
      <div className="flex gap-2 flex-wrap pt-1">
        <Link className="btn" to={`/boletines/${b.codigo}`}><FileText className="w-4 h-4" />Ver boletín</Link>
        {acciones}
      </div>
    </article>
  )
}

export function Boletines() {
  const { data, isLoading, error } = useQuery({ queryKey: ['boletines'], queryFn: boletinesPublicos })
  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      <h2 className="text-2xl font-extrabold">Boletines preventivos</h2>
      <p className="text-sm text-apagado">Solo se muestran los boletines revisados y aprobados. Son una ayuda para el monitoreo y no reemplazan los avisos oficiales de SENAMHI.</p>
      {isLoading && <p className="text-apagado">Cargando…</p>}
      {error && <p role="alert" className="text-error font-semibold">No se pudieron cargar los boletines.</p>}
      {data?.boletines.length === 0 && <div className="tarjeta p-6 text-center text-apagado">Por ahora no hay boletines publicados.</div>}
      {data?.boletines.map((b) => <TarjetaBoletin key={b.codigo} b={b} />)}
    </div>
  )
}

export function DetalleBoletin() {
  const { codigo = '' } = useParams()
  const { data: b, isLoading, error } = useQuery({ queryKey: ['boletin', codigo], queryFn: () => boletinPublico(codigo), retry: false })
  if (isLoading) return <p className="p-6 text-apagado">Cargando…</p>
  if (error || !b) return <p role="alert" className="p-6 text-error font-semibold">Este boletín no está disponible.</p>
  const m = b.metricas
  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      <Link to="/boletines" className="inline-flex items-center gap-1 text-sm font-semibold"><ArrowLeft className="w-4 h-4" />Volver</Link>
      <div className="tarjeta p-5 space-y-4">
        <div className="flex gap-2 items-center flex-wrap">
          <BadgeNivel nivel={b.nivel} />
          <EtiquetaEstado estado={b.estado} />
        </div>
        <div>
          <p className="text-xs text-apagado font-semibold">{b.codigo} · versión {b.version}</p>
          <h2 className="text-2xl font-extrabold">{b.titulo}</h2>
          <p className="text-sm text-apagado">UBIGEO {b.ubigeo} · punto representativo de la localidad</p>
        </div>
        <p>{b.motivo}</p>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="bg-fondo rounded-xl p-3"><dt className="text-apagado">Máx. probabilidad horaria (24 h)</dt><dd className="text-xl font-extrabold">{m.maxProbabilidadHorariaPct ?? '—'}{m.maxProbabilidadHorariaPct !== null && ' %'}</dd></div>
          <div className="bg-fondo rounded-xl p-3"><dt className="text-apagado">Intensidad máx. por hora</dt><dd className="text-xl font-extrabold">{mm(m.intensidad_max_mm_h)}</dd></div>
          <div className="bg-fondo rounded-xl p-3"><dt className="text-apagado">Acumulado 24 h</dt><dd className="text-xl font-extrabold">{mm(m.acumulado_24h_mm)}</dd></div>
          <div className="bg-fondo rounded-xl p-3"><dt className="text-apagado">Acumulado 48 h / 72 h</dt><dd className="text-xl font-extrabold">{mm(m.acumulado_48h_mm)} / {mm(m.acumulado_72h_mm)}</dd></div>
        </dl>
        <div>
          <h3 className="font-extrabold mb-1">Recomendaciones</h3>
          <ul className="list-disc pl-5 text-sm space-y-1">{b.recomendaciones.map((r) => <li key={r}>{r}</li>)}</ul>
          <p className="text-xs text-apagado mt-2">Texto de plantilla genérica, pendiente de revisión institucional.</p>
        </div>
        <p className="text-xs text-apagado">Emitido {formatearFechaLima(b.emision)} · Vigencia {formatearFechaLima(b.inicioVigencia)} a {formatearFechaLima(b.finVigencia)} (hora de Lima)</p>
        <p className="text-xs text-apagado">Fuentes: {b.fuentes.join('; ')}</p>
        <p className="text-xs text-apagado">Herramienta de apoyo al monitoreo. No reemplaza los avisos oficiales de SENAMHI.</p>
      </div>
    </div>
  )
}
