import type { UseQueryResult } from '@tanstack/react-query'
import type { ReporteApi } from '../types/reporte'
import { GRADOS } from '../types/reporte'
import { I } from '../ui/iconos'

/** Leyenda de la capa Alertas. La gravedad se lee por número, trazo y color, no solo por color. */
export function LeyendaAlertas({ reportes, restricciones }: { reportes: UseQueryResult<{ reportes: ReporteApi[] }>; restricciones: number }) {
  const lista = reportes.data?.reportes
  return (
    <div className="space-y-3">
      {reportes.isLoading && <div className="space-y-2" aria-busy="true" aria-label="Cargando alertas"><div className="esqueleto h-5 w-2/3" /><div className="esqueleto h-5 w-1/2" /></div>}
      {reportes.isError && !lista && (
        <div role="alert" className="rounded-xl bg-fondo p-3"><p className="text-sm font-bold">No pudimos consultar las alertas.</p><button className="btn btn-ruta mt-2" onClick={() => void reportes.refetch()}><I.actualizar size={16} aria-hidden />Reintentar</button></div>
      )}
      {lista && (
        <p className="flex flex-wrap items-center gap-2 text-sm" role="status">
          <span><span className="cifra text-lg font-extrabold">{lista.length}</span> {lista.length === 1 ? 'reporte vigente' : 'reportes vigentes'}</span>
          {restricciones > 0 && <span>· <span className="cifra text-lg font-extrabold">{restricciones}</span> restricción oficial</span>}
          {reportes.isFetching && <span className="chip"><I.actualizar size={12} className="animate-spin" aria-hidden />Actualizando</span>}
        </p>
      )}
      {lista && lista.length === 0 && <p className="text-sm text-apagado">No hay reportes vigentes ahora. Eso no garantiza que no haya peligro.</p>}

      <section aria-label="Leyenda de alertas">
        <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-apagado">Gravedad según quien reporta</p>
        <ul className="grid grid-cols-2 gap-1.5">
          {GRADOS.map((g) => (
            <li key={g.grado} className="flex items-center gap-2 text-xs">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border-4 bg-papel text-[10px] font-extrabold" style={{ borderColor: g.color }}>{g.grado}</span>
              <span>{g.etiqueta}</span>
            </li>
          ))}
        </ul>
        <ul className="mt-2 space-y-1 text-xs">
          <li className="flex items-center gap-2"><span className="h-5 w-5 shrink-0 rounded-full border-4 border-grado-3" aria-hidden />Anillo continuo: verificado</li>
          <li className="flex items-center gap-2"><span className="h-5 w-5 shrink-0 rounded-full border-4 border-dashed border-grado-3" aria-hidden />Anillo cortado: sin verificar</li>
          <li className="flex items-center gap-2"><span className="h-5 w-5 shrink-0 rounded-full border-2 border-grado-4 bg-peligro-suave" aria-hidden />Zona de restricción oficial</li>
        </ul>
      </section>
      <p className="text-[11px] text-apagado">Los reportes son observaciones de personas y duran unas horas. Tócalos para ver el detalle o confirmarlos. Para reportar, mantén presionado un punto del mapa.</p>
    </div>
  )
}

/** Leyenda y guía de la capa Rutas. */
export function InfoRutas() {
  return (
    <div className="space-y-3">
      <p className="text-sm">Encuentra el camino a un lugar de ayuda teniendo en cuenta las alertas vigentes. Toca <b>Buscar ayuda</b> para empezar.</p>
      <section aria-label="Leyenda de rutas">
        <ul className="space-y-1.5 text-xs">
          <li className="flex items-center gap-2"><span className="h-1.5 w-8 shrink-0 rounded-full bg-ruta ring-2 ring-white outline outline-1 outline-ruta" aria-hidden />Recorrido recomendado</li>
          <li className="flex items-center gap-2"><span className="w-8 shrink-0 border-t-[3px] border-dotted border-[#6d97f5]" aria-hidden />Alternativas</li>
          <li className="flex items-center gap-2"><span className="h-5 w-5 shrink-0 rounded-full border-2 border-grado-4 bg-peligro-suave" aria-hidden />Tramo descartado por una alerta</li>
          <li className="flex items-center gap-2"><span className="h-5 w-5 shrink-0 rounded-full border-2 border-dashed border-grado-3 bg-alerta-suave" aria-hidden />Alerta sin verificar</li>
        </ul>
      </section>
      <p className="text-[11px] text-apagado">Ruta sugerida según las alertas disponibles. Que no haya alertas no garantiza que el camino sea seguro.</p>
    </div>
  )
}
