import { I } from '../../ui/iconos'
import { NIVELES, type NivelPeligro } from '../../utils/nivel'

/** Nivel de un boletín: icono + texto + color. Nunca solo color. */
export function BadgeNivel({ nivel, tamaño = 'md' }: { nivel: NivelPeligro; tamaño?: 'sm' | 'md' | 'lg' }) {
  const c = NIVELES[nivel]
  const Icono = nivel === 'bajo' ? I.ok : nivel === 'sin_datos' ? I.duda : I.alerta
  const t = { sm: 'text-xs px-2 py-0.5', md: 'text-sm px-2.5 py-1', lg: 'text-base px-3 py-1.5' }[tamaño]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-bold border ${c.claseFondo} ${c.claseTexto} ${c.claseBorde} ${t}`}>
      <Icono size={14} aria-hidden />
      {c.etiqueta}
    </span>
  )
}
