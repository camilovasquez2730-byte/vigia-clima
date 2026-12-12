/**
 * Pantalla principal: el mapa ocupa todo el espacio. Los paneles flotan encima y nunca lo redimensionan.
 * Prioridad de paneles: elegir ubicación > SOS > tu ubicación > centro de ayuda > recorrido > reportar > buscar ayuda > reporte > capa.
 * Los formularios (reportar, buscar ayuda) se ocultan sin cerrarse, así no se pierde lo escrito.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import { CapaAlertas } from '../mapa/CapaAlertas'
import { CapaLluvia } from '../mapa/CapaLluvia'
import { CapaRuta } from '../mapa/CapaRuta'
import { CapaElegida, CapaYo } from '../mapa/CapaUbicacion'
import { MapaBase } from '../mapa/MapaBase'
import { BuscarAyuda } from '../paneles/BuscarAyuda'
import { Buscador, type Lugar } from '../paneles/Buscador'
import { CentroAyuda } from '../paneles/CentroAyuda'
import { DetalleReporte } from '../paneles/DetalleReporte'
import { InfoRutas, LeyendaAlertas } from '../paneles/Leyendas'
import { PanelPrecipitacion } from '../paneles/PanelPrecipitacion'
import { PanelSOS } from '../paneles/PanelSOS'
import { PanelOficial } from '../paneles/PanelOficial'
import { AvisosEnRuta } from '../paneles/AvisosEnRuta'
import { CapaOficial } from '../mapa/CapaOficial'
import { Brujula } from '../mapa/Brujula'
import { marcarRutaActiva } from '../utils/rutaActiva'
import { prefsPush, sincronizarPush } from '../services/push'
import { lugaresGuardados } from '../hooks/useLugares'
import { useCuenta } from '../hooks/useCuenta'

const SOS_CLAVE = 'vigia:desdeSOS'
/** Las acciones abiertas desde el panel SOS (ayuda cercana, ruta) no piden cuenta durante 30 minutos. */
const marcarSOS = () => { try { sessionStorage.setItem(SOS_CLAVE, String(Date.now())) } catch { /* sin almacenamiento */ } }
const desdeSOS = () => { try { return Date.now() - Number(sessionStorage.getItem(SOS_CLAVE) ?? 0) < 30 * 60_000 } catch { return false } }
import { detalleOficial } from '../services/oficiales'
import { useQuery } from '@tanstack/react-query'
import { PanelUbicacion } from '../paneles/PanelUbicacion'
import { Reportar } from '../paneles/Reportar'
import { RutaActiva } from '../paneles/RutaActiva'
import { SeleccionUbicacion } from '../paneles/SeleccionUbicacion'
import { SelectorCapa, type Capa } from '../paneles/SelectorCapa'
import { useClima, useRejilla, useReportes, useRestricciones } from '../hooks/useDatos'
import { useAuth } from '../hooks/useAuth'
import { useRuta, type Posicion } from '../hooks/useRuta'
import { useUbicacion } from '../hooks/useUbicacion'
import { PanelPerfil } from '../paneles/PanelPerfil'
import { indiceAhora, type PeriodoLluvia } from '../lluvia/modelo'
import type { Modo, ResultadoAyuda } from '../services/ayuda'
import { I } from '../ui/iconos'
import { MenuCuenta } from '../ui/MenuCuenta'
import { Panel, useMedia, type TamañoHoja } from '../ui/Panel'
import type { Pt } from '../utils/coordenadas'

type Punto = Posicion & { nombre?: string }
type Origen = 'gps' | 'manual'
type PuntoOrigen = Posicion & { origen: Origen }
type Superior = 'sos' | 'ubic' | 'centro' | 'perfil' | null
interface Seleccion { para: 'reporte' | 'origen'; punto: Pt | null }

const Atribucion = ({ escritorio, altura }: { escritorio: boolean; altura: number }) => (
  <p className="pointer-events-auto absolute z-[620] rounded-md bg-papel/85 px-1.5 py-0.5 text-[10px] leading-tight text-tinta left-2 md:left-[432px] md:bottom-1"
    style={escritorio ? undefined : { bottom: altura + 4 }}>
    © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
  </p>
)

