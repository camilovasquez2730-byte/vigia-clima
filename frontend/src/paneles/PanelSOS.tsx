import { useState } from 'react'
import { FUENTE_EMERGENCIAS, SERVICIOS_NACIONALES, samuCubre, verTelefono } from '../data/emergencias'
import { useDireccion } from '../hooks/useDireccion'
import { useEnLinea } from '../hooks/useEnLinea'
import { useSerenazgo } from '../hooks/useSerenazgo'
import { I } from '../ui/iconos'
import { enlacePunto, formatoCoord, type Pt } from '../utils/coordenadas'

interface Props {
  /** Dónde estás: tu GPS o, si no hay, la ubicación elegida a mano. */
  punto: (Pt & { origen: 'gps' | 'manual'; precision?: number }) | null
  onPedirUbicacion: () => Promise<Pt | null>
  onBuscarAtencion: () => void
  onRutaMenorRiesgo: () => void
  hayRuta: boolean
}

/** Botón de llamada: abre el marcador del teléfono con `tel:`. No llama ni avisa a nadie por sí solo. */
function Llamar({ numero, nombre, grande = true }: { numero: string; nombre: string; grande?: boolean }) {
  return (
    <a href={`tel:${numero}`} aria-label={`Llamar a ${nombre}: ${verTelefono(numero)}`}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-grado-4 font-extrabold text-white active:scale-95 ${grande ? 'min-h-12 px-4 text-lg' : 'min-h-11 px-3 text-sm'}`}>
      <I.telefono size={18} aria-hidden />{grande ? numero : 'Llamar'}
    </a>
  )
}

export function PanelSOS({ punto, onPedirUbicacion, onBuscarAtencion, onRutaMenorRiesgo, hayRuta }: Props) {
  const enLinea = useEnLinea()
  const { dir, estado: estadoDir } = useDireccion(punto)
  const sere = useSerenazgo(dir, !!punto && estadoDir !== 'cargando')
  const [msg, setMsg] = useState('')
  const samu = samuCubre(dir?.departamento)

  async function obtener(): Promise<Pt | null> {
    if (punto) return punto
    const p = await onPedirUbicacion()
    if (!p) setMsg('No pudimos obtener tu ubicación. Activa el GPS o elige un punto en el mapa.')
    return p
  }
  async function copiar() {
    const p = await obtener(); if (!p) return
    const t = formatoCoord(p)
    try { await navigator.clipboard.writeText(t); setMsg(`Coordenadas copiadas: ${t}`) } catch { setMsg(`No pudimos copiar solas. Tus coordenadas: ${t}`) }
  }
  async function compartir() {
    const p = await obtener(); if (!p) return
    const texto = `Necesito ayuda. Mi ubicación: ${formatoCoord(p)} ${enlacePunto(p)}`
    if (navigator.share) { try { await navigator.share({ title: 'Mi ubicación', text: texto }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
    try { await navigator.clipboard.writeText(texto); setMsg('Tu ubicación quedó copiada. Pégala en un mensaje para enviarla.') } catch { setMsg(texto) }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 border-grado-4 bg-peligro-suave p-3 text-sm" role="note">
        <p className="titulo font-extrabold text-peligro">Si estás en peligro, llama ahora.</p>
        <p className="mt-0.5">Al tocar un número se abre el marcador de tu teléfono. Esta aplicación no llama ni avisa a nadie por sí sola.</p>
      </div>

      {!enLinea && <p className="flex items-center gap-2 rounded-xl bg-fondo p-2.5 text-xs font-semibold" role="status"><I.sinRed size={16} aria-hidden />Sin internet. Los números nacionales siguen disponibles.</p>}

      <section aria-label="Números de emergencia" className="space-y-2">
        {SERVICIOS_NACIONALES.map((s) => {
          const Icono = I[s.icono]
          return (
            <div key={s.id} className="tarjeta flex items-center gap-3 p-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-peligro-suave text-peligro"><Icono size={22} aria-hidden /></span>
              <div className="min-w-0 flex-1"><p className="titulo font-extrabold leading-tight">{s.nombre}</p><p className="text-xs text-apagado">{s.detalle}</p>
                {s.id === 'samu' && samu === 'no_figura' && <p className="mt-0.5 text-xs font-semibold">El 106 no figura para {dir?.departamento} en la lista oficial. Puedes intentar igualmente.</p>}
                {s.id === 'samu' && samu === 'desconocido' && <p className="mt-0.5 text-xs text-apagado">Funciona solo en algunas regiones. Con tu ubicación te avisamos si te cubre.</p>}
              </div>
              <Llamar numero={s.numero} nombre={s.nombre} />
            </div>
          )
        })}

        <div className="tarjeta flex items-center gap-3 p-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-peligro-suave text-peligro"><I.escudo size={22} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="titulo font-extrabold leading-tight">Serenazgo{sere.contacto ? ` de ${sere.contacto.distrito}` : dir?.distrito ? ` de ${dir.distrito}` : ''}</p>
            {sere.estado === 'encontrado' && sere.contacto && (
              <p className="text-xs text-apagado">{sere.contacto.origen === 'estado' ? 'Número publicado por el Estado' : 'Número registrado con fuente oficial'}{sere.contacto.verificadoEn ? `, verificado el ${sere.contacto.verificadoEn}` : ''}. <a className="font-bold underline" href={sere.contacto.fuenteUrl} target="_blank" rel="noopener noreferrer">Ver fuente</a></p>
            )}
            {sere.estado === 'sin_ubicacion' && <p className="text-xs text-apagado">El número depende de tu distrito. Activa tu ubicación o elige un punto en el mapa para verlo.</p>}
            {sere.estado === 'buscando' && <p className="text-xs text-apagado" role="status">Buscando el número de tu distrito…</p>}
            {sere.estado === 'sin_conexion' && <p className="text-xs text-apagado">Sin conexión no podemos consultar el serenazgo de tu distrito.</p>}
            {sere.estado === 'sin_numero' && <p className="text-xs text-apagado">Todavía no tenemos un número verificado para {dir?.distrito ?? 'tu distrito'}. Búscalo en la página o el teléfono de tu municipalidad.</p>}
          </div>
          {sere.estado === 'encontrado' && sere.contacto && (
            <div className="flex shrink-0 flex-col gap-1.5">{sere.contacto.telefonos.slice(0, 3).map((t) => <Llamar key={t} numero={t} nombre={`Serenazgo de ${sere.contacto!.distrito}`} grande={false} />)}</div>
          )}
        </div>
      </section>

      <section aria-label="Tu ubicación" className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-apagado">Tu ubicación</p>
        <p className="text-sm">
          {punto ? <>{dir?.texto ? `${dir.texto}. ` : ''}<span className="cifra font-bold">{formatoCoord(punto, 5)}</span>{punto.origen === 'manual' ? ' (lugar elegido en el mapa, no tu GPS)' : punto.precision ? ` (±${Math.round(punto.precision)} m)` : ''}</>
            : 'Aún no tenemos tu ubicación.'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={() => void compartir()}><I.compartir size={16} aria-hidden />Compartir ubicación</button>
          <button className="btn" onClick={() => void copiar()}><I.copiar size={16} aria-hidden />Copiar coordenadas</button>
          <button className="btn" onClick={onBuscarAtencion}><I.salud size={16} aria-hidden />Centro de atención cercano</button>
          <button className="btn" onClick={onRutaMenorRiesgo}><I.navegar size={16} aria-hidden />{hayRuta ? 'Ver ruta alternativa' : 'Ruta de menor riesgo'}</button>
        </div>
        {msg && <p role="status" className="rounded-xl bg-fondo p-2.5 text-xs font-semibold">{msg}</p>}
      </section>

      <p className="text-[11px] text-apagado">Números del Estado peruano, guardados en la aplicación para verlos sin internet. Fuente: <a className="font-bold underline" href={FUENTE_EMERGENCIAS.url} target="_blank" rel="noopener noreferrer">{FUENTE_EMERGENCIAS.nombre}</a>, actualizada el {FUENTE_EMERGENCIAS.actualizada}. Si un número cambia, avísanos desde Ayuda.</p>
    </div>
  )
}
