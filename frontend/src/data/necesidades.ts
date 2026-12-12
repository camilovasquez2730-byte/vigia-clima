import type { Necesidad } from '../services/ayuda'
import type { NombreIcono } from '../ui/iconos'

export const NECESIDADES_UI: { id: Necesidad; titulo: string; corto: string; desc: string; icono: NombreIcono }[] = [
  { id: 'atencion_medica', titulo: 'Atención médica', corto: 'Atención médica', icono: 'salud', desc: 'Hospitales, servicios de emergencia, centros de salud, postas y puntos de atención habilitados.' },
  { id: 'alimentos_agua', titulo: 'Alimentos y agua', corto: 'Alimentos y agua', icono: 'agua', desc: 'Puntos activos de distribución de alimentos y agua potable.' },
  { id: 'evacuacion', titulo: 'Punto de evacuación', corto: 'Evacuación', icono: 'senal', desc: 'Zonas de reunión o evacuación designadas para el peligro actual.' },
  { id: 'refugio', titulo: 'Refugio temporal', corto: 'Refugio', icono: 'casa', desc: 'Albergues habilitados para permanecer temporalmente.' },
  { id: 'asistencia_rescate', titulo: 'Asistencia y rescate', corto: 'Asistencia y rescate', icono: 'rescate', desc: 'Puntos operativos de atención y coordinación de emergencias.' },
  { id: 'servicios_esenciales', titulo: 'Servicios esenciales', corto: 'Servicios esenciales', icono: 'energia', desc: 'Puntos habilitados de higiene, carga de dispositivos y comunicación.' },
]

export const iconoNecesidad = (n: Necesidad): NombreIcono => NECESIDADES_UI.find((x) => x.id === n)?.icono ?? 'senal'

export const TIPO_LEGIBLE: Record<string, string> = {
  hospital: 'Hospital',
  centro_salud: 'Centro de salud o posta',
  punto_evacuacion: 'Punto de evacuación',
  refugio: 'Refugio temporal',
  asistencia: 'Asistencia y rescate',
  distribucion: 'Distribución de alimentos o agua',
  servicio: 'Servicio esencial',
}

export const PELIGROS: { id: 'inundacion' | 'huaico_deslizamiento' | 'lluvia_intensa' | 'otro'; etiqueta: string }[] = [
  { id: 'inundacion', etiqueta: 'Inundación' },
  { id: 'huaico_deslizamiento', etiqueta: 'Huaico o deslizamiento' },
  { id: 'lluvia_intensa', etiqueta: 'Lluvia intensa' },
  { id: 'otro', etiqueta: 'Otro peligro' },
]

export const VERIFICACION_TEXTO = {
  oficial: { etiqueta: 'Información oficial', clase: 'bg-ok-suave text-ok border-ok' },
  corroborada: { etiqueta: 'Corroborada', clase: 'bg-ruta-suave text-ruta-oscuro border-ruta' },
  ciudadana: { etiqueta: 'Ciudadana, pendiente de verificar', clase: 'bg-aviso-suave text-tinta border-grado-2' },
} as const