export function Mapa() {
  const { correo, rol, cargando: cargandoSesion } = useAuth()
  const { exigir, avisarPorMapa } = useCuenta()
  const U = useUbicacion()
  const escritorio = useMedia('(min-width: 768px)')
  const [params, setParams] = useSearchParams()
  const tarea = params.get('t') === 'ayuda' ? 'ayuda' : params.get('t') === 'reportar' ? 'reportar' : null
  const esEmisor = rol === 'admin' || rol === 'analista'

  const [map, setMap] = useState<L.Map | null>(null)
  const [capa, setCapa] = useState<Capa>('precipitaciones')
  const [aviso, setAviso] = useState('')
  const [altura, setAltura] = useState(0)
  const [superior, setSuperior] = useState<Superior>(null)
  const [seleccion, setSeleccion] = useState<Seleccion | null>(null)
  const [ultimoManual, setUltimoManual] = useState<Pt | null>(null)

  // Precipitación
  const [periodo, setPeriodo] = useState<PeriodoLluvia>('24')
  const [hora, setHora] = useState(0)
  const [visible, setVisible] = useState(true)
  const [opacidad, setOpacidad] = useState(0.75)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [punto, setPunto] = useState<Punto | null>(null)
  const rejilla = useRejilla(capa === 'precipitaciones')
  const clima = useClima(capa === 'precipitaciones' ? punto : null)

  // Alertas
  const reportes = useReportes()
  const restricciones = useRestricciones()
  const [selId, setSelId] = useState<string | null>(null)
  const seleccionado = reportes.data?.reportes.find((r) => r.id === selId) ?? null

  // Ayuda y ruta
  const R = useRuta()
  const [origen, setOrigen] = useState<PuntoOrigen | null>(null)
  const [resultados, setResultados] = useState<ResultadoAyuda[]>([])
  const [elegido, setElegido] = useState<string | null>(null)
  const [altVista, setAltVista] = useState<number | null>(null)
  const [puntoReporte, setPuntoReporte] = useState<PuntoOrigen | null>(null)

  // Tamaño pedido a un panel concreto (por su clave). Así un panel nuevo no hereda pedidos de otro.
  const [pedido, setPedido] = useState<{ clave: string; tamaño: TamañoHoja; n: number }>({ clave: '', tamaño: 1, n: 0 })
  const pedirTam = useCallback((clave: string, tamaño: TamañoHoja) => setPedido((p) => ({ clave, tamaño, n: p.n + 1 })), [])
  const pedidoDe = (clave: string) => (pedido.clave === clave ? pedido : undefined)

  const cerrarTarea = useCallback(() => setParams((p) => { const n = new URLSearchParams(p); n.delete('t'); return n }, { replace: true }), [setParams])

  // Un aviso oficial elegido desde Alertas: se dibuja su área y se centra el mapa
  const oficialId = params.get('oficial')
  const oficial = useQuery({ queryKey: ['oficial-detalle', oficialId, U.fix ? Math.round(U.fix.lat * 1000) : 0, U.fix ? Math.round(U.fix.lon * 1000) : 0], queryFn: () => detalleOficial(oficialId!, U.fix ? { lat: U.fix.lat, lon: U.fix.lon } : null), enabled: !!oficialId, staleTime: 60_000 })
  const cerrarOficial = useCallback(() => setParams((p) => { const n = new URLSearchParams(p); n.delete('oficial'); return n }, { replace: true }), [setParams])
  const centradoEn = useRef<string | null>(null)
  useEffect(() => {
    const d = oficial.data
    if (!map || !d || centradoEn.current === d.boletin.id) return
    centradoEn.current = d.boletin.id
    if (d.caja) map.fitBounds([[d.caja[1], d.caja[0]], [d.caja[3], d.caja[2]]], { padding: [40, 40], maxZoom: 11 })
  }, [map, oficial.data])
  useEffect(() => { if (!oficialId) centradoEn.current = null }, [oficialId])
  const avisar = useCallback((t: string) => setAviso(t), [])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 8000); return () => clearTimeout(t) }, [aviso])
  useEffect(() => { if (tarea === 'ayuda') setCapa('rutas'); if (tarea === 'reportar') setCapa('alertas') }, [tarea])

  const centrarEn = useCallback((p: Posicion, zoom = 14) => map?.flyTo([p.lat, p.lon], Math.max(map.getZoom(), zoom), { duration: 0.6 }), [map])

  /* ─── GPS ─── */
  const irAMiUbicacion = useCallback(async (): Promise<Posicion | null> => {
    const f = await U.iniciar()
    if (!f) { avisar('No pudimos usar tu ubicación. Revisa que el GPS y el permiso estén activos, o elige un punto en el mapa.'); return null }
    U.setSeguir(true)
    centrarEn(f, 16)
    return f
  }, [U, avisar, centrarEn])

  // Con una ruta activa, la posición del GPS la mantiene al día. Los saltos pequeños no provocan recálculos.
  const hayRuta = !!R.ruta
  const actualizarRuta = R.actualizarPosicion
  useEffect(() => { if (hayRuta && U.fix) actualizarRuta({ lat: U.fix.lat, lon: U.fix.lon }) }, [hayRuta, U.fix, actualizarRuta])

  // Sin sesión, el primer gesto sobre el mapa (arrastrar, ampliar, girar, tocar) muestra la bienvenida una sola vez por visita
  useEffect(() => {
    if (!map || correo || cargandoSesion) return
    const el = map.getContainer()
    const f = () => avisarPorMapa()
    for (const ev of ['touchstart', 'mousedown', 'wheel', 'keydown']) el.addEventListener(ev, f, { passive: true })
    return () => { for (const ev of ['touchstart', 'mousedown', 'wheel', 'keydown']) el.removeEventListener(ev, f) }
  }, [map, correo, cargandoSesion, avisarPorMapa])
  // Reportar pide cuenta; al iniciar sesión se vuelve aquí mismo
  useEffect(() => { if (tarea === 'reportar' && !cargandoSesion && !correo) { exigir('/?t=reportar'); setParams((p) => { const n = new URLSearchParams(p); n.delete('t'); return n }, { replace: true }) } }, [tarea, correo, cargandoSesion, exigir, setParams])

  // El recorrido activo se recuerda para avisar de incidentes sobre él (notificaciones de tipo "ruta")
  const rutaId = R.ruta?.id ?? null
  useEffect(() => { marcarRutaActiva(rutaId); if (rutaId) void sincronizarPush({ lugares: lugaresGuardados(), prefs: prefsPush(), ubicacion: U.fix ? { lat: U.fix.lat, lon: U.fix.lon } : null, rutaId }).catch(() => undefined) }, [rutaId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Una notificación de reporte abre el mapa en la capa de alertas con ese reporte elegido
  const reporteId = params.get('reporte')
  useEffect(() => {
    if (!reporteId || !reportes.data) return
    const r = reportes.data.reportes.find((x) => x.id === reporteId)
    setCapa('alertas')
    if (r) { setSelId(r.id); map?.flyTo([r.lat, r.lon], 15, { duration: 0.6 }) } else avisar('Ese reporte ya no está vigente.')
    setParams((p) => { const n = new URLSearchParams(p); n.delete('reporte'); return n }, { replace: true })
  }, [reporteId, reportes.data, map, avisar, setParams])

  // La ayuda parte de tu GPS si no elegiste otro lugar
  useEffect(() => { if (tarea === 'ayuda' && !origen && U.fix) setOrigen({ lat: U.fix.lat, lon: U.fix.lon, origen: 'gps' }) }, [tarea, origen, U.fix])

  /* ─── Clic y pulsación larga en el mapa ─── */
  const clic = useRef<(p: Posicion) => void>(() => undefined)
  clic.current = (p) => {
    if (seleccion) { setSeleccion({ ...seleccion, punto: p }); return }
    if (tarea === 'reportar') { setPuntoReporte({ ...p, origen: 'manual' }); setUltimoManual(p); return }
    if (capa === 'precipitaciones') { setPunto({ ...p }); pedirTam('prec', 1); return }
    setSelId(null)
  }
  const presionar = useRef<(p: Posicion) => void>(() => undefined)
  presionar.current = (p) => {
    if (seleccion) { setSeleccion({ ...seleccion, punto: p }); return }
    if (!exigir('/?t=reportar')) return
    setPuntoReporte({ ...p, origen: 'manual' }); setUltimoManual(p)
    setParams({ t: 'reportar' }, { replace: true })
  }

  /* ─── Elegir ubicación a mano ─── */
  const confirmarSeleccion = () => {
    if (!seleccion?.punto) return
    const p = seleccion.punto
    setUltimoManual(p)
    if (seleccion.para === 'reporte') setPuntoReporte({ ...p, origen: 'manual' })
    else setOrigen({ ...p, origen: 'manual' })
    setSeleccion(null)
    avisar('Ubicación elegida guardada.')
  }
  const alLugar = (l: Lugar) => {
    map?.flyTo([l.lat, l.lon], 15, { duration: 0.7 })
    if (seleccion) setSeleccion({ ...seleccion, punto: { lat: l.lat, lon: l.lon } })
    else if (tarea === 'ayuda') { setOrigen({ lat: l.lat, lon: l.lon, origen: 'manual' }); setUltimoManual({ lat: l.lat, lon: l.lon }) }
    else if (capa === 'precipitaciones') setPunto({ lat: l.lat, lon: l.lon, nombre: l.nombre })
  }
  const elegirEnMapa = (para: 'reporte' | 'origen') => {
    const inicial: Pt | null = para === 'reporte' ? (puntoReporte?.origen === 'manual' ? puntoReporte : null) : (origen?.origen === 'manual' ? origen : null)
    setSeleccion({ para, punto: inicial })
    setSuperior(null)
  }

  /* ─── Ayuda y recorrido ─── */
  const verRecorrido = useCallback((r: ResultadoAyuda, modo: Modo) => {
    if (!origen) return
    // Generar rutas pide cuenta, salvo si se llegó desde el botón SOS: una emergencia no espera un registro
    if (!desdeSOS() && !exigir('/?t=ayuda')) return
    setCapa('rutas'); setAltVista(null); setElegido(r.id)
    void R.iniciar(origen, { destinoId: r.id, modo })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origen])
  const terminar = () => { R.detener(); setResultados([]); setElegido(null); setAltVista(null) }
  const centrarRuta = () => {
    if (R.ruta && map) map.fitBounds(L.latLngBounds(R.ruta.geometria), { paddingTopLeft: [40, 150], paddingBottomRight: [40, 220], maxZoom: 17 })
    else if (R.pos) centrarEn(R.pos, 16)
  }

  /* ─── Animación de la lluvia por hora ─── */
  const horasMax = rejilla.data ? Math.min(72, rejilla.data.horas - indiceAhora(rejilla.data)) : 0
  useEffect(() => {
    if (!reproduciendo || !visible || periodo !== 'hora' || horasMax < 2) return
    const t = setInterval(() => setHora((h) => (h + 1) % horasMax), 700)
    return () => clearInterval(t)
  }, [reproduciendo, visible, periodo, horasMax])
  useEffect(() => { if (capa !== 'precipitaciones') setReproduciendo(false) }, [capa])

  const hayRutaPanel = !!(R.ruta || R.sinAlternativa || R.calculando || R.error)

  /* ─── Qué panel de la base corresponde (cuando no hay uno superior) ─── */
  const claveBase = hayRutaPanel ? 'ruta' : tarea === 'reportar' ? 'reportar' : tarea === 'ayuda' ? 'ayuda' : seleccionado && capa === 'alertas' ? `rep-${seleccionado.id}` : capa === 'precipitaciones' ? 'prec' : capa

  /* ─── Volver al mapa: cierra el panel activo y conserva capas, filtros y datos ─── */
  const volver = useCallback(() => {
    if (seleccion) { setSeleccion(null); return }
    if (superior) { setSuperior(null); return }
    if (oficialId) { cerrarOficial(); return }
    if (hayRutaPanel) { pedirTam('ruta', 0); return } // la ruta sigue activa; solo se minimiza
    if (tarea) { if (tarea === 'ayuda') setResultados([]); cerrarTarea(); return }
    if (selId) { setSelId(null); return }
    pedirTam(claveBase, 0)
  }, [seleccion, superior, oficialId, cerrarOficial, hayRutaPanel, tarea, selId, claveBase, cerrarTarea, pedirTam])
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && (seleccion || superior)) volver() }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [seleccion, superior, volver])

  const mostrandoOficial = !!(oficialId && oficial.data && !superior && !seleccion)
  const ocultarBase = !!(superior || seleccion || mostrandoOficial)
  const altBase = ocultarBase ? undefined : setAltura
  const expandido = !escritorio && altura > window.innerHeight * 0.55

  const puntoSOS = U.fix ? { lat: U.fix.lat, lon: U.fix.lon, origen: 'gps' as const, precision: U.fix.precision } : ultimoManual ? { ...ultimoManual, origen: 'manual' as const } : null
  const abrirAyuda = () => { setSuperior(null); setParams({ t: 'ayuda' }) }

  /* ─── Paneles ─── */
  const base: React.ReactNode = hayRutaPanel ? (
    <Panel key="ruta" titulo="Recorrido" subtitulo={R.ruta?.destino.nombre} onAltura={altBase} inicial={1} oculto={ocultarBase} pedido={pedidoDe('ruta')}>
      <RutaActiva
        ruta={R.ruta} sinAlternativa={R.sinAlternativa} calculando={R.calculando} motivo={R.motivo} error={R.error}
        comprobadoEn={R.comprobadoEn} conexion={R.conexion} pos={R.pos} alternativaVista={altVista}
        onAlternativaVista={setAltVista} onElegirAlternativa={(i) => { void R.elegir(i); setAltVista(null) }}
        onCentrar={centrarRuta} onDescartarMotivo={R.descartarMotivo} onDetener={terminar} onRevisar={() => void R.revisarAhora()}
      />
      <div className="mt-3"><AvisosEnRuta geometria={R.ruta?.geometria} /></div>
    </Panel>
  ) : tarea === 'reportar' ? (
    <Reportar key="reportar" punto={puntoReporte} gpsDisponible={!!U.fix} oculto={ocultarBase} onAltura={altBase}
      onUbicacion={() => void (async () => { const f = await irAMiUbicacion(); if (f) setPuntoReporte({ lat: f.lat, lon: f.lon, origen: 'gps' }) })()}
      onSeleccionar={() => elegirEnMapa('reporte')} onCerrar={cerrarTarea}
      onEnviado={(t) => { avisar(t); setPuntoReporte(null); cerrarTarea() }} />
  ) : tarea === 'ayuda' ? (
    <Panel key="ayuda" titulo="Buscar ayuda" subtitulo="Lugares cercanos por recorrido real" onCerrar={() => { setResultados([]); cerrarTarea() }} onAltura={altBase} inicial={2} oculto={ocultarBase} pedido={pedidoDe('ayuda')}>
      <BuscarAyuda
        origen={origen} origenTipo={origen?.origen ?? null} esperandoMapa={false} elegido={elegido} onElegido={setElegido}
        onUbicacion={async () => { const f = await irAMiUbicacion(); if (!f) return null; setOrigen({ lat: f.lat, lon: f.lon, origen: 'gps' }); return f }}
        onElegirEnMapa={() => elegirEnMapa('origen')}
        onResultados={setResultados} onVerRecorrido={verRecorrido} cargandoRecorrido={R.calculando} errorRecorrido={R.error}
      />
    </Panel>
  ) : seleccionado && capa === 'alertas' ? (
    <Panel key={`rep-${seleccionado.id}`} titulo="Reporte" subtitulo="Observación de una persona" onCerrar={() => setSelId(null)} onAltura={altBase} inicial={1} oculto={ocultarBase} pedido={pedidoDe(`rep-${seleccionado.id}`)}>
      <DetalleReporte r={seleccionado} sesion={!!correo} esEmisor={esEmisor} onCerrar={() => setSelId(null)} onMensaje={avisar} />
    </Panel>
  ) : capa === 'precipitaciones' ? (
    <Panel key="prec" titulo="Precipitación prevista" subtitulo="Pronóstico de modelo · Open-Meteo" onAltura={altBase} inicial={punto ? 1 : 0} oculto={ocultarBase} pedido={pedidoDe('prec')}>
      <PanelPrecipitacion
        periodo={periodo} onPeriodo={setPeriodo} hora={hora} onHora={setHora} visible={visible} onVisible={setVisible}
        opacidad={opacidad} onOpacidad={setOpacidad} reproduciendo={reproduciendo} onReproducir={setReproduciendo}
        rejilla={rejilla} clima={clima} seleccion={punto} onMiUbicacion={() => void irAMiUbicacion().then((f) => { if (f) setPunto({ lat: f.lat, lon: f.lon, nombre: 'Tu ubicación' }) })}
      />
    </Panel>
  ) : capa === 'alertas' ? (
    <Panel key="alertas" titulo="Alertas" subtitulo="Reportes de personas y restricciones oficiales" onAltura={altBase} inicial={0} oculto={ocultarBase} pedido={pedidoDe('alertas')}>
      <LeyendaAlertas reportes={reportes} restricciones={restricciones.data?.restricciones.length ?? 0} />
    </Panel>
  ) : (
    <Panel key="rutas" titulo="Rutas" subtitulo="Caminos a lugares de ayuda" onAltura={altBase} inicial={0} oculto={ocultarBase} pedido={pedidoDe('rutas')}>
      <InfoRutas />
    </Panel>
  )

  const arriba: React.ReactNode = seleccion ? (
    <SeleccionUbicacion
      key="sel" titulo={seleccion.para === 'reporte' ? 'Elegir el lugar del reporte' : 'Elegir tu punto de partida'}
      punto={seleccion.punto} onPunto={(p) => { setSeleccion({ ...seleccion, punto: p }); map?.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 15), { duration: 0.5 }) }}
      onConfirmar={confirmarSeleccion} onCancelar={() => setSeleccion(null)} onAltura={setAltura}
    />
  ) : superior === 'sos' ? (
    <Panel key="sos" titulo="Emergencias" subtitulo="Llama primero. Números del Estado peruano" onCerrar={() => setSuperior(null)} onAltura={setAltura} inicial={2}>
      <PanelSOS
        punto={puntoSOS} hayRuta={hayRuta}
        onPedirUbicacion={async () => { const f = await U.iniciar(); if (f) centrarEn(f, 15); return f }}
        onBuscarAtencion={() => { marcarSOS(); abrirAyuda() }}
        onRutaMenorRiesgo={() => { marcarSOS(); if (hayRuta) setSuperior(null); else abrirAyuda() }}
      />
    </Panel>
  ) : superior === 'ubic' && U.fix ? (
    <Panel key="ubic" titulo="Tu ubicación" subtitulo="Lectura del GPS de este dispositivo" onCerrar={() => setSuperior(null)} onAltura={setAltura} inicial={1}>
      <PanelUbicacion fix={U.fix} estado={U.estado} mensaje={U.mensaje} reloj={U.reloj} onCentrar={() => { U.setSeguir(true); if (U.fix) centrarEn(U.fix, 16) }} />
    </Panel>
  ) : superior === 'perfil' ? (
    <Panel key="perfil" titulo="Perfil" subtitulo="Cuenta y apariencia" onCerrar={() => setSuperior(null)} onAltura={setAltura} inicial={1}>
      <PanelPerfil onNavegar={() => setSuperior(null)} />
    </Panel>
  ) : mostrandoOficial && oficial.data ? (
    <Panel key="oficial" titulo="Aviso oficial" subtitulo={`${oficial.data.boletin.institucion} · fuente del Estado`} onCerrar={cerrarOficial} onAltura={setAltura} inicial={1}>
      <PanelOficial d={oficial.data} />
    </Panel>
  ) : superior === 'centro' ? (
    <Panel key="centro" titulo="Centro de ayuda" subtitulo="Preguntas, soporte y sugerencias" onCerrar={() => setSuperior(null)} onAltura={setAltura} inicial={2}>
      <CentroAyuda pantalla={`Mapa · ${capa}${tarea ? ` · ${tarea}` : ''}`} onSOS={() => setSuperior('sos')} />
    </Panel>
  ) : null

  /* ─── Marcadores ─── */
  const elegidoMapa: Pt | null = seleccion ? seleccion.punto
    : tarea === 'reportar' && puntoReporte?.origen === 'manual' ? puntoReporte
      : tarea === 'ayuda' && origen?.origen === 'manual' ? origen : null

  const estadoGps = U.estado === 'denegado' || U.estado === 'no_disponible' ? 'bloqueado' : U.fix && U.seguir ? 'siguiendo' : U.fix ? 'libre' : 'apagado'
  const textoGps = estadoGps === 'siguiendo' ? 'Siguiendo tu ubicación. Toca para centrar.' : estadoGps === 'libre' ? 'Volver a seguir mi ubicación' : estadoGps === 'bloqueado' ? 'Ubicación no disponible. Toca para ver cómo activarla.' : 'Ir a mi ubicación'

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapaBase onListo={setMap} onClick={(p) => clic.current(p)} onPresionar={(p) => presionar.current(p)} />

      <CapaLluvia map={map} activa={capa === 'precipitaciones' && visible} datos={rejilla.data} periodo={periodo} hora={hora} opacidad={opacidad} />
      {capa === 'alertas' && <CapaAlertas map={map} reportes={reportes.data?.reportes ?? []} restricciones={restricciones.data?.restricciones ?? []} seleccionado={selId} onSeleccion={(id) => { setSelId(id); pedirTam(`rep-${id}`, 1) }} />}
      {(capa === 'rutas' || hayRutaPanel) && <CapaRuta map={map} ruta={R.ruta} sinAlternativa={R.sinAlternativa} pos={R.pos} resultados={resultados} resultadoElegido={elegido} onResultado={setElegido} alternativaVista={altVista} />}
      <CapaElegida map={map} punto={elegidoMapa} editable={!!seleccion} onMover={(p) => setSeleccion((s) => (s ? { ...s, punto: p } : s))} />
      {capa === 'precipitaciones' && punto && !elegidoMapa && <CapaElegida map={map} punto={punto} editable={false} etiqueta="Lugar consultado" />}
      <CapaOficial map={map} detalle={oficialId ? oficial.data : undefined} />
      <CapaYo map={map} fix={U.fix} seguir={U.seguir} onSeguir={U.setSeguir} onPulsar={() => setSuperior('ubic')} />

      {/* Columna izquierda: búsqueda, capas y panel (escritorio). En el celular el panel es una hoja inferior. */}
      <div className="pointer-events-none absolute inset-0 z-[600] md:right-auto md:flex md:w-[416px] md:flex-col md:gap-3 md:p-4">
        <div className={`pointer-events-auto absolute left-3 right-[68px] top-[max(0.75rem,env(safe-area-inset-top))] space-y-2 md:static md:inset-auto md:right-auto ${expandido ? 'hidden' : ''}`}>
          <Buscador onLugar={alLugar} />
          {!seleccion && <SelectorCapa capa={capa} onCapa={(c) => { setCapa(c); if (tarea) cerrarTarea() }} />}
          {aviso && <p role="status" className="flota flex items-start gap-2 rounded-2xl bg-toast p-3 text-sm font-semibold text-white"><span className="flex-1">{aviso}</span><button aria-label="Cerrar aviso" onClick={() => setAviso('')}><I.cerrar size={16} aria-hidden /></button></p>}
          {U.estado === 'denegado' && !aviso && !seleccion && <p role="note" className="flota flex items-start gap-2 rounded-2xl p-2.5 text-xs font-semibold"><I.sinRed size={14} className="mt-0.5 shrink-0" aria-hidden />Sin permiso de ubicación. Puedes elegir un lugar en el mapa.</p>}
        </div>
        {base}
        {arriba}
      </div>

      {/* Cuenta y ayuda: arriba a la derecha, fuera de la barra de búsqueda */}
      <div className={`pointer-events-none absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[650] flex flex-col items-center gap-2 ${expandido ? 'hidden' : ''}`}>
        <div className="pointer-events-auto"><MenuCuenta onPerfil={() => setSuperior('perfil')} /></div>
        <button className="flota pointer-events-auto grid h-12 w-12 place-items-center rounded-full" aria-label="Centro de ayuda y soporte" aria-pressed={superior === 'centro'} onClick={() => setSuperior(superior === 'centro' ? null : 'centro')}>
          <I.auriculares size={22} aria-hidden />
        </button>
        <Brujula map={map} />
      </div>

      <Atribucion escritorio={escritorio} altura={altura} />

      {/* Controles del mapa: se apoyan sobre el panel. Con el panel muy alto quedan solo Volver y SOS. */}
      <div className="pointer-events-none absolute right-3 z-[740] flex flex-col items-end gap-2.5 bottom-[var(--b)] md:bottom-4" style={{ ['--b' as string]: `${altura ? altura + 12 : 16}px` }}>
        {escritorio && (
          <div className="pointer-events-auto flex flex-col overflow-hidden rounded-2xl bg-papel shadow-flota">
            <button className="grid h-11 w-11 place-items-center hover:bg-fondo" aria-label="Acercar el mapa" onClick={() => map?.zoomIn()}><I.mas size={20} aria-hidden /></button>
            <span className="mx-2 h-px bg-linea" />
            <button className="grid h-11 w-11 place-items-center hover:bg-fondo" aria-label="Alejar el mapa" onClick={() => map?.zoomOut()}><I.menos size={20} aria-hidden /></button>
          </div>
        )}
        {!expandido && (
          <button
            className={`pointer-events-auto grid h-12 w-12 place-items-center rounded-full shadow-flota ${estadoGps === 'siguiendo' ? 'bg-ruta text-white' : estadoGps === 'libre' ? 'border-2 border-ruta bg-papel text-ruta' : 'bg-papel text-tinta'}`}
            aria-label={textoGps} title={textoGps} aria-pressed={estadoGps === 'siguiendo'}
            onClick={() => { if (estadoGps === 'bloqueado') { avisar(U.mensaje || 'No tienes la ubicación disponible. Actívala en los ajustes del navegador o elige un punto en el mapa.'); return } void irAMiUbicacion() }}
          >
            {estadoGps === 'bloqueado' ? <I.sinRed size={22} aria-hidden /> : <I.ubicacion size={22} aria-hidden />}
          </button>
        )}
        <button className="pointer-events-auto flex h-12 items-center gap-1.5 rounded-full bg-papel px-4 text-sm font-bold shadow-flota" aria-label="Volver al mapa: cierra el panel abierto" onClick={volver}>
          <I.mapa size={18} aria-hidden />Volver al mapa
        </button>
        <button
          className="pointer-events-auto flex h-14 items-center gap-2 rounded-full bg-grado-4 px-5 text-base font-extrabold text-white shadow-flota ring-2 ring-white active:scale-95"
          aria-label="SOS: números de emergencia" aria-pressed={superior === 'sos'} onClick={() => setSuperior(superior === 'sos' ? null : 'sos')}
        >
          <I.sos size={22} aria-hidden />SOS
        </button>
      </div>
    </div>
  )
}
