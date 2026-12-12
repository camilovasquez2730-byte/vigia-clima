/**
 * Una sola familia de iconos (Lucide, trazo uniforme). Aquí se nombra cada icono de la aplicación,
 * así ninguna pantalla usa emojis ni mezcla estilos.
 */
import {
  Accessibility, ArrowUp, BadgeCheck, Bell, Camera, Car, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleHelp,
  CloudRain, CloudRainWind, Clock, Crosshair, Droplets, FolderOpen, Footprints, GlassWater, HeartPulse, House, Image as Imagen,
  Info, Layers, LifeBuoy, LocateFixed, LogIn, LogOut, Mail, Map as Mapa, Megaphone, Minus, Mountain, Navigation, OctagonX,
  PawPrint, PlugZap, Plus, RefreshCw, Search, ShieldCheck, Signpost, Thermometer, TriangleAlert, User, Users, Waves, WifiOff, Wind, X,
  Compass, Copy, Eye, EyeOff, Flag, Flame, Headphones, Pause, Phone, Play, Share2, Siren, Send, Paperclip, ListChecks, Sun, Moon, MonitorSmartphone, Download, BellRing, BellOff,
} from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ComponentType } from 'react'

export type IconoComp = ComponentType<{ size?: number | string; strokeWidth?: number | string; color?: string; className?: string; 'aria-hidden'?: boolean }>

export const I = {
  accesible: Accessibility, flecha: ArrowUp, verificado: BadgeCheck, campana: Bell, camara: Camera, auto: Car, ok: Check,
  abajo: ChevronDown, izquierda: ChevronLeft, derecha: ChevronRight, arriba: ChevronUp, duda: CircleHelp,
  lluvia: CloudRain, lluviaFuerte: CloudRainWind, reloj: Clock, mira: Crosshair, gotas: Droplets, archivos: FolderOpen,
  peatón: Footprints, agua: GlassWater, salud: HeartPulse, casa: House, galeria: Imagen, info: Info, capas: Layers,
  rescate: LifeBuoy, ubicacion: LocateFixed, entrar: LogIn, salir: LogOut, correo: Mail, mapa: Mapa, megafono: Megaphone,
  menos: Minus, montaña: Mountain, navegar: Navigation, bloqueo: OctagonX, mascota: PawPrint, energia: PlugZap, mas: Plus,
  actualizar: RefreshCw, buscar: Search, escudo: ShieldCheck, senal: Signpost, termometro: Thermometer, alerta: TriangleAlert,
  usuario: User, grupo: Users, olas: Waves, sinRed: WifiOff, viento: Wind, cerrar: X,
  brujula: Compass, copiar: Copy, ver: Eye, ocultar: EyeOff, bandera: Flag, fuego: Flame, auriculares: Headphones, pausa: Pause,
  telefono: Phone, reproducir: Play, compartir: Share2, sos: Siren, enviar: Send, adjunto: Paperclip, lista: ListChecks, sol: Sun, luna: Moon, dispositivo: MonitorSmartphone, descargar: Download, campanaActiva: BellRing, campanaApagada: BellOff,
} satisfies Record<string, IconoComp>

export type NombreIcono = keyof typeof I

/** Icono como texto SVG, para los marcadores del mapa (Leaflet no usa React). */
export function svgIcono(nombre: NombreIcono, tamaño = 20, color = 'currentColor'): string {
  const C = I[nombre] as IconoComp
  return renderToStaticMarkup(<C size={tamaño} color={color} strokeWidth={2.2} aria-hidden />)
}
