import { useState } from 'react'
import { NivelOficial, TarjetaOficial } from '../components/oficiales/TarjetaOficial'
import type { DetalleOficial } from '../services/oficiales'

/** Un aviso oficial sobre el mapa: su tarjeta completa, la leyenda de niveles y una advertencia sobre la precisión del área. */
export function PanelOficial({ d }: { d: DetalleOficial }) {
  const [abierto, setAbierto] = useState(true)
  const niveles = [...new Set(d.areas.features.map((f) => f.properties.nivelOrden))].sort()
  return (
    <div className="space-y-3">
      <TarjetaOficial b={d.boletin} abierto={abierto} onAbrir={() => setAbierto(!abierto)} />
      {niveles.length > 0 && (
        <div className="tarjeta space-y-1.5 p-3 text-sm"><p className="font-bold">Áreas dibujadas en el mapa</p>
          <div className="flex flex-wrap gap-1.5">{niveles.map((n) => <NivelOficial key={n} nombre={d.areas.features.find((f) => f.properties.nivelOrden === n)!.properties.nivelOficial} orden={n} pequeño />)}</div>
          <p className="text-xs text-apagado">{d.geometriaSimplificada}</p>
        </div>
      )}
      {d.distritos.length > 0 && d.boletin.fuente !== 'senamhi_met' && <p className="text-xs text-apagado">Lugar indicado por la fuente: {d.distritos.slice(0, 3).join(' · ')}</p>}
    </div>
  )
}
