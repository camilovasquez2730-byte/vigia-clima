import { I } from '../ui/iconos'

export type Capa = 'precipitaciones' | 'alertas' | 'rutas'

const CAPAS = [
  { id: 'precipitaciones', texto: 'Precipitaciones', icono: I.lluvia },
  { id: 'alertas', texto: 'Alertas', icono: I.alerta },
  { id: 'rutas', texto: 'Rutas', icono: I.navegar },
] as const

/** La capa activa decide qué se dibuja, qué leyenda se ve y qué controles hay. */
export function SelectorCapa({ capa, onCapa }: { capa: Capa; onCapa: (c: Capa) => void }) {
  return (
    <div className="flota segmentos segmentos-compactos !rounded-2xl" role="radiogroup" aria-label="Capa del mapa">
      {CAPAS.map(({ id, texto, icono: Icono }) => (
        <button key={id} role="radio" aria-checked={capa === id} className="segmento !min-h-11" onClick={() => onCapa(id)}>
          <Icono size={16} aria-hidden />{texto}
        </button>
      ))}
    </div>
  )
}
