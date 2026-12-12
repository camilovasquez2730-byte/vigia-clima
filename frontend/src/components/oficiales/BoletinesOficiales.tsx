import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Buscador } from '../../paneles/Buscador'
import { useLugares } from '../../hooks/useLugares'
import { useOficiales } from '../../hooks/useOficiales'
import { useUbicacion } from '../../hooks/useUbicacion'
import { FENOMENOS, INSTITUCIONES, type Alcance } from '../../services/oficiales'
import { I } from '../../ui/iconos'
import { formatearFechaLima, tiempoTranscurrido } from '../../utils/fecha'
import { TarjetaOficial } from './TarjetaOficial'

type Ambito = 'zona' | 'region' | 'pais' | 'otro'
const AMBITOS: { id: Ambito; texto: string }[] = [{ id: 'zona', texto: 'Mi zona' }, { id: 'region', texto: 'Mi región' }, { id: 'pais', texto: 'Todo el Perú' }, { id: 'otro', texto: 'Otro lugar' }]
const NIVELES = [{ v: 0, t: 'Todos los niveles' }, { v: 2, t: 'Amarillo o más' }, { v: 3, t: 'Naranja o más' }, { v: 4, t: 'Solo rojo' }]

interface Otro { punto?: { lat: number; lon: number }; ubigeo?: string; nombre: string }

/**
 * Avisos y boletines publicados por instituciones del Estado (SENAMHI, PHISIS, INDECI).
 * No son predicciones de Vigía Clima ni reportes de personas: cada documento dice quién lo emite y trae el enlace al original.
 */
