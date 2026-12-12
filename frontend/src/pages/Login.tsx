import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { destinoTrasIngresar } from '../hooks/useCuenta'

type Paso = 'ingreso' | 'nueva' | 'registro' | 'codigo'

export function Login() {
  const { ingresar, definirClave, registrar, confirmarRegistro } = useAuth()
  const ir = useNavigate()
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [nueva, setNueva] = useState('')
  const [codigo, setCodigo] = useState('')
  const [params] = useSearchParams()
  const [paso, setPaso] = useState<Paso>(params.get('modo') === 'registro' ? 'registro' : 'ingreso')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setOcupado(true)
    let r: string
    if (paso === 'ingreso') r = await ingresar(correo, clave)
    else if (paso === 'nueva') r = await definirClave(nueva)
    else if (paso === 'registro') r = await registrar(correo, clave)
    else r = await confirmarRegistro(correo, codigo, clave)
    setOcupado(false)
    if (r === 'ok') ir(destinoTrasIngresar(), { replace: true }) // se retoma lo que la persona intentaba hacer
    else if (r === 'nueva_clave') setPaso('nueva')
    else if (r === 'codigo') setPaso('codigo')
    else setError(r)
  }

  const titulo = { ingreso: 'Ingresar', nueva: 'Crea tu contraseña', registro: 'Crear cuenta', codigo: 'Revisa tu correo' }[paso]
  const boton = { ingreso: 'Ingresar', nueva: 'Guardar y entrar', registro: 'Crear cuenta', codigo: 'Confirmar' }[paso]

  return (
    <div className="max-w-md mx-auto px-4 py-8">
      <form onSubmit={enviar} className="tarjeta p-6 space-y-4">
        <h2 className="text-2xl font-extrabold">{titulo}</h2>
        {paso === 'ingreso' && <p className="text-sm text-apagado">Con tu cuenta puedes reportar lo que ves y confirmar reportes de otras personas.</p>}
        {paso === 'registro' && <p className="text-sm text-apagado">Cuenta de ciudadano. Te enviaremos un código a tu correo.</p>}
        {paso === 'codigo' && <p className="text-sm text-apagado">Enviamos un código de 6 dígitos a {correo}. Puede tardar un minuto. Mira también en spam.</p>}
        {paso === 'nueva' && <p className="text-sm text-apagado">Es tu primer ingreso. Elige una contraseña nueva de al menos 12 caracteres.</p>}

        {(paso === 'ingreso' || paso === 'registro') && (
          <>
            <label className="block text-sm font-semibold">
              Correo
              <input className="campo mt-1" type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
            </label>
            <label className="block text-sm font-semibold">
              Contraseña {paso === 'registro' && <span className="font-normal text-apagado">(12 o más, con mayúscula, minúscula y número)</span>}
              <input className="campo mt-1" type="password" autoComplete={paso === 'registro' ? 'new-password' : 'current-password'} minLength={paso === 'registro' ? 12 : undefined} required value={clave} onChange={(e) => setClave(e.target.value)} />
            </label>
          </>
        )}
        {paso === 'codigo' && (
          <label className="block text-sm font-semibold">
            Código
            <input className="campo mt-1" inputMode="numeric" autoComplete="one-time-code" required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          </label>
        )}
        {paso === 'nueva' && (
          <label className="block text-sm font-semibold">
            Contraseña nueva
            <input className="campo mt-1" type="password" autoComplete="new-password" minLength={12} required value={nueva} onChange={(e) => setNueva(e.target.value)} />
          </label>
        )}

        {error && <p role="alert" className="text-sm text-error font-semibold">{error}</p>}
        <button className="btn btn-marca w-full" disabled={ocupado}>{ocupado ? 'Un momento…' : boton}</button>

        {(paso === 'ingreso' || paso === 'registro') && (
          <button type="button" className="w-full text-sm font-bold underline min-h-11" onClick={() => { setError(''); setPaso(paso === 'ingreso' ? 'registro' : 'ingreso') }}>
            {paso === 'ingreso' ? 'No tengo cuenta: crear una' : 'Ya tengo cuenta: ingresar'}
          </button>
        )}
      </form>
    </div>
  )
}
