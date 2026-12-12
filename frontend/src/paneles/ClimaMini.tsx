import { useClima } from '../hooks/useDatos'
import { num } from '../services/clima'
import { I } from '../ui/iconos'

/** Dato de apoyo al reportar: el clima previsto en el lugar marcado. No confirma lo que se reporta. */
export function ClimaTarjetaMini({ punto }: { punto: { lat: number; lon: number } }) {
  const q = useClima(punto)
  const c = q.data
  if (q.isLoading) return <div className="esqueleto h-14 w-full" aria-busy="true" aria-label="Consultando el clima" />
  if (!c) return <p className="rounded-xl bg-fondo p-3 text-xs text-apagado">No pudimos consultar el clima de este lugar. <button className="font-bold underline" onClick={() => void q.refetch()}>Reintentar</button></p>
  const r = c.resumen
  return (
    <div className="rounded-xl bg-fondo p-3 text-xs">
      <p className="mb-1 flex items-center gap-1.5 font-bold text-apagado"><I.termometro size={14} aria-hidden />Clima previsto en este lugar</p>
      <p>
        {r.ahora?.temp != null ? <><span className="cifra text-base font-extrabold">{num(r.ahora.temp)}°C</span>{r.ahora.sens != null ? ` (sensación ${num(r.ahora.sens)}°C)` : ''} · </> : null}
        lluvia 24 h: {r.acumulado.h24 != null ? `${num(r.acumulado.h24)} mm` : 'dato incompleto'}
        {r.maxProb.h24 != null ? ` · máx. probabilidad horaria ${num(r.maxProb.h24, 0)} %` : ''}
      </p>
      <p className="mt-1 text-[11px] text-apagado">Pronóstico de modelo, no una medición.{q.isFetching ? ' Actualizando.' : ''}</p>
    </div>
  )
}
