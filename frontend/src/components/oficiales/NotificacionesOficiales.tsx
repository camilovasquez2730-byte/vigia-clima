import { useCallback, useEffect, useState } from 'react'
import { Buscador } from '../../paneles/Buscador'
import { useLugares } from '../../hooks/useLugares'
import { useUbicacion } from '../../hooks/useUbicacion'
import { ubicacionDe } from '../../services/oficiales'
import { activarPush, desactivarPush, estadoPush, guardarPrefs, prefsPush, probarPush, sincronizarPush, TIPOS_AVISO, type InfoPush, type PrefsPush } from '../../services/push'
import { I } from '../../ui/iconos'
import { rutaActivaId } from '../../utils/rutaActiva'

const ETIQUETAS = ['Casa', 'Trabajo', 'Universidad', 'Familia', 'Otro lugar']

const TEXTO_ESTADO: Record<InfoPush['estado'], string> = {
  activadas: 'Notificaciones activadas en este dispositivo.',
  desactivadas: 'Notificaciones desactivadas en este dispositivo.',
  pendiente: 'Todavía no diste permiso para las notificaciones.',
  denegado: 'Bloqueaste las notificaciones. Para activarlas, cambia el permiso en los ajustes del navegador o del teléfono.',
  no_compatible: 'Este navegador no admite notificaciones web.',
  no_instalada: 'En iPhone, primero instala Vigía Clima en la pantalla de inicio y ábrela desde su icono. Así podrás activar las notificaciones.',
  solo_publicada: 'Las notificaciones solo funcionan en la versión publicada de la aplicación.',
}

/**
 * Notificaciones: lugares guardados, tipos de aviso, "cerca de mí" y prueba.
 * De cada lugar solo se guarda el distrito. "Cerca de mí" envía la última ubicación autorizada redondeada a ~1 km.
 * Una PWA cerrada no puede leer el GPS: esa ubicación se renueva solo cuando abres la aplicación.
 */
