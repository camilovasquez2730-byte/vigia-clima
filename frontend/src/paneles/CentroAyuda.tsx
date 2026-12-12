import { useEffect, useRef, useState } from 'react'
import { useEnLinea } from '../hooks/useEnLinea'
import { consultarSeguimiento, contextoActual, enviarSolicitud, ESTADOS, subirCapturas, TIPOS, type Seguimiento, type TipoSolicitud } from '../services/soporte'
import { I } from '../ui/iconos'
import { aJpeg } from '../utils/imagen'
import { formatearFechaLima } from '../utils/fecha'

interface Props {
  /** Dónde estaba la persona al pedir ayuda; viaja con la solicitud para poder reproducir el problema. */
  pantalla: string
  onSOS: () => void
}

type Vista = { v: 'inicio' } | { v: 'formulario'; tipo: TipoSolicitud } | { v: 'enviado'; codigo: string; capturas: { subidas: number; pedidas: number; errores: string[] } } | { v: 'seguimiento' }

const PREGUNTAS: { grupo: string; items: { q: string; a: string }[] }[] = [
  {
    grupo: 'Cómo usar la aplicación',
    items: [
      { q: '¿Qué se puede hacer en el mapa?', a: 'El selector de capas arriba cambia entre Precipitaciones, Alertas y Rutas. Con Mi ubicación el mapa te sigue, con Volver al mapa cierras el panel abierto sin perder las capas, y el botón rojo SOS abre los números de emergencia.' },
      { q: '¿Necesito una cuenta?', a: 'No para ver el mapa, el clima, buscar ayuda ni usar el botón SOS. Sí necesitas una cuenta para reportar lo que ves y para votar reportes de otras personas.' },
      { q: '¿Cómo muevo o cierro un panel?', a: 'En el celular, arrastra la barra gris del panel o tócala para cambiar entre tres tamaños. Con la X lo cierras. Con Volver al mapa también.' },
    ],
  },
  {
    grupo: 'Cómo registrar una alerta',
    items: [
      { q: '¿Cómo reporto algo que veo?', a: 'Entra con tu cuenta, toca Reportar, marca el lugar (tocando el mapa, con Usar mi ubicación o con Seleccionar en el mapa), elige la gravedad y qué ves, agrega fotos si quieres y envía.' },
      { q: '¿Una alerta es oficial?', a: 'No. Los reportes son observaciones de personas, sin verificar. Las restricciones oficiales se muestran aparte, con su fuente.' },
      { q: '¿Cuánto dura un reporte?', a: 'Un reporte se retira solo después de un tiempo, o antes si otras personas indican que ya no está. Las fotos se borran a los 7 días.' },
    ],
  },
  {
    grupo: 'Cómo interpretar las precipitaciones',
    items: [
      { q: '¿Es un radar?', a: 'No. Es un pronóstico de modelo (Open-Meteo) calculado cada 0,25 grados (unos 28 km) y suavizado entre puntos. Muestra dónde se espera lluvia, no dónde está lloviendo ahora. Hoy cubre el norte del Perú.' },
      { q: '¿Qué significan los colores?', a: 'Transparente: sin precipitación prevista o sin dato. Celeste: ligera. Azul: moderada. Amarillo: intensa. Naranja: muy intensa. Rojo: extrema. La leyenda del panel muestra los milímetros de cada color. Son cortes de referencia, no umbrales oficiales de SENAMHI.' },
      { q: '¿Por qué algunas zonas no tienen color?', a: 'Porque no se prevé lluvia o porque no hay dato en esa zona. Una zona sin dato nunca se pinta como poca lluvia.' },
      { q: '¿Qué es mm/h y qué son 24, 48 y 72 h?', a: 'Milímetros por hora es la intensidad en una hora. 24, 48 y 72 horas es la lluvia acumulada en ese tiempo. Un milímetro equivale a un litro por metro cuadrado.' },
    ],
  },
  {
    grupo: 'Cómo encontrar lugares de menor riesgo',
    items: [
      { q: '¿Cómo busco un albergue, un hospital o un punto seguro?', a: 'Toca Buscar ayuda, elige qué necesitas y desde dónde sales. Verás lugares ordenados por recorrido real, no por línea recta, y evitamos tramos con alertas o restricciones activas.' },
      { q: '¿La ruta es segura?', a: 'Es la mejor opción con la información disponible. No conocemos todo el terreno ni todos los bloqueos. Si ves un peligro que no está en el mapa, no sigas y repórtalo.' },
    ],
  },
  {
    grupo: 'Ubicación, privacidad y conexión',
    items: [
      { q: '¿Para qué usan mi ubicación?', a: 'Para mostrarte en el mapa, calcular distancias y recorridos, y rellenar tus reportes. Tu punto azul se calcula en tu dispositivo. El punto de partida de una búsqueda se guarda 24 horas sin tu nombre.' },
      { q: '¿Y si negué el permiso?', a: 'La aplicación sigue funcionando. Puedes buscar un lugar, tocar el mapa o escribir coordenadas para elegir una ubicación. Para activar el permiso, cámbialo en los ajustes de tu navegador.' },
      { q: '¿Funciona sin internet?', a: 'El botón SOS y los números nacionales de emergencia sí. El mapa, el clima, los reportes y las rutas necesitan conexión. Si falla la conexión, mostramos lo último guardado y cuánto tiempo tiene.' },
    ],
  },
]

