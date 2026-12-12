import { useQuery } from '@tanstack/react-query'
import { direccionesDeFotos } from '../../services/fotos'

/** Fotos de un reporte. Las direcciones son temporales (5 min), por eso se piden al abrirlo. */
export function FotosReporte({ id, cantidad }: { id: string; cantidad: number }) {
  const { data, isLoading, error } = useQuery({ queryKey: ['fotos', id], queryFn: () => direccionesDeFotos(id), enabled: cantidad > 0, staleTime: 4 * 60_000, retry: 1 })
  if (cantidad === 0) return null
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-bold text-apagado">Fotos de quien reportó · sin verificar</p>
      {isLoading && <p className="text-xs text-apagado animate-pulse">Cargando fotos…</p>}
      {error && <p className="text-xs text-apagado">No se pudieron cargar las fotos.</p>}
      <ul className="flex gap-2 overflow-x-auto">
        {data?.map((u, i) => (
          <li key={u} className="shrink-0">
            <a href={u} target="_blank" rel="noopener noreferrer" aria-label={`Abrir foto ${i + 1} en grande`}>
              <img src={u} alt={`Foto ${i + 1} enviada por quien reportó`} loading="lazy" className="w-28 h-28 object-cover rounded-xl border border-linea" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
