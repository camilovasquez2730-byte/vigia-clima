import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../hooks/useAuth'
import { accionDestinatario, crearDestinatario, listarDestinatarios } from '../services/api'

const NIVELES = [
  ['vigilancia', 'Vigilancia'],
  ['peligro_alto', 'Peligro alto'],
  ['peligro_muy_alto', 'Peligro muy alto'],
] as const

export function Destinatarios() {
  const { cargando, rol, correo } = useAuth()
  const qc = useQueryClient()
  const [f, setF] = useState({ institucion: '', cargo: '', correo: '', ubigeos: '', niveles: ['vigilancia'] as string[], esPrueba: false })
  const [msg, setMsg] = useState('')

  const lista = useQuery({ queryKey: ['destinatarios'], queryFn: listarDestinatarios, enabled: rol === 'admin' })
  const limpiar = (e: Error) => setMsg(e.message.replace(/^API \d+: /, '').replace(/[{}"]|error:/g, ''))
  const refrescar = () => qc.invalidateQueries({ queryKey: ['destinatarios'] })

  const crear = useMutation({
    mutationFn: () => crearDestinatario({ ...f, ubigeos: f.ubigeos.split(/[\s,;]+/).filter(Boolean) }),
    onSuccess: () => { setMsg('Guardado. Falta marcar el correo como verificado.'); setF({ ...f, institucion: '', cargo: '', correo: '', ubigeos: '' }); void refrescar() },
    onError: limpiar,
  })
  const accion = useMutation({
    mutationFn: (v: { id: string; a: 'verificar' | 'desactivar' | 'activar' }) => accionDestinatario(v.id, v.a),
    onSuccess: () => void refrescar(),
    onError: limpiar,
  })

  if (cargando) return <p className="p-6 text-apagado">Cargando…</p>
  if (!correo) return <Navigate to="/ingresar" replace />
  if (rol !== 'admin') return <p role="alert" className="p-6 font-semibold">Solo el administrador gestiona el directorio.</p>

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      <h2 className="text-2xl font-extrabold">Directorio de autoridades</h2>
      <p className="text-sm text-apagado">Aquí se registran quienes reciben los boletines por correo. Los datos son de personas: usa solo correos que te hayan autorizado.</p>

      <form className="tarjeta p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); setMsg(''); crear.mutate() }}>
        <h3 className="font-extrabold">Agregar</h3>
        <input className="campo" placeholder="Institución" required value={f.institucion} onChange={(e) => setF({ ...f, institucion: e.target.value })} />
        <input className="campo" placeholder="Cargo" value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} />
        <input className="campo" type="email" placeholder="Correo" required value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} />
        <input className="campo" placeholder="Jurisdicción (UBIGEO de 2, 4 o 6 dígitos, separados por coma)" required value={f.ubigeos} onChange={(e) => setF({ ...f, ubigeos: e.target.value })} />
        <fieldset className="flex gap-3 flex-wrap text-sm">
          <legend className="font-bold mb-1">Recibe desde el nivel</legend>
          {NIVELES.map(([v, t]) => (
            <label key={v} className="flex items-center gap-1.5 min-h-11">
              <input type="checkbox" checked={f.niveles.includes(v)} onChange={(e) => setF({ ...f, niveles: e.target.checked ? [...f.niveles, v] : f.niveles.filter((x) => x !== v) })} />{t}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2 text-sm min-h-11">
          <input type="checkbox" checked={f.esPrueba} onChange={(e) => setF({ ...f, esPrueba: e.target.checked })} />
          Es una dirección de prueba (recibe solo envíos de prueba)
        </label>
        {msg && <p role="status" className="text-sm font-semibold bg-marca-suave rounded-xl px-3 py-2">{msg}</p>}
        <button className="btn btn-marca w-full" disabled={crear.isPending}>Guardar</button>
      </form>

      {lista.data?.destinatarios.length === 0 && <div className="tarjeta p-6 text-center text-apagado">Aún no hay destinatarios.</div>}
      {lista.data?.destinatarios.map((d) => (
        <article key={d.id} className={`tarjeta p-4 space-y-2 ${d.activo ? '' : 'opacity-60'}`}>
          <p className="font-extrabold">{d.institucion} <span className="font-normal text-apagado">· {d.cargo}</span></p>
          <p className="text-sm break-all">{d.correo}</p>
          <p className="text-xs text-apagado">UBIGEO: {d.ubigeos.join(', ')} · Niveles: {d.niveles.join(', ')}</p>
          <div className="flex gap-2 flex-wrap text-xs font-bold">
            {d.esPrueba && <span className="bg-marca-suave rounded-full px-2.5 py-1">Prueba</span>}
            <span className={`rounded-full px-2.5 py-1 ${d.correoVerificado ? 'bg-ok-suave text-ok' : 'bg-fondo text-apagado'}`}>{d.correoVerificado ? 'Correo verificado' : 'Correo sin verificar'}</span>
            {!d.activo && <span className="bg-fondo rounded-full px-2.5 py-1">Inactivo</span>}
          </div>
          <div className="flex gap-2 flex-wrap">
            {!d.correoVerificado && <button className="btn" onClick={() => accion.mutate({ id: d.id, a: 'verificar' })}>Marcar verificado</button>}
            <button className="btn" onClick={() => accion.mutate({ id: d.id, a: d.activo ? 'desactivar' : 'activar' })}>{d.activo ? 'Desactivar' : 'Activar'}</button>
          </div>
        </article>
      ))}
    </div>
  )
}