const hoy = () => new Date().toISOString()

export function CentroAyuda({ pantalla, onSOS }: Props) {
  const [vista, setVista] = useState<Vista>({ v: 'inicio' })
  if (vista.v === 'formulario') return <Formulario tipo={vista.tipo} pantalla={pantalla} onVolver={() => setVista({ v: 'inicio' })} onEnviado={(codigo, capturas) => setVista({ v: 'enviado', codigo, capturas })} />
  if (vista.v === 'enviado') return <Enviado codigo={vista.codigo} capturas={vista.capturas} onVolver={() => setVista({ v: 'inicio' })} />
  if (vista.v === 'seguimiento') return <Seguir onVolver={() => setVista({ v: 'inicio' })} />

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border-2 border-grado-4 bg-peligro-suave p-3 text-sm" role="note">
        <p className="titulo font-extrabold text-peligro">Este centro no atiende emergencias.</p>
        <p className="mt-0.5">Si hay peligro para una vida, llama ahora. Soporte solo responde dudas y problemas de la aplicación, y puede tardar.</p>
        <button className="btn mt-2 !border-grado-4 !text-peligro" onClick={onSOS}><I.sos size={16} aria-hidden />Abrir números de emergencia</button>
      </div>

      <section aria-label="Preguntas frecuentes" className="space-y-3">
        <h3 className="titulo text-base font-extrabold">Preguntas frecuentes</h3>
        {PREGUNTAS.map((g) => (
          <div key={g.grupo}>
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-apagado">{g.grupo}</p>
            <div className="divide-y divide-linea rounded-2xl border border-linea">
              {g.items.map((p) => (
                <details key={p.q} className="group px-3">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 py-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{p.q}</span><I.abajo size={16} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="pb-3 text-sm text-apagado">{p.a}</p>
                </details>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section aria-label="Escríbenos" className="space-y-2">
        <h3 className="titulo text-base font-extrabold">¿No encontraste lo que buscabas?</h3>
        <div className="grid gap-2">
          {TIPOS.map((t) => (
            <button key={t.id} className="tarjeta flex min-h-14 items-center gap-3 p-3 text-left" onClick={() => setVista({ v: 'formulario', tipo: t.id })}>
              <span className="min-w-0 flex-1"><span className="titulo block font-extrabold leading-tight">{t.titulo}</span><span className="block text-xs text-apagado">{t.ayuda}</span></span>
              <I.derecha size={18} className="shrink-0 text-apagado" aria-hidden />
            </button>
          ))}
          <button className="btn" onClick={() => setVista({ v: 'seguimiento' })}><I.lista size={16} aria-hidden />Consultar una solicitud con mi número</button>
        </div>
        <p className="text-[11px] text-apagado">Cada solicitud recibe un número de seguimiento. No publicamos teléfonos ni correos de contacto: toda solicitud entra por este formulario.</p>
      </section>
    </div>
  )
}

/* ─── Formulario ─── */
function Formulario({ tipo, pantalla, onVolver, onEnviado }: { tipo: TipoSolicitud; pantalla: string; onVolver: () => void; onEnviado: (codigo: string, c: { subidas: number; pedidas: number; errores: string[] }) => void }) {
  const info = TIPOS.find((t) => t.id === tipo)!
  const enLinea = useEnLinea()
  const [asunto, setAsunto] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [correo, setCorreo] = useState('')
  const [web, setWeb] = useState('') // campo trampa: una persona no lo ve
  const [caps, setCaps] = useState<{ id: string; blob: Blob; vista: string }[]>([])
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const archivo = useRef<HTMLInputElement>(null)
  const actuales = useRef(caps)
  actuales.current = caps
  useEffect(() => () => actuales.current.forEach((c) => URL.revokeObjectURL(c.vista)), [])

  async function agregar(lista: FileList | null) {
    if (!lista) return
    setAviso('')
    const nuevas = [...caps]
    for (const f of Array.from(lista).slice(0, 3 - caps.length)) {
      try { const blob = await aJpeg(f); nuevas.push({ id: crypto.randomUUID(), blob, vista: URL.createObjectURL(blob) }) } catch (e) { setAviso((e as Error).message) }
    }
    setCaps(nuevas)
  }

  const faltan = asunto.trim().length < 4 ? 'Escribe un asunto de al menos 4 letras.' : mensaje.trim().length < 15 ? 'Cuéntanos un poco más: el mensaje necesita al menos 15 letras.' : ''

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (faltan) { setError(faltan); return }
    if (!enLinea) { setError('Sin internet no podemos enviar la solicitud. Tu texto se conserva aquí. Inténtalo cuando vuelva la conexión.'); return }
    setError(''); setEnviando(true)
    try {
      const r = await enviarSolicitud({ tipo, asunto, mensaje, correo, web, contexto: contextoActual(pantalla) })
      let res = { subidas: 0, pedidas: caps.length, errores: [] as string[] }
      if (caps.length) {
        const s = await subirCapturas(r.codigo, r.token, caps.map((c) => c.blob)).catch((err: Error) => ({ subidas: 0, errores: [err.message || 'No se pudieron subir las capturas.'] }))
        res = { subidas: s.subidas, pedidas: caps.length, errores: s.errores }
      }
      try { const g = JSON.parse(localStorage.getItem('vigia:solicitudes') ?? '[]') as string[]; localStorage.setItem('vigia:solicitudes', JSON.stringify([r.codigo, ...g].slice(0, 10))) } catch { /* sin almacenamiento */ }
      onEnviado(r.codigo, res)
    } catch (err) {
      setError((err as Error).message || 'No pudimos enviar la solicitud. Inténtalo de nuevo.')
    } finally { setEnviando(false) }
  }

  return (
    <form onSubmit={(e) => void enviar(e)} className="space-y-4" noValidate>
      <button type="button" className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-ruta-oscuro" onClick={onVolver}><I.izquierda size={16} aria-hidden />Centro de ayuda</button>
      <div><h3 className="titulo text-lg font-extrabold">{info.titulo}</h3><p className="text-sm text-apagado">{info.ayuda}</p></div>
      <p className="rounded-xl bg-fondo p-2.5 text-xs">No es para emergencias. Si hay peligro, usa el botón SOS.</p>

      <div className="space-y-1">
        <label htmlFor="sop-asunto" className="text-sm font-bold">Asunto</label>
        <input id="sop-asunto" className="campo" maxLength={120} value={asunto} onChange={(e) => setAsunto(e.target.value)} autoComplete="off" required />
      </div>
      <div className="space-y-1">
        <label htmlFor="sop-mensaje" className="text-sm font-bold">{tipo === 'error' ? 'Qué pasó y cómo repetirlo' : tipo === 'informacion_incorrecta' ? 'Qué dato está mal y cuál es el correcto' : 'Tu mensaje'}</label>
        <textarea id="sop-mensaje" className="campo !h-auto min-h-28 py-2" rows={5} maxLength={2000} value={mensaje} onChange={(e) => setMensaje(e.target.value)} required />
        <p className="text-right text-[11px] text-apagado">{mensaje.length} / 2000</p>
      </div>
      <div className="space-y-1">
        <label htmlFor="sop-correo" className="text-sm font-bold">Correo <span className="font-normal text-apagado">(opcional, solo si quieres que te respondamos)</span></label>
        <input id="sop-correo" type="email" inputMode="email" className="campo" maxLength={254} value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="email" />
      </div>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Deja este campo vacío<input tabIndex={-1} autoComplete="off" value={web} onChange={(e) => setWeb(e.target.value)} /></label></div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-bold">Capturas de pantalla <span className="font-normal text-apagado">(opcional, hasta 3)</span></legend>
        <input ref={archivo} type="file" accept="image/*" multiple className="hidden" aria-label="Elegir capturas de pantalla" onChange={(e) => { void agregar(e.target.files); e.target.value = '' }} />
        <button type="button" className="btn" disabled={caps.length >= 3 || enviando} onClick={() => archivo.current?.click()}><I.adjunto size={16} aria-hidden />Adjuntar captura</button>
        {aviso && <p role="alert" className="text-xs font-semibold text-error">{aviso}</p>}
        {caps.length > 0 && (
          <ul className="flex gap-2">
            {caps.map((c, i) => (
              <li key={c.id} className="relative">
                <img src={c.vista} alt={`Captura ${i + 1}`} className="h-20 w-20 rounded-xl border border-linea object-cover" />
                <button type="button" aria-label={`Quitar captura ${i + 1}`} className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full bg-toast text-white" onClick={() => { URL.revokeObjectURL(c.vista); setCaps(caps.filter((x) => x.id !== c.id)) }}><I.cerrar size={14} aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-apagado">Se reducen y se les borran los datos ocultos. No incluyas datos personales ni de otras personas.</p>
      </fieldset>

      <p className="text-[11px] text-apagado">Junto con tu mensaje enviamos la pantalla donde estabas ({pantalla}), la versión de la aplicación y el tamaño de tu pantalla. No enviamos tu ubicación.</p>
      {!enLinea && <p role="status" className="rounded-xl bg-fondo p-2.5 text-xs font-semibold">Sin conexión. Puedes escribir; el envío necesita internet.</p>}
      {error && <p role="alert" className="text-sm font-semibold text-error">{error}</p>}
      <button type="submit" className="btn btn-ruta w-full !min-h-12" disabled={enviando}>{enviando ? (caps.length ? 'Enviando y subiendo capturas…' : 'Enviando…') : 'Enviar solicitud'}</button>
    </form>
  )
}

/* ─── Confirmación con número de seguimiento ─── */
function Enviado({ codigo, capturas, onVolver }: { codigo: string; capturas: { subidas: number; pedidas: number; errores: string[] }; onVolver: () => void }) {
  const [copiado, setCopiado] = useState(false)
  async function copiar() { try { await navigator.clipboard.writeText(codigo); setCopiado(true) } catch { setCopiado(false) } }
  return (
    <div className="space-y-4" role="status">
      <div className="rounded-2xl bg-ok-suave p-4">
        <p className="flex items-center gap-2 font-extrabold"><I.ok size={20} className="text-ok" aria-hidden />Recibimos tu solicitud</p>
        <p className="mt-2 text-xs text-apagado">Tu número de seguimiento</p>
        <p className="cifra text-2xl font-extrabold tracking-wide">{codigo}</p>
        <button className="btn mt-2" onClick={() => void copiar()}><I.copiar size={16} aria-hidden />{copiado ? 'Número copiado' : 'Copiar número'}</button>
      </div>
      <p className="text-sm">Guarda este número. Con él puedes ver en qué estado está tu solicitud desde el Centro de ayuda.</p>
      {capturas.pedidas > 0 && <p className="text-sm">{capturas.subidas === capturas.pedidas ? `Se adjuntaron ${capturas.subidas} captura${capturas.subidas > 1 ? 's' : ''}.` : `Se adjuntaron ${capturas.subidas} de ${capturas.pedidas} capturas. ${capturas.errores[0] ?? ''}`}</p>}
      <button className="btn w-full" onClick={onVolver}>Volver al centro de ayuda</button>
    </div>
  )
}

/* ─── Consultar una solicitud ─── */
function Seguir({ onVolver }: { onVolver: () => void }) {
  const guardados = (() => { try { return JSON.parse(localStorage.getItem('vigia:solicitudes') ?? '[]') as string[] } catch { return [] } })()
  const [codigo, setCodigo] = useState(guardados[0] ?? '')
  const [res, setRes] = useState<Seguimiento | null>(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  async function ver(e: React.FormEvent) {
    e.preventDefault()
    setError(''); setRes(null); setCargando(true)
    try { setRes(await consultarSeguimiento(codigo)) } catch (err) { setError((err as Error).message) } finally { setCargando(false) }
  }
  return (
    <div className="space-y-4">
      <button className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-ruta-oscuro" onClick={onVolver}><I.izquierda size={16} aria-hidden />Centro de ayuda</button>
      <h3 className="titulo text-lg font-extrabold">Consultar una solicitud</h3>
      <form onSubmit={(e) => void ver(e)} className="space-y-2">
        <label htmlFor="sop-codigo" className="text-sm font-bold">Número de seguimiento</label>
        <input id="sop-codigo" className="campo cifra uppercase" placeholder="SOP-2026-000123" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoComplete="off" />
        <button className="btn btn-ruta w-full" disabled={cargando || codigo.trim().length < 8}>{cargando ? 'Consultando…' : 'Consultar'}</button>
      </form>
      {guardados.length > 1 && <p className="text-xs text-apagado">Enviadas desde este dispositivo: {guardados.join(', ')}</p>}
      {error && <p role="alert" className="text-sm font-semibold text-error">{error}</p>}
      {res && (
        <div className="tarjeta space-y-1 p-3 text-sm" role="status">
          <p className="cifra font-extrabold">{res.codigo}</p>
          <p>Estado: <b>{ESTADOS[res.estado]}</b></p>
          <p className="text-xs text-apagado">Enviada el {formatearFechaLima(res.creadoEn)}. Última actualización: {formatearFechaLima(res.actualizadoEn)}.</p>
          {res.respuesta ? <p className="mt-2 rounded-xl bg-fondo p-2.5"><b>Respuesta:</b> {res.respuesta}</p> : <p className="text-xs text-apagado">Todavía no hay una respuesta.</p>}
        </div>
      )}
    </div>
  )
}

void hoy
