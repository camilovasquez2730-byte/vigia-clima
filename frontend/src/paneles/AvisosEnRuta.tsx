import { useQuery } from '@tanstack/react-query'
import { NivelOficial } from '../components/oficiales/TarjetaOficial'
import { cruzarRuta } from '../services/oficiales'
import { I } from '../ui/iconos'

/** ¿La ruta atraviesa áreas con aviso oficial vigente? Es una advertencia de zona, no un bloqueo de la vía. */
export function AvisosEnRuta({ geometria }: { geometria: [number, number][] | undefined }) {
  // Se envían como mucho 200 puntos de la ruta; la consulta no lleva datos de la persona
  const puntos = geometria && geometria.length > 1 ? muestrear(geometria, 200) : null
  const q = useQuery({ queryKey: ['oficiales-ruta', puntos?.length, puntos?.[0], puntos?.[puntos.length - 1]], queryFn: () => cruzarRuta(puntos!), enabled: !!puntos, staleTime: 5 * 60_000, retry: 0 })
  if (!q.data || q.data.cruces.length === 0) return null
  return (
    <div className="space-y-1.5 rounded-2xl border-2 border-grado-3 bg-alerta-suave p-3 text-sm" role="note">
      <p className="flex items-center gap-1.5 font-extrabold"><I.alerta size={16} aria-hidden />Tu ruta cruza áreas con aviso oficial</p>
      <ul className="space-y-1">{q.data.cruces.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-1.5"><NivelOficial nombre={c.nivelOficial} orden={c.nivelOrden} pequeño /><span className="font-bold">{c.institucion}: {c.titulo}</span></li>)}</ul>
      <p className="text-xs">{q.data.nota}</p>
    </div>
  )
}

function muestrear(g: [number, number][], max: number): [number, number][] {
  const paso = Math.max(1, Math.ceil(g.length / max))
  const s = g.filter((_, i) => i % paso === 0 || i === g.length - 1)
  return s.map(([lat, lon]) => [Math.round(lon * 1e3) / 1e3, Math.round(lat * 1e3) / 1e3] as [number, number])
}
