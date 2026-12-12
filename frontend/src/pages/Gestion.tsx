import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { accionBoletin, boletinesGestion, enviarBoletin, enviosDeBoletin, generarBoletin } from '../services/api'
import type { BoletinApi } from '../types/boletin'
import { TarjetaBoletin } from './Boletines'

const UBICACIONES = [
  ['140101', 'Chiclayo'], ['140301', 'Lambayeque'], ['140201', 'Ferreñafe'],
  ['200101', 'Piura'], ['200601', 'Sullana'], ['200701', 'Talara'],
  ['060101', 'Cajamarca'], ['060901', 'Jaén'], ['060301', 'Chota'],
] as const

/** Qué botones mostrar. Es solo comodidad: el backend decide si la acción se permite. */
function accionesPara(b: BoletinApi, rol: string): [string, string][] {
  const a: [string, string][] = []
  if (b.estado === 'borrador') a.push(['pedir_revision', 'Pedir revisión'])
  if (b.estado === 'en_revision') {
    a.push(['devolver', 'Devolver a borrador'])
    if (rol === 'admin') a.push(['aprobar', 'Aprobar y publicar'])
  }
  if (b.estado === 'aprobado' && rol === 'admin') a.push(['marcar_enviado', 'Marcar como enviado'])
  if (['borrador', 'en_revision', 'aprobado', 'enviado'].includes(b.estado)) a.push(['cancelar', 'Cancelar'])
  return a
}

const TEXTO_ENVIO: Record<string, string> = {
  en_cola: 'En cola',
  enviando: 'Enviando',
  aceptado_ses: 'Aceptado por SES (aún sin confirmar entrega)',
  entregado: 'Entregado',
  rebote: 'Rebotó',
  queja: 'Marcado como spam',
  error: 'Error',
}

/** Estado de cada correo. "Aceptado por SES" no significa "entregado". */
function Envios({ codigo }: { codigo: string }) {
  const { data, isLoading, refetch, isFetching } = useQuery({ queryKey: ['envios', codigo], queryFn: () => enviosDeBoletin(codigo) })
  if (isLoading) return <p className="text-xs text-apagado">Cargando envíos…</p>
  return (
    <div className="bg-fondo rounded-xl p-3 space-y-1 w-full">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold">Correos de este boletín</p>
        <button className="text-xs font-bold underline" onClick={() => void refetch()} disabled={isFetching}>Actualizar</button>
      </div>
      {data?.envios.length === 0 && <p className="text-xs text-apagado">Todavía no se envió nada.</p>}
      {data?.envios.map((e, i) => (
        <p key={i} className="text-xs">{e.correo} · v{e.version} · {e.modo === 'prueba' ? 'prueba' : 'operativo'} · <b>{TEXTO_ENVIO[e.estado] ?? e.estado}</b>{e.detalle ? ` (${e.detalle})` : ''}</p>
      ))}
    </div>
  )
}

export function Gestion() {
  const { cargando, rol, correo } = useAuth()
  const qc = useQueryClient()
  const [ubigeo, setUbigeo] = useState<string>(UBICACIONES[0][0])
  const [mensaje, setMensaje] = useState('')

  const lista = useQuery({ queryKey: ['gestion'], queryFn: boletinesGestion, enabled: rol !== 'visitante' })
  const refrescar = () => qc.invalidateQueries({ queryKey: ['gestion'] })
  const alFallar = (e: Error) => setMensaje(e.message.replace(/^API \d+: /, '').replace(/[{}"]|error:/g, ''))

  const generar = useMutation({ mutationFn: () => generarBoletin(ubigeo), onSuccess: () => { setMensaje('Borrador creado.'); void refrescar() }, onError: alFallar })
  const enviar = useMutation({
    mutationFn: (v: { c: string; modo: 'prueba' | 'operativo' }) => enviarBoletin(v.c, v.modo),
    onSuccess: (r, v) => {
      setMensaje(r.sinDestinatario ? 'No hay destinatarios que cumplan: revisa jurisdicción, nivel, correo verificado y si es de prueba.' : `Se pusieron ${r.encolados} correos en cola. Ya enviados antes: ${r.yaEnviados}.`)
      void qc.invalidateQueries({ queryKey: ['envios', v.c] })
    },
    onError: alFallar,
  })
  const actuar = useMutation({ mutationFn: (v: { c: string; a: string }) => accionBoletin(v.c, v.a), onSuccess: () => { setMensaje(''); void refrescar() }, onError: alFallar })

  if (cargando) return <p className="p-6 text-apagado">Cargando…</p>
  if (!correo) return <Navigate to="/ingresar" replace />
  if (rol === 'visitante') return <p role="alert" className="p-6 font-semibold">Tu cuenta no tiene permisos de analista ni de administrador.</p>

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold">Gestión de boletines</h2>
        <p className="text-sm text-apagado">Sesión: {correo} · Rol: {rol === 'admin' ? 'Administrador' : 'Analista'}</p>
      </div>

      <div className="tarjeta p-4 space-y-3">
        <h3 className="font-extrabold">Crear borrador desde el pronóstico actual</h3>
        <div className="flex gap-2 flex-wrap">
          <select className="campo flex-1 min-w-[10rem]" value={ubigeo} onChange={(e) => setUbigeo(e.target.value)} aria-label="Ubicación">
            {UBICACIONES.map(([u, n]) => <option key={u} value={u}>{n}</option>)}
          </select>
          <button className="btn btn-marca" disabled={generar.isPending} onClick={() => generar.mutate()}>Crear borrador</button>
        </div>
        <p className="text-xs text-apagado">Solo se crea si el nivel es vigilancia o más y los datos están vigentes.</p>
      </div>

      {mensaje && <p role="status" className="text-sm font-semibold bg-marca-suave rounded-xl px-3 py-2">{mensaje}</p>}
      {lista.isLoading && <p className="text-apagado">Cargando…</p>}
      {lista.data?.boletines.length === 0 && <div className="tarjeta p-6 text-center text-apagado">Aún no hay boletines. Se crea un borrador cuando el pronóstico supera los umbrales configurados.</div>}
      {lista.data?.boletines.map((b) => (
        <TarjetaBoletin
          key={b.codigo}
          b={b}
          acciones={
            <>
              {accionesPara(b, rol).map(([a, t]) => (
                <button key={a} className={`btn ${a === 'aprobar' ? 'btn-tinta' : ''}`} disabled={actuar.isPending} onClick={() => actuar.mutate({ c: b.codigo, a })}>{t}</button>
              ))}
              {rol === 'admin' && !['cancelado', 'vencido'].includes(b.estado) && (
                <button className="btn" disabled={enviar.isPending} onClick={() => enviar.mutate({ c: b.codigo, modo: 'prueba' })}>Enviar prueba</button>
              )}
              {rol === 'admin' && b.estado === 'aprobado' && !b.esSimulado && (
                <button className="btn btn-tinta" disabled={enviar.isPending} onClick={() => { if (window.confirm('Esto envía el boletín por correo a las autoridades registradas. ¿Continuar?')) enviar.mutate({ c: b.codigo, modo: 'operativo' }) }}>Enviar a autoridades</button>
              )}
              <Envios codigo={b.codigo} />
            </>
          }
        />
      ))}
    </div>
  )
}
