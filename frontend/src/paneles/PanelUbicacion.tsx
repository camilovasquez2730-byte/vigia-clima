import { useState } from 'react'
import { useDireccion } from '../hooks/useDireccion'
import { useEnLinea } from '../hooks/useEnLinea'
import type { EstadoGps, Fix } from '../hooks/useUbicacion'
import { I } from '../ui/iconos'
import { enlacePunto, formatoCoord, haceCuanto, precisionDe } from '../utils/coordenadas'
import { ClimaTarjetaMini } from './ClimaMini'

interface Props {
  fix: Fix
  estado: EstadoGps
  mensaje: string
  /** Sirve para refrescar "hace 12 s". */
  reloj: number
  onCentrar: () => void
}

/** Detalle de tu ubicación actual (GPS). Una lectura imprecisa se dice imprecisa. */
export function PanelUbicacion({ fix, estado, mensaje, reloj, onCentrar }: Props) {
  const enLinea = useEnLinea()
  const { dir, estado: est } = useDireccion(fix)
  const prec = precisionDe(fix.precision)
  const [msg, setMsg] = useState('')
  const antigua = Date.now() - fix.t > 60_000
  void reloj

  async function copiar() {
    const t = formatoCoord(fix)
    try { await navigator.clipboard.writeText(t); setMsg(`Coordenadas copiadas: ${t}`) } catch { setMsg(`No pudimos copiar solas. Tus coordenadas: ${t}`) }
  }
  async function compartir() {
    const texto = `Mi ubicación: ${formatoCoord(fix)} ${enlacePunto(fix)}`
    if (navigator.share) { try { await navigator.share({ title: 'Mi ubicación', text: texto }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
    try { await navigator.clipboard.writeText(texto); setMsg('Tu ubicación quedó copiada. Pégala en un mensaje para enviarla.') } catch { setMsg(texto) }
  }

  return (
    <div className="space-y-4">
      {(prec.nivel === 'baja' || prec.nivel === 'media') && (
        <p role="note" className="flex items-start gap-2 rounded-xl bg-aviso-suave p-3 text-sm font-semibold"><I.alerta size={18} className="mt-0.5 shrink-0" aria-hidden />
          {prec.nivel === 'baja' ? 'Tu ubicación es muy aproximada. El punto azul puede estar lejos de donde estás. Si lo necesitas exacto, elige el lugar en el mapa.' : 'Tu ubicación es aproximada. Puede haber unos metros de diferencia.'}
        </p>
      )}
      {(antigua || estado !== 'activo' || mensaje) && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-fondo p-3 text-sm"><I.sinRed size={18} className="mt-0.5 shrink-0" aria-hidden />{mensaje || `Última lectura ${haceCuanto(fix.t)}. Se actualizará cuando el dispositivo informe tu posición.`}</p>
      )}

      <dl className="tarjeta divide-y divide-linea text-sm">
        <Fila t="Dirección aproximada">{est === 'cargando' ? 'Buscando…' : dir?.texto || (enLinea ? 'No disponible para este punto' : 'Sin conexión para buscar la dirección')}</Fila>
        <Fila t="Distrito">{dir?.distrito ?? (est === 'cargando' ? 'Buscando…' : 'No disponible')}{dir?.departamento ? `, ${dir.departamento}` : ''}</Fila>
        <Fila t="Coordenadas"><span className="cifra">{formatoCoord(fix)}</span></Fila>
        <Fila t="Precisión">{prec.texto}</Fila>
        <Fila t="Lectura">{haceCuanto(fix.t)}</Fila>
      </dl>

      <ClimaTarjetaMini punto={fix} />

      <div className="grid grid-cols-2 gap-2">
        <button className="btn" onClick={() => void copiar()}><I.copiar size={16} aria-hidden />Copiar coordenadas</button>
        <button className="btn" onClick={() => void compartir()}><I.compartir size={16} aria-hidden />Compartir</button>
        <button className="btn col-span-2" onClick={onCentrar}><I.ubicacion size={16} aria-hidden />Centrar el mapa aquí</button>
      </div>
      {msg && <p role="status" className="rounded-xl bg-fondo p-2.5 text-xs font-semibold">{msg}</p>}
      <p className="text-[11px] text-apagado">La dirección viene de OpenStreetMap y es aproximada. Tu posición se calcula en tu dispositivo y no se guarda.</p>
    </div>
  )
}

function Fila({ t, children }: { t: string; children: React.ReactNode }) {
  return <div className="flex gap-3 px-3 py-2.5"><dt className="w-36 shrink-0 text-xs font-bold text-apagado">{t}</dt><dd className="min-w-0 flex-1">{children}</dd></div>
}
