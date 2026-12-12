import { useSyncExternalStore } from 'react'
import { esStandalone } from '../utils/plataforma'

/** El aviso de instalación que ofrece el navegador (Chrome, Edge, Samsung Internet). Safari en iOS no lo tiene. */
interface EventoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let evento: EventoInstalar | null = null
let instalada = typeof window !== 'undefined' && esStandalone()
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())

/** Se llama al arrancar: el navegador entrega el aviso una sola vez y hay que guardarlo. */
export function escucharInstalacion() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); evento = e as EventoInstalar; avisar() })
  window.addEventListener('appinstalled', () => { evento = null; instalada = true; avisar() })
  window.matchMedia('(display-mode: standalone)').addEventListener('change', () => { instalada = esStandalone(); avisar() })
}

const suscribir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
let copia = { disponible: false, instalada }
const leer = () => { const n = { disponible: !!evento, instalada }; if (n.disponible !== copia.disponible || n.instalada !== copia.instalada) copia = n; return copia }

export function useInstalar() {
  const estado = useSyncExternalStore(suscribir, leer, leer)
  return {
    ...estado,
    /** Abre el diálogo nativo del navegador. Solo existe si el navegador lo ofreció. */
    instalar: async (): Promise<'aceptada' | 'cancelada' | 'no_disponible'> => {
      if (!evento) return 'no_disponible'
      const e = evento
      await e.prompt()
      const r = await e.userChoice
      evento = null; avisar()
      return r.outcome === 'accepted' ? 'aceptada' : 'cancelada'
    },
  }
}
