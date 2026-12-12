import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Isotipo } from './brand/Marca'
import { AuthProvider } from './hooks/useAuth'
import { TemaProvider } from './hooks/useTema'
import { CuentaProvider } from './hooks/useCuenta'
import { UbicacionProvider } from './hooks/useUbicacion'
import { lazy, Suspense } from 'react'
import { Mapa } from './pages/Mapa'

// Las pantallas que no son el mapa se cargan solo cuando se abren
const Alertas = lazy(() => import('./pages/Alertas').then((m) => ({ default: m.Alertas })))
const Boletines = lazy(() => import('./pages/Boletines').then((m) => ({ default: m.Boletines })))
const DetalleBoletin = lazy(() => import('./pages/Boletines').then((m) => ({ default: m.DetalleBoletin })))
const Destinatarios = lazy(() => import('./pages/Destinatarios').then((m) => ({ default: m.Destinatarios })))
const Gestion = lazy(() => import('./pages/Gestion').then((m) => ({ default: m.Gestion })))
const SoporteAdmin = lazy(() => import('./pages/SoporteAdmin').then((m) => ({ default: m.SoporteAdmin })))
const Perfil = lazy(() => import('./pages/Perfil').then((m) => ({ default: m.Perfil })))
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })))
import { configurarAuth } from './services/auth'
import { I } from './ui/iconos'
import { PaginaInterna } from './ui/PaginaInterna'

configurarAuth()

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } } })

const SECCIONES = [
  { id: 'mapa', texto: 'Mapa', icono: I.mapa, a: '/' },
  { id: 'ayuda', texto: 'Buscar ayuda', icono: I.salud, a: '/?t=ayuda' },
  { id: 'reportar', texto: 'Reportar', icono: I.mas, a: '/?t=reportar' },
  { id: 'alertas', texto: 'Alertas', icono: I.campana, a: '/alertas' },
] as const

function Navegacion() {
  const { pathname, search } = useLocation()
  const t = new URLSearchParams(search).get('t')
  const activa = pathname === '/alertas' ? 'alertas' : pathname === '/' ? (t === 'ayuda' ? 'ayuda' : t === 'reportar' ? 'reportar' : 'mapa') : null
  return (
    <>
      {/* Escritorio: barra lateral */}
      <nav aria-label="Principal" className="hidden w-[84px] shrink-0 flex-col items-center gap-1 border-r border-linea bg-papel py-4 md:flex">
        <Link to="/" className="mb-4" aria-label="Vigía Clima Perú, ir al mapa"><Isotipo tamaño={40} /></Link>
        {SECCIONES.map(({ id, texto, icono: Icono, a }) => (
          <Link key={id} to={a} aria-current={activa === id ? 'page' : undefined}
            className={`flex w-[68px] flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[11px] font-bold leading-tight ${activa === id ? 'bg-ruta-suave text-ruta-oscuro' : 'text-apagado hover:bg-fondo'}`}>
            <Icono size={22} aria-hidden /><span className="text-center">{texto}</span>
          </Link>
        ))}
      </nav>

      {/* Celular: barra inferior con las cuatro secciones */}
      <nav aria-label="Principal" className="zona-segura-abajo shrink-0 border-t border-linea bg-papel md:hidden">
        <ul className="grid grid-cols-4">
          {SECCIONES.map(({ id, texto, icono: Icono, a }) => (
            <li key={id}>
              <Link to={a} aria-current={activa === id ? 'page' : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${activa === id ? 'text-ruta-oscuro' : 'text-apagado'}`}>
                <span className={`grid h-8 w-14 place-items-center rounded-full ${activa === id ? 'bg-ruta-suave' : ''}`}><Icono size={22} aria-hidden /></span>{texto}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TemaProvider>
      <AuthProvider>
        <UbicacionProvider>
        <BrowserRouter>
          <CuentaProvider>
          <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[2000] focus:rounded-xl focus:bg-papel focus:p-3 focus:font-bold">Saltar al contenido</a>
          <div className="flex h-dvh flex-col md:flex-row">
            <div className="order-2 md:order-1 md:contents"><Navegacion /></div>
            <div id="contenido" className="relative order-1 min-h-0 min-w-0 flex-1 md:order-2">
              <Suspense fallback={<div className="p-6" aria-busy="true" aria-label="Cargando"><div className="esqueleto h-8 w-48" /></div>}>
              <Routes>
                <Route path="/" element={<Mapa />} />
                <Route path="/alertas" element={<PaginaInterna><Alertas /></PaginaInterna>} />
                <Route path="/boletines" element={<PaginaInterna><Boletines /></PaginaInterna>} />
                <Route path="/boletines/:codigo" element={<PaginaInterna><DetalleBoletin /></PaginaInterna>} />
                <Route path="/ingresar" element={<PaginaInterna ancho="max-w-md"><Login /></PaginaInterna>} />
                <Route path="/gestion" element={<PaginaInterna><Gestion /></PaginaInterna>} />
                <Route path="/perfil" element={<PaginaInterna ancho="max-w-xl"><Perfil /></PaginaInterna>} />
                <Route path="/soporte" element={<PaginaInterna><SoporteAdmin /></PaginaInterna>} />
                <Route path="/destinatarios" element={<PaginaInterna><Destinatarios /></PaginaInterna>} />
                <Route path="*" element={<PaginaInterna><p className="p-8 text-center text-apagado">No encontramos esa página. <Link to="/" className="font-bold text-ruta-oscuro underline">Volver al mapa</Link></p></PaginaInterna>} />
              </Routes>
              </Suspense>
            </div>
          </div>
          </CuentaProvider>
        </BrowserRouter>
        </UbicacionProvider>
      </AuthProvider>
      </TemaProvider>
    </QueryClientProvider>
  )
}
