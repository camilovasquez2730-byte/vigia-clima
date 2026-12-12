import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ESTADOS, FENOMENOS, TEXTO_COINCIDENCIA, type BoletinOficial } from '../../services/oficiales'
import { I } from '../../ui/iconos'
import { formatearFechaLima, tiempoTranscurrido } from '../../utils/fecha'

/** Colores de los niveles oficiales. Son los mismos en modo claro y oscuro: el nivel siempre se lee también por su nombre. */
export const COLOR_NIVEL: Record<number, { bg: string; fg: string }> = {
  2: { bg: '#fde047', fg: '#3b2f00' },
  3: { bg: '#fb923c', fg: '#2b1300' },
  4: { bg: '#dc2626', fg: '#ffffff' },
}

export function NivelOficial({ nombre, orden, pequeño }: { nombre: string | null; orden: number; pequeño?: boolean }) {
  if (!nombre) return null
  const c = COLOR_NIVEL[orden] ?? { bg: 'var(--color-fondo)', fg: 'var(--color-tinta)' }
  return <span className={`inline-flex items-center gap-1 rounded-full font-extrabold ${pequeño ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'}`} style={{ background: c.bg, color: c.fg }}><I.alerta size={pequeño ? 11 : 13} aria-hidden />Nivel {nombre.charAt(0) + nombre.slice(1).toLowerCase()}</span>
}

const vigencia = (b: BoletinOficial) => {
  if (b.inicioEn && b.finEn) return `Del ${formatearFechaLima(b.inicioEn)} al ${formatearFechaLima(b.finEn)} (hora de Lima)`
  if (b.inicioEn) return `Desde el ${formatearFechaLima(b.inicioEn)} (hora de Lima). La fuente no informa cuándo termina.`
  return 'La fuente no especifica una vigencia.'
}

/** Un documento oficial. Siempre dice quién lo emite, cuándo se consultó y dónde está el original. */
export function TarjetaOficial({ b, abierto, onAbrir }: { b: BoletinOficial; abierto: boolean; onAbrir: () => void }) {
  const ir = useNavigate()
  const [msg, setMsg] = useState('')
  const aqui = b.nivelAqui && b.nivelAqui.nivelOrden !== b.nivelOrden ? b.nivelAqui : null
  const inactivo = b.estado === 'vencido' || b.estado === 'cancelado'

  async function compartir() {
    const texto = `${b.institucion}: ${b.titulo}. ${b.url}`
    if (navigator.share) { try { await navigator.share({ title: b.titulo, text: texto, url: b.url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
    try { await navigator.clipboard.writeText(texto); setMsg('Enlace copiado. Pégalo en un mensaje.') } catch { setMsg(texto) }
  }

  return (
    <article className={`tarjeta space-y-2 p-4 ${inactivo ? 'opacity-80' : ''}`} aria-label={b.titulo}>
      <header className="flex flex-wrap items-center gap-1.5">
        <span className="chip border-ruta bg-ruta-suave text-ruta-oscuro"><I.escudo size={12} aria-hidden />{b.institucion}</span>
        <span className="chip">{ESTADOS[b.estado]}</span>
        <span className="chip">{FENOMENOS[b.fenomeno] ?? b.fenomeno}</span>
        {b.nivelOficial && <NivelOficial nombre={b.nivelOficial} orden={b.nivelOrden} />}
      </header>

      <h3 className="titulo text-base font-extrabold leading-snug">{b.titulo}</h3>
      {aqui && <p className="text-sm font-bold">En tu ubicación rige el nivel <NivelOficial nombre={aqui.nivelOficial} orden={aqui.nivelOrden} pequeño />. El nivel más alto del aviso es otro, en otras zonas.</p>}

      <dl className="space-y-1 text-sm">
        <div><dt className="inline font-bold">Dónde: </dt><dd className="inline">{b.ambito.texto}</dd></div>
        <div><dt className="inline font-bold">Vigencia: </dt><dd className="inline">{vigencia(b)}</dd></div>
        <div><dt className="inline font-bold">Emitido: </dt><dd className="inline">{formatearFechaLima(b.emitidoEn)} (hora de Lima)</dd></div>
      </dl>
      {b.coincidencia !== 'fuera' && <p className="rounded-xl bg-fondo p-2 text-xs font-semibold">{TEXTO_COINCIDENCIA[b.coincidencia]}</p>}
      {b.motivoEstado && <p className="text-xs text-apagado">{b.motivoEstado}</p>}
      {b.incompleto && <p className="text-xs text-apagado">Todavía estamos completando los datos de este aviso (por ejemplo, su mapa).</p>}

      {abierto && (
        <div className="space-y-3 rounded-xl border border-linea p-3 text-sm">
          {b.descripcion && <p className="whitespace-pre-line">{b.descripcion}</p>}
          {b.peligro && <p><span className="font-bold">Peligro: </span>{b.peligro}</p>}
          {b.recomendaciones.length > 0 && (
            <div><p className="font-bold">Recomendaciones oficiales</p><ul className="list-disc space-y-1 pl-5">{b.recomendaciones.map((r) => <li key={r}>{r}</li>)}</ul>
              <p className="mt-1 text-[11px] text-apagado">Texto de {b.institucion}. Vigía no lo modifica.</p></div>
          )}
          {b.departamentos.length > 0 && <p><span className="font-bold">Departamentos: </span>{b.departamentos.join(', ')}</p>}
          {b.distritosAfectados > 0 && b.fuente === 'senamhi_met' && <p className="text-xs text-apagado">Distritos con puntos de referencia dentro del área oficial: {b.distritosAfectados}. El área exacta es el polígono publicado, no el distrito completo.</p>}
          {b.cuenca && <p><span className="font-bold">Cuenca: </span>{b.cuenca}</p>}
        </div>
      )}

      <p className="text-[11px] text-apagado">Fuente oficial: {b.institucion}. Última sincronización {tiempoTranscurrido(b.sincronizadoEn)} ({formatearFechaLima(b.sincronizadoEn)}). Versión {b.version}.</p>

      <div className="flex flex-wrap gap-2">
        <button className="btn !min-h-10" aria-expanded={abierto} onClick={onAbrir}><I.lista size={16} aria-hidden />{abierto ? 'Ocultar boletín' : 'Leer boletín completo'}</button>
        <a className="btn !min-h-10" href={b.urlDocumento ?? b.url} target="_blank" rel="noopener noreferrer"><I.archivos size={16} aria-hidden />Ver documento original</a>
        {(b.tieneAreas || b.punto || b.ambito.tipo === 'distritos') && <button className="btn !min-h-10" onClick={() => ir(`/?oficial=${encodeURIComponent(b.id)}`)}><I.mapa size={16} aria-hidden />Ver área en el mapa</button>}
        <button className="btn !min-h-10" onClick={() => void compartir()}><I.compartir size={16} aria-hidden />Compartir</button>
      </div>
      {abierto && !inactivo && (
        <div className="flex flex-wrap gap-2 border-t border-linea pt-2">
          <button className="btn !min-h-10" onClick={() => ir('/?t=ayuda')}><I.salud size={16} aria-hidden />Buscar ayuda cercana</button>
          <button className="btn !min-h-10" onClick={() => ir('/?t=ayuda')}><I.navegar size={16} aria-hidden />Rutas de menor riesgo</button>
          <p className="w-full text-[11px] text-apagado">Una ruta de menor riesgo evita zonas con alertas conocidas, pero no garantiza que sea segura.</p>
        </div>
      )}
      {msg && <p role="status" className="text-xs font-semibold">{msg}</p>}
    </article>
  )
}