export function NotificacionesOficiales() {
  const U = useUbicacion()
  const { lugares, agregar, quitar } = useLugares()
  const [etiqueta, setEtiqueta] = useState(ETIQUETAS[0])
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [info, setInfo] = useState<InfoPush | null>(null)
  const [prefs, setPrefsLocal] = useState<PrefsPush>(prefsPush)
  const ubicacion = U.fix ? { lat: U.fix.lat, lon: U.fix.lon } : null

  const refrescar = useCallback(() => estadoPush().then(setInfo).catch(() => setInfo({ estado: 'no_compatible', endpoint: null, registradaEnServidor: false })), [])
  useEffect(() => { void refrescar() }, [refrescar])
  const setPrefs = (p: PrefsPush) => { setPrefsLocal(p); guardarPrefs(p) }

  // Con las notificaciones activas, los cambios se envían al servidor. La ubicación "cerca de mí" viaja redondeada y solo si cambió ~1 km.
  const latR = ubicacion ? Math.round(ubicacion.lat * 100) : null, lonR = ubicacion ? Math.round(ubicacion.lon * 100) : null
  useEffect(() => {
    if (info?.estado !== 'activadas') return
    void sincronizarPush({ lugares, prefs, ubicacion, rutaId: rutaActivaId() }).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lugares, prefs, info?.estado, latR, lonR])

  async function guardarPunto(p: { lat: number; lon: number }) {
    setOcupado(true); setMsg('')
    try {
      const r = await ubicacionDe(p)
      if (!r.ubicacion) { setMsg(r.fueraDelPeru ? 'Ese lugar está fuera del Perú.' : 'No pudimos ubicar ese lugar.'); return }
      agregar({ etiqueta, ubigeo: r.ubicacion.ubigeo, distrito: r.ubicacion.distrito, provincia: r.ubicacion.provincia, departamento: r.ubicacion.departamento })
      setMsg(`Guardamos ${etiqueta}: distrito de ${r.ubicacion.distrito}, ${r.ubicacion.departamento}. No guardamos la dirección ni las coordenadas.`)
    } catch { setMsg('No pudimos consultar el distrito ahora. Intenta de nuevo.') } finally { setOcupado(false) }
  }
  async function usarGps() {
    const f = U.fix ?? (await U.iniciar())
    if (!f) { setMsg('No pudimos usar tu ubicación. Busca el lugar por su nombre.'); return }
    await guardarPunto(f)
  }

  async function activar() {
    setOcupado(true); setMsg('')
    try {
      const r = await activarPush({ lugares, prefs, ubicacion, rutaId: rutaActivaId() })
      if (r === 'denegado') setMsg('No diste permiso. El sistema no volverá a preguntar: cámbialo en los ajustes si cambias de opinión.')
      else if (r === 'sin_lugares') setMsg('Guarda al menos un lugar, o activa "Cerca de mí" con tu ubicación encendida.')
      else if (r === 'no_instalada') setMsg(TEXTO_ESTADO.no_instalada)
      else setMsg('Listo. Te avisaremos aunque Vigía Clima esté cerrada.')
    } catch (e) { setMsg((e as Error).message || 'No pudimos activar las notificaciones. Intenta de nuevo.') } finally { setOcupado(false); void refrescar() }
  }
  async function desactivar() {
    setOcupado(true)
    try { await desactivarPush(); setMsg('Notificaciones desactivadas en este dispositivo.') } catch { setMsg('No pudimos desactivarlas. Intenta de nuevo.') } finally { setOcupado(false); void refrescar() }
  }
  async function probar() {
    if (!info?.endpoint) return
    setOcupado(true); setMsg('')
    try { setMsg(await probarPush(info.endpoint)) } catch (e) { setMsg((e as Error).message) } finally { setOcupado(false); void refrescar() }
  }

  const alternarTipo = (t: (typeof TIPOS_AVISO)[number]['id']) => setPrefs({ ...prefs, tipos: prefs.tipos.includes(t) ? prefs.tipos.filter((x) => x !== t) : [...prefs.tipos, t] })
  const puedePedir = info?.estado === 'pendiente' || info?.estado === 'desactivadas'

  return (
    <section aria-labelledby="t-not" className="space-y-3">
      <h3 id="t-not" className="titulo text-base font-extrabold">Notificaciones</h3>
      <p className="text-sm text-apagado">Avisos en tu teléfono, aunque la aplicación esté cerrada o la pantalla bloqueada, según lo permita tu dispositivo. No usamos el correo. No son alertas del sistema SISMATE.</p>

      <div className="tarjeta space-y-2 p-3" role="status">
        <p className="flex items-start gap-2 text-sm font-semibold">
          {info?.estado === 'activadas' ? <I.campanaActiva size={18} className="mt-0.5 shrink-0 text-ok" aria-hidden /> : <I.campanaApagada size={18} className="mt-0.5 shrink-0 text-apagado" aria-hidden />}
          <span>{info ? TEXTO_ESTADO[info.estado] : 'Comprobando…'}</span>
        </p>
        {puedePedir && <button className="btn btn-ruta w-full" disabled={ocupado || prefs.tipos.length === 0} onClick={() => void activar()}><I.campana size={16} aria-hidden />Activar notificaciones</button>}
        {info?.estado === 'activadas' && (
          <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
            <button className="btn" disabled={ocupado} onClick={() => void probar()}><I.enviar size={16} aria-hidden />Enviar notificación de prueba</button>
            <button className="btn" disabled={ocupado} onClick={() => void desactivar()}><I.campanaApagada size={16} aria-hidden />Desactivar</button>
          </div>
        )}
        {info?.estado === 'activadas' && <p className="text-[11px] text-apagado">La prueba sale del servidor de Vigía y dice «PRUEBA». No es una alerta.</p>}
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-bold">Qué quiero recibir</legend>
        {TIPOS_AVISO.map((t) => (
          <label key={t.id} className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#1565ff]" checked={prefs.tipos.includes(t.id)} onChange={() => alternarTipo(t.id)} />
            <span className="min-w-0">{t.texto}</span>
          </label>
        ))}
        <label className="flex flex-wrap items-center gap-2 pt-1 text-sm">Alertas oficiales desde el nivel
          <select className="campo !min-h-10 !w-auto" value={prefs.nivelMin} onChange={(e) => setPrefs({ ...prefs, nivelMin: Number(e.target.value) as 2 | 3 | 4 })}>
            <option value={2}>Amarillo</option><option value={3}>Naranja</option><option value={4}>Rojo</option>
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#1565ff]" checked={prefs.region} onChange={(e) => setPrefs({ ...prefs, region: e.target.checked })} /><span>También avisos de todo mi departamento, aunque no sepamos si llegan a mi distrito</span></label>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-bold">Dónde</legend>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#1565ff]" checked={prefs.cerca} onChange={(e) => { setPrefs({ ...prefs, cerca: e.target.checked }); if (e.target.checked && !U.fix) void U.iniciar() }} />
          <span>Cerca de mí, en un radio de
            <select className="campo mx-1 !inline-block !min-h-9 !w-auto" value={prefs.radioKm} onChange={(e) => setPrefs({ ...prefs, radioKm: Number(e.target.value) as 2 | 5 | 10 | 25 })}>
              <option value={2}>2 km</option><option value={5}>5 km</option><option value={10}>10 km</option><option value={25}>25 km</option>
            </select>
            <span className="block text-[11px] text-apagado">Usa tu última ubicación autorizada, redondeada a 1 km. Se actualiza solo cuando abres la aplicación.{prefs.cerca && !U.fix ? ' Ahora no tenemos tu ubicación.' : ''}</span>
          </span>
        </label>

        {lugares.length > 0 && (
          <ul className="space-y-1.5" aria-label="Lugares guardados">
            {lugares.map((l) => (
              <li key={l.id} className="flex items-center gap-2 rounded-xl bg-fondo p-2.5 text-sm">
                <I.casa size={16} className="shrink-0 text-ruta-oscuro" aria-hidden />
                <span className="min-w-0 flex-1 break-words"><b>{l.etiqueta}</b> · {l.distrito}, {l.provincia}, {l.departamento}</span>
                <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-papel" aria-label={`Quitar ${l.etiqueta}`} onClick={() => quitar(l.id)}><I.cerrar size={16} aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de lugar">
          {ETIQUETAS.map((e) => <button key={e} role="radio" aria-checked={etiqueta === e} className={`chip min-h-9 px-3 ${etiqueta === e ? 'border-ruta bg-ruta-suave text-ruta-oscuro' : ''}`} onClick={() => setEtiqueta(e)}>{e}</button>)}
        </div>
        <button className="btn w-full" disabled={ocupado || lugares.length >= 8} onClick={() => void usarGps()}><I.ubicacion size={16} aria-hidden />Guardar donde estoy ahora como «{etiqueta}»</button>
        <div className="relative z-10"><Buscador onLugar={(l) => void guardarPunto(l)} /></div>
        <p className="text-[11px] text-apagado">De los lugares guardados solo guardamos el distrito, no la dirección. Recibirás sus avisos estés donde estés.</p>
      </fieldset>

      {msg && <p role="status" className="rounded-xl bg-fondo p-2.5 text-xs font-semibold">{msg}</p>}
    </section>
  )
}
