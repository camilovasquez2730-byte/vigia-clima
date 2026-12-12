import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../hooks/useAuth'
import { cambiarEstado, ESTADOS, listarSolicitudes, TIPOS, type EstadoSolicitud, type SolicitudAdmin } from '../services/soporte'
import { formatearFechaLima } from '../utils/fecha'

const ORDEN: EstadoSolicitud[] = ['nuevo', 'en_revision', 'resuelto', 'descartado']

export function SoporteAdmin() {
  const { cargando, rol, correo } = useAuth()
  const [filtro, setFiltro] = useState<EstadoSolicitud | 'todos'>('nuevo')
  const lista = useQuery({ queryKey: ['soporte-admin'], queryFn: listarSolicitudes, enabled: rol === 'admin' || rol === 'analista' })

  if (cargando) return <p className="p-6 text-apagado">Cargando…</p>
  if (!correo) return <Navigate to="/ingresar" replace />
  if (rol !== 'admin' && rol !== 'analista') return <p role="alert" className="p-6 font-semibold">Solo administradores y analistas ven las solicitudes de soporte.</p>

  const todas = lista.data?.solicitudes ?? []
  const visibles = filtro === 'todos' ? todas : todas.filter((s) => s.estado === filtro)
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h2 className="titulo text-2xl font-extrabold">Solicitudes de soporte</h2>
      <p className="text-sm text-apagado">Las últimas 100 solicitudes. Lo que escribas como respuesta lo ve quien consulte su número de seguimiento. No es un canal de emergencias.</p>
      <div className="segmentos" role="radiogroup" aria-label="Filtrar por estado">
        {(['todos', ...ORDEN] as const).map((e) => (
          <button key={e} role="radio" aria-checked={filtro === e} className="segmento" onClick={() => setFiltro(e)}>
            {e === 'todos' ? 'Todas' : ESTADOS[e]} <span className="cifra text-xs">({e === 'todos' ? todas.length : todas.filter((s) => s.estado === e).length})</span>
          </button>
        ))}
      </div>
      {lista.isLoading && <div className="esqueleto h-24 w-full" aria-busy="true" />}
      {lista.isError && <p role="alert" className="text-sm font-semibold text-error">{(lista.error as Error).message} <button className="underline" onClick={() => void lista.refetch()}>Reintentar</button></p>}
      {lista.data && visibles.length === 0 && <p className="rounded-xl bg-fondo p-4 text-sm text-apagado">No hay solicitudes en este estado.</p>}
      <ul className="space-y-3">{visibles.map((s) => <li key={s.codigo}><Tarjeta s={s} /></li>)}</ul>
    </div>
  )
}

function Tarjeta({ s }: { s: SolicitudAdmin }) {
  const qc = useQueryClient()
  const [resp, setResp] = useState(s.respuesta ?? '')
  const [msg, setMsg] = useState('')
  const m = useMutation({
    mutationFn: (estado: EstadoSolicitud) => cambiarEstado(s.codigo, estado, resp.trim() || undefined),
    onSuccess: () => { setMsg('Guardado.'); void qc.invalidateQueries({ queryKey: ['soporte-admin'] }) },
    onError: (e: Error) => setMsg(e.message),
  })
  return (
    <article className="tarjeta space-y-2 p-4">
      <header className="flex flex-wrap items-center gap-2">
        <span className="cifra font-extrabold">{s.codigo}</span>
        <span className="chip">{TIPOS.find((t) => t.id === s.tipo)?.titulo ?? s.tipo}</span>
        <span className="chip border-ruta bg-ruta-suave text-ruta-oscuro">{ESTADOS[s.estado]}</span>
        <span className="ml-auto text-xs text-apagado">{formatearFechaLima(s.creadoEn)}</span>
      </header>
      <h3 className="font-extrabold">{s.asunto}</h3>
      <p className="whitespace-pre-wrap text-sm">{s.mensaje}</p>
      <p className="text-xs text-apagado">
        Correo: {s.correo ?? 'no indicó'} · Pantalla: {s.contexto.pantalla || '—'} · Versión {s.contexto.version || '—'} · {s.contexto.dispositivo || '—'} · {s.contexto.enLinea === false ? 'sin conexión' : 'con conexión'}
      </p>
      {s.capturas.length > 0 && (
        <ul className="flex flex-wrap gap-2">{s.capturas.map((u, i) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt={`Captura ${i + 1} de ${s.codigo}`} className="h-20 w-20 rounded-xl border border-linea object-cover" /></a></li>)}</ul>
      )}
      <label className="block text-sm font-bold" htmlFor={`r-${s.codigo}`}>Respuesta pública</label>
      <textarea id={`r-${s.codigo}`} className="campo !h-auto py-2" rows={2} maxLength={1000} value={resp} onChange={(e) => setResp(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {ORDEN.filter((e) => e !== s.estado).map((e) => <button key={e} className="btn !min-h-10" disabled={m.isPending} onClick={() => m.mutate(e)}>Marcar: {ESTADOS[e]}</button>)}
      </div>
      {msg && <p role="status" className="text-xs font-semibold">{msg}</p>}
    </article>
  )
}