export function BoletinesOficiales() {
  const U = useUbicacion()
  const { lugares } = useLugares()
  const [params] = useSearchParams()
  const oficial = params.get('oficial') // viene de una notificación: se abre ese documento
  const [ambito, setAmbito] = useState<Ambito>(oficial ? 'pais' : 'zona')
  const [vista, setVista] = useState<'vigentes' | 'historicos'>('vigentes')
  const [inst, setInst] = useState('')
  const [fen, setFen] = useState('')
  const [nivel, setNivel] = useState(0)
  const [otro, setOtro] = useState<Otro | null>(null)
  const [abierto, setAbierto] = useState<string | null>(oficial)

  const gps = U.fix ? { lat: U.fix.lat, lon: U.fix.lon } : null
  const punto = ambito === 'otro' ? otro?.punto ?? null : ambito === 'pais' ? null : gps
  const ubigeo = ambito === 'otro' ? otro?.ubigeo ?? null : null
  const alcance: Alcance = ambito === 'otro' ? 'region' : ambito
  const falta = ambito !== 'pais' && !punto && !ubigeo

  const q = useOficiales({ alcance, vista, punto, ubigeo, inst: inst ? [inst] : undefined, fenomeno: fen ? [fen] : undefined, nivelMin: nivel || undefined }, !falta)
  const d = q.datos

  const ult = d?.estado.ultimaActualizacion
  const caidas = d?.estado.fuentesConFallas ?? []
  const nombreFuente = (id: string) => d?.fuentes.find((f) => f.id === id)?.nombre ?? id

  return (
    <section aria-labelledby="t-ofi" className="space-y-4">
      <div>
        <h2 id="t-ofi" className="titulo text-xl font-extrabold">Boletines oficiales</h2>
        <p className="text-sm text-apagado">Avisos y boletines de SENAMHI, PHISIS (ríos) e INDECI. Son documentos del Estado: no son predicciones de Vigía ni reportes de personas.</p>
      </div>

      <div className="segmentos" role="radiogroup" aria-label="Dónde buscar">
        {AMBITOS.map((a) => <button key={a.id} role="radio" aria-checked={ambito === a.id} className="segmento" onClick={() => setAmbito(a.id)}>{a.texto}</button>)}
      </div>

      {(ambito === 'zona' || ambito === 'region') && !gps && (
        <div className="tarjeta space-y-2 p-3 text-sm" role="status">
          <p>{U.estado === 'denegado' ? 'Tienes la ubicación bloqueada. Puedes elegir otro lugar o ver todo el Perú.' : 'Para ver los avisos de tu zona necesitamos saber dónde estás. Usamos tu ubicación solo para consultar y no la guardamos.'}</p>
          <div className="flex flex-wrap gap-2">
            {U.estado !== 'denegado' && <button className="btn btn-ruta" onClick={() => void U.iniciar()}><I.ubicacion size={16} aria-hidden />Usar mi ubicación</button>}
            <button className="btn" onClick={() => setAmbito('otro')}>Elegir otro lugar</button>
            <button className="btn" onClick={() => setAmbito('pais')}>Ver todo el Perú</button>
          </div>
        </div>
      )}

      {ambito === 'otro' && (
        <div className="tarjeta space-y-2 p-3">
          <p className="text-sm font-bold">Ubicación personalizada</p>
          <div className="relative z-10"><Buscador libre onLugar={(l) => setOtro({ punto: { lat: l.lat, lon: l.lon }, nombre: l.nombre })} /></div>
          {lugares.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Mis lugares guardados">
              {lugares.map((l) => <button key={l.id} className={`chip min-h-9 px-3 ${otro?.ubigeo === l.ubigeo ? 'border-ruta bg-ruta-suave text-ruta-oscuro' : ''}`} onClick={() => setOtro({ ubigeo: l.ubigeo, nombre: `${l.etiqueta}: ${l.distrito}` })}><I.casa size={12} aria-hidden />{l.etiqueta}</button>)}
            </div>
          )}
          {otro ? <p className="text-xs text-apagado">Mostrando avisos para: {otro.nombre}</p> : <p className="text-xs text-apagado">Busca un lugar o elige uno de tus lugares guardados.</p>}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="space-y-0.5 text-xs font-bold text-apagado">Institución
          <select className="campo !min-h-10 font-normal text-tinta" value={inst} onChange={(e) => setInst(e.target.value)}><option value="">Todas</option>{INSTITUCIONES.map((i) => <option key={i}>{i}</option>)}</select></label>
        <label className="space-y-0.5 text-xs font-bold text-apagado">Tipo de peligro
          <select className="campo !min-h-10 font-normal text-tinta" value={fen} onChange={(e) => setFen(e.target.value)}><option value="">Todos</option>{Object.entries(FENOMENOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="space-y-0.5 text-xs font-bold text-apagado">Gravedad
          <select className="campo !min-h-10 font-normal text-tinta" value={nivel} onChange={(e) => setNivel(Number(e.target.value))}>{NIVELES.map((n) => <option key={n.v} value={n.v}>{n.t}</option>)}</select></label>
        <label className="space-y-0.5 text-xs font-bold text-apagado">Mostrar
          <select className="campo !min-h-10 font-normal text-tinta" value={vista} onChange={(e) => setVista(e.target.value as 'vigentes' | 'historicos')}><option value="vigentes">Vigentes</option><option value="historicos">Históricos</option></select></label>
      </div>

      {d?.ubicacion && !falta && <p className="text-xs text-apagado">Ubicación usada: distrito de <b>{d.ubicacion.distrito}</b>, provincia de {d.ubicacion.provincia}, {d.ubicacion.departamento} (UBIGEO {d.ubicacion.ubigeo}){d.ubicacion.aproximada ? '. El punto quedó fuera de los límites simplificados y se tomó el distrito más cercano' : ''}.</p>}
      {d?.fueraDelPeru && <p role="alert" className="text-sm font-semibold">Ese lugar queda fuera del Perú.</p>}

      {/* Tres situaciones distintas: sin avisos, sin actualizar, sin cobertura */}
      {q.desdeGuardado && d && <p role="alert" className="flex items-start gap-2 rounded-xl bg-aviso-suave p-3 text-sm font-semibold"><I.sinRed size={18} className="mt-0.5 shrink-0" aria-hidden />No se pudo actualizar la información. Mostramos lo último que obtuvimos {tiempoTranscurrido(d.generadoEn)}.</p>}
      {!q.desdeGuardado && caidas.length > 0 && <p role="alert" className="flex items-start gap-2 rounded-xl bg-aviso-suave p-3 text-sm font-semibold"><I.sinRed size={18} className="mt-0.5 shrink-0" aria-hidden />No pudimos actualizar: {caidas.map(nombreFuente).join(', ')}. Mostramos lo último obtenido de esa fuente{ult ? `, con datos de ${tiempoTranscurrido(ult)}` : ''}.</p>}
      {q.isError && !d && <div role="alert" className="tarjeta p-4"><p className="font-bold">No pudimos consultar los boletines oficiales y no hay una copia guardada.</p><button className="btn btn-ruta mt-2" onClick={() => void q.refetch()}><I.actualizar size={16} aria-hidden />Reintentar</button></div>}
      {q.isLoading && !falta && <div className="space-y-2" aria-busy="true" aria-label="Cargando boletines oficiales"><div className="esqueleto h-28 w-full" /><div className="esqueleto h-28 w-full" /></div>}

      {d && d.estado.sinCoberturaGeografica > 0 && ambito === 'pais' && <p className="text-xs text-apagado">{d.estado.sinCoberturaGeografica} documento{d.estado.sinCoberturaGeografica > 1 ? 's' : ''} no trae{d.estado.sinCoberturaGeografica > 1 ? 'n' : ''} una cobertura geográfica que podamos leer. Revisa su documento original.</p>}

      {d && d.items.length === 0 && !q.isLoading && (
        <div className="tarjeta space-y-1 p-4 text-sm" role="status">
          <p className="font-bold">{vista === 'vigentes' ? 'No hay avisos oficiales vigentes según las fuentes consultadas.' : 'No hay avisos históricos con estos filtros.'}</p>
          <p className="text-apagado">{caidas.length ? 'Pero alguna fuente no se pudo actualizar, así que este resultado puede estar incompleto. ' : ''}Que no haya avisos no garantiza que no haya peligro. Si algo te preocupa, revisa la fuente oficial o llama al 115 (Defensa Civil).{ult ? ` Última consulta exitosa: ${formatearFechaLima(ult, 'dd/MM/yyyy HH:mm')} (hora de Lima).` : ''}</p>
        </div>
      )}

      <div className="space-y-3" aria-live="polite">
        {d?.items.map((b) => <TarjetaOficial key={b.id} b={b} abierto={abierto === b.id} onAbrir={() => setAbierto(abierto === b.id ? null : b.id)} />)}
        {d && d.total > d.items.length && <p className="text-xs text-apagado">Mostrando {d.items.length} de {d.total}. Usa los filtros para acotar.</p>}
      </div>

      {d && (
        <details className="tarjeta p-3 text-sm">
          <summary className="cursor-pointer font-bold">Fuentes consultadas</summary>
          <ul className="mt-2 space-y-1">
            {d.fuentes.map((f) => <li key={f.id}><b>{f.nombre}</b>: {f.ultimoExito ? `actualizado ${tiempoTranscurrido(f.ultimoExito)}` : 'sin consulta exitosa todavía'}{f.errores > 0 ? ` · último intento falló (${f.errores}) y se conserva lo anterior` : ''}</li>)}
          </ul>
          <p className="mt-2 text-[11px] text-apagado">Se consultan cada 5 minutos. SENAMHI y PHISIS por su servicio público de mapas (WFS); INDECI por su canal RSS. Vigía no genera ni modifica estos avisos.</p>
        </details>
      )}

      <Link to="/perfil" className="tarjeta flex min-h-14 items-center gap-3 p-3 hover:bg-fondo">
        <I.campana size={20} className="shrink-0 text-ruta-oscuro" aria-hidden />
        <span className="min-w-0 flex-1"><span className="block font-extrabold">Notificaciones y lugares guardados</span><span className="block text-xs text-apagado">Elige qué avisos recibir en tu teléfono y de qué lugares.</span></span>
        <I.derecha size={18} className="shrink-0 text-apagado" aria-hidden />
      </Link>
    </section>
  )
}
