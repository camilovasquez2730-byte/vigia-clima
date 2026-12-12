import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { confirmSignIn, confirmSignUp, fetchAuthSession, signIn, signOut, signUp } from 'aws-amplify/auth'

export type Rol = 'visitante' | 'analista' | 'admin'

interface Sesion {
  cargando: boolean
  correo?: string
  rol: Rol
  /** Devuelve 'ok', 'nueva_clave' (primer ingreso) o un mensaje de error. */
  ingresar: (correo: string, clave: string) => Promise<'ok' | 'nueva_clave' | string>
  definirClave: (nueva: string) => Promise<'ok' | string>
  salir: () => Promise<void>
  /** 'codigo' = revisa tu correo. Otro texto = mensaje de error. */
  registrar: (correo: string, clave: string) => Promise<'codigo' | string>
  confirmarRegistro: (correo: string, codigo: string, clave: string) => Promise<'ok' | string>
}

const Ctx = createContext<Sesion | null>(null)

/** El rol de la interfaz es solo para mostrar u ocultar botones. El backend vuelve a validarlo. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true)
  const [correo, setCorreo] = useState<string>()
  const [rol, setRol] = useState<Rol>('visitante')

  const leer = useCallback(async () => {
    try {
      const s = await fetchAuthSession()
      const p = s.tokens?.idToken?.payload
      if (!p) {
        setCorreo(undefined)
        setRol('visitante')
      } else {
        const grupos = (p['cognito:groups'] as string[] | undefined) ?? []
        setCorreo(p['email'] as string)
        setRol(grupos.includes('admin') ? 'admin' : grupos.includes('analista') ? 'analista' : 'visitante')
      }
    } catch {
      setCorreo(undefined)
      setRol('visitante')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    void leer()
  }, [leer])

  const ingresar: Sesion['ingresar'] = async (c, k) => {
    try {
      const r = await signIn({ username: c.trim(), password: k })
      if (r.nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') return 'nueva_clave'
      await leer()
      return 'ok'
    } catch (e) {
      const n = (e as Error).name
      if (n === 'UserAlreadyAuthenticatedException') {
        await leer()
        return 'ok'
      }
      return n === 'NotAuthorizedException' ? 'Correo o contraseña incorrectos.' : 'No se pudo iniciar sesión. Intenta de nuevo.'
    }
  }

  const definirClave: Sesion['definirClave'] = async (nueva) => {
    try {
      await confirmSignIn({ challengeResponse: nueva })
      await leer()
      return 'ok'
    } catch (e) {
      return (e as Error).name === 'InvalidPasswordException'
        ? 'La contraseña debe tener al menos 12 caracteres, con mayúscula, minúscula y número.'
        : 'No se pudo guardar la contraseña.'
    }
  }

  const registrar: Sesion['registrar'] = async (c, k) => {
    try {
      await signUp({ username: c.trim(), password: k, options: { userAttributes: { email: c.trim() } } })
      return 'codigo'
    } catch (e) {
      const n = (e as Error).name
      if (n === 'UsernameExistsException') return 'Ya existe una cuenta con ese correo. Prueba ingresar.'
      if (n === 'InvalidPasswordException') return 'La contraseña debe tener al menos 12 caracteres, con mayúscula, minúscula y número.'
      return 'No se pudo crear la cuenta. Revisa el correo e intenta de nuevo.'
    }
  }

  const confirmarRegistro: Sesion['confirmarRegistro'] = async (c, codigo, k) => {
    try {
      await confirmSignUp({ username: c.trim(), confirmationCode: codigo.trim() })
    } catch {
      return 'El código no es correcto o venció.'
    }
    const r = await ingresar(c, k)
    return r === 'ok' ? 'ok' : 'Cuenta creada. Ahora ingresa con tu correo y contraseña.'
  }

  const salir = async () => {
    await signOut()
    await leer()
  }

  return <Ctx.Provider value={{ cargando, correo, rol, ingresar, definirClave, salir, registrar, confirmarRegistro }}>{children}</Ctx.Provider>
}

export function useAuth(): Sesion {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return c
}
