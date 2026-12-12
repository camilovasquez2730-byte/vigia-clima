import { useEffect, useRef, useState } from 'react'
import { Camera, FolderOpen, Image as Imagen, X } from 'lucide-react'
import { aJpeg } from '../../utils/imagen'

export interface FotoLocal { id: string; blob: Blob; vista: string }
export const MAX_FOTOS = 3

interface Props { fotos: FotoLocal[]; onChange: (f: FotoLocal[]) => void; deshabilitado?: boolean }

/**
 * Tres formas de agregar una foto:
 * - Tomar foto: abre la cámara del celular.
 * - Galería: la fototeca del celular.
 * - Archivos: el explorador de archivos.
 * En una computadora, "Tomar foto" abre el selector de archivos.
 */
export function SelectorFotos({ fotos, onChange, deshabilitado }: Props) {
  const camara = useRef<HTMLInputElement>(null)
  const galeria = useRef<HTMLInputElement>(null)
  const archivos = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [procesando, setProcesando] = useState(false)
  const actuales = useRef(fotos)
  actuales.current = fotos

  // Libera las vistas previas al salir
  useEffect(() => () => actuales.current.forEach((f) => URL.revokeObjectURL(f.vista)), [])

  async function agregar(lista: FileList | null) {
    if (!lista || lista.length === 0) return
    setError('')
    setProcesando(true)
    const nuevas: FotoLocal[] = []
    let aviso = ''
    for (const archivo of Array.from(lista).slice(0, MAX_FOTOS - fotos.length)) {
      try {
        const blob = await aJpeg(archivo)
        nuevas.push({ id: crypto.randomUUID(), blob, vista: URL.createObjectURL(blob) })
      } catch (e) {
        aviso = (e as Error).message
      }
    }
    if (lista.length > MAX_FOTOS - fotos.length) aviso = aviso || `Máximo ${MAX_FOTOS} fotos por reporte.`
    setError(aviso)
    setProcesando(false)
    if (nuevas.length) onChange([...fotos, ...nuevas])
  }

  function quitar(f: FotoLocal) {
    URL.revokeObjectURL(f.vista)
    onChange(fotos.filter((x) => x.id !== f.id))
  }

  const lleno = fotos.length >= MAX_FOTOS
  const inactivo = deshabilitado || procesando || lleno
  const alElegir = (e: React.ChangeEvent<HTMLInputElement>) => { void agregar(e.target.files); e.target.value = '' } // permite elegir la misma foto otra vez

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-bold mb-1">Fotos <span className="font-normal text-apagado">(opcional, hasta {MAX_FOTOS})</span></legend>

      <div className="grid grid-cols-3 gap-2">
        <button type="button" className="btn !min-h-14 !flex-col !gap-0 !px-1 !text-xs" disabled={inactivo} onClick={() => camara.current?.click()}><Camera className="w-5 h-5" />Tomar foto</button>
        <button type="button" className="btn !min-h-14 !flex-col !gap-0 !px-1 !text-xs" disabled={inactivo} onClick={() => galeria.current?.click()}><Imagen className="w-5 h-5" />Galería</button>
        <button type="button" className="btn !min-h-14 !flex-col !gap-0 !px-1 !text-xs" disabled={inactivo} onClick={() => archivos.current?.click()}><FolderOpen className="w-5 h-5" />Archivos</button>
      </div>

      <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" onChange={alElegir} aria-label="Tomar una foto con la cámara" />
      <input ref={galeria} type="file" accept="image/*" multiple className="hidden" onChange={alElegir} aria-label="Elegir fotos de la galería" />
      <input ref={archivos} type="file" accept=".jpg,.jpeg,.png,.webp,.heic,.heif" multiple className="hidden" onChange={alElegir} aria-label="Elegir fotos desde archivos" />

      {procesando && <p className="text-xs text-apagado animate-pulse">Preparando la foto…</p>}
      {error && <p role="alert" className="text-xs font-semibold text-error">{error}</p>}

      {fotos.length > 0 && (
        <ul className="flex gap-2">
          {fotos.map((f, i) => (
            <li key={f.id} className="relative">
              <img src={f.vista} alt={`Foto ${i + 1} del reporte`} className="w-20 h-20 object-cover rounded-xl border border-linea" />
              <button type="button" onClick={() => quitar(f)} aria-label={`Quitar foto ${i + 1}`} className="absolute -top-2 -right-2 bg-toast text-white rounded-full w-7 h-7 grid place-items-center"><X className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-apagado">Las fotos se reducen y se les borran los datos ocultos (como el GPS). Cualquier persona con la app podrá verlas mientras el reporte esté vigente. No subas rostros ni datos personales.</p>
    </fieldset>
  )
}
