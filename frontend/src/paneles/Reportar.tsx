import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { SelectorFotos, type FotoLocal } from '../components/reporte/SelectorFotos'
import { crearReporte } from '../services/api'
import { subirFotos } from '../services/fotos'
import { ClimaTarjetaMini } from './ClimaMini'
import { GRADOS, TIPOS_REPORTE, type Grado, type TipoReporte } from '../types/reporte'
import { I } from '../ui/iconos'
import { Panel } from '../ui/Panel'
import { formatoCoord } from '../utils/coordenadas'

interface Props {
  /** Lugar del reporte. "gps" es tu ubicación actual; "manual" es un lugar elegido en el mapa. */
  punto: { lat: number; lon: number; origen: 'gps' | 'manual' } | null
  onUbicacion: () => void
  onSeleccionar: () => void
  onEnviado: (mensaje: string) => void
  onCerrar: () => void
  onAltura?: (px: number) => void
  oculto: boolean
  gpsDisponible: boolean
}

/** Formulario de reporte. El lugar sale de tu GPS, del mapa (tocar o pulsación larga) o de "Seleccionar en el mapa". */
export function Reportar({ punto, onUbicacion, onSeleccionar, onEnviado, onCerrar, onAltura, oculto, gpsDisponible }: Props) {
  const qc = useQueryClient()
  const [grado, setGrado] = useState<Grado | null>(null)
  const [tipo, setTipo] = useState<TipoReporte | null>(null)
  const [fotos, setFotos] = useState<FotoLocal[]>([])
  const fotosRef = useRef(fotos)
  fotosRef.current = fotos
  useEffect(() => () => fotosRef.current.forEach((f) => URL.revokeObjectURL(f.vista)), [])

  const enviar = useMutation({
    // Primero se crea el reporte (la alerta no se pierde) y después se suben las fotos.
    mutationFn: async () => {
      const r = await crearReporte(tipo!, grado!, punto!.lat, punto!.lon)
      if (fotos.length === 0) return { r, res: null, omitidas: false }
      if (r.duplicado) return { r, res: null, omitidas: true }
      const res = await subirFotos(r.reporte.id, fotos.map((f) => f.blob)).catch((e: Error) => ({ subidas: 0, errores: [e.message || 'No se pudieron subir las fotos.'] }))
      return { r, res, omitidas: false }
    },
    onSuccess: ({ r, res, omitidas }) => {
      let t = r.duplicado ? 'Ya había un reporte igual aquí. Lo contamos como confirmación.' : 'Gracias. Tu reporte ya se ve en el mapa.'
      if (omitidas) t += ' Tus fotos no se adjuntaron porque el reporte original es de otra persona.'
      if (res && res.subidas > 0) t += ` Se subieron ${res.subidas} foto${res.subidas > 1 ? 's' : ''}.`
      if (res && res.errores.length) t += ` ${res.errores[0]}`
      void qc.invalidateQueries({ queryKey: ['reportes'] })
      void qc.invalidateQueries({ queryKey: ['fotos'] })
      onEnviado(t)
    },
  })

  const falta = [!punto && 'marcar el lugar', !grado && 'elegir la gravedad', !tipo && 'elegir qué ves'].filter(Boolean)
  const pie = (
    <>
      {enviar.isError && <p role="alert" className="mb-2 text-sm font-semibold text-error">{(enviar.error as Error).message.replace(/^API \d+: /, '').replace(/[{}"]|error:/g, '')}</p>}
      <button className="btn btn-ruta w-full !min-h-12" disabled={falta.length > 0 || enviar.isPending} onClick={() => enviar.mutate()}>
        {enviar.isPending ? (fotos.length ? 'Enviando reporte y fotos…' : 'Enviando…') : 'Enviar reporte'}
      </button>
      {falta.length > 0 && <p className="mt-1 text-center text-xs text-apagado">Falta: {falta.join(', ')}.</p>}
      <p className="mt-1 text-center text-[11px] text-apagado">Es una observación tuya, sin verificar. No es un aviso oficial.</p>
    </>
  )
  return (
    <Panel titulo="Reportar" subtitulo="Lo que ves en este momento" onCerrar={onCerrar} onAltura={onAltura} inicial={2} oculto={oculto} pie={pie}>
    <div className="space-y-4">
      <section className="space-y-2" aria-label="Lugar del reporte">
        <p className="flex items-center gap-2 rounded-xl bg-ruta-suave p-3 text-sm font-bold text-ruta-oscuro"><I.mira size={18} className="shrink-0" aria-hidden />
          {punto ? <span>{punto.origen === 'gps' ? 'Lugar: tu ubicación actual' : 'Lugar: ubicación elegida en el mapa'}<span className="cifra block text-xs font-semibold">{formatoCoord(punto, 5)}</span></span> : 'Elige dónde lo ves: toca el mapa o usa una de estas opciones.'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={onUbicacion}><I.ubicacion size={16} aria-hidden />{gpsDisponible ? 'Mi ubicación' : 'Activar mi ubicación'}</button>
          <button className="btn" onClick={onSeleccionar}><I.mira size={16} aria-hidden />Seleccionar en el mapa</button>
        </div>
      </section>

      <fieldset>
        <legend className="mb-1 text-sm font-bold">¿Qué tan grave es? <span className="font-normal text-apagado">(según tú)</span></legend>
        <div className="grid grid-cols-4 gap-2">
          {GRADOS.map((g) => (
            <button key={g.grado} type="button" aria-pressed={grado === g.grado} onClick={() => setGrado(g.grado)}
              className="btn !min-h-16 !flex-col !gap-0 !px-1 !text-xs" style={grado === g.grado ? { background: g.color, borderColor: g.color, color: '#fff' } : { borderColor: g.color, borderWidth: 2 }}>
              <span className="cifra text-xl font-extrabold">{g.grado}</span>{g.etiqueta}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-bold">¿Qué estás viendo?</legend>
        <div className="grid grid-cols-2 gap-2">
          {TIPOS_REPORTE.map((t) => {
            const Icono = I[t.icono]
            return (
              <button key={t.tipo} type="button" aria-pressed={tipo === t.tipo} disabled={enviar.isPending} onClick={() => setTipo(t.tipo)}
                className={`btn !min-h-16 !flex-col !gap-1 !text-sm ${tipo === t.tipo ? '!border-ruta !bg-ruta-suave !text-ruta-oscuro' : ''}`}>
                <Icono size={22} aria-hidden />{t.etiqueta}
              </button>
            )
          })}
        </div>
      </fieldset>

      <SelectorFotos fotos={fotos} onChange={setFotos} deshabilitado={enviar.isPending} />
      {punto && <ClimaTarjetaMini punto={punto} />}

    </div>
    </Panel>
  )
}
