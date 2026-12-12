import type { NombreIcono } from '../ui/iconos'

export type TipoReporte = 'lluvia_fuerte' | 'calle_inundada' | 'rio_crecido' | 'huaico_deslizamiento' | 'via_bloqueada'
export type Grado = 1 | 2 | 3 | 4

/** Grado según quien reporta. No es el nivel de peligro de la plataforma. */
export const GRADOS: { grado: Grado; etiqueta: string; color: string }[] = [
  { grado: 1, etiqueta: 'Leve', color: '#1a8a4f' },
  { grado: 2, etiqueta: 'Moderado', color: '#c28a00' },
  { grado: 3, etiqueta: 'Alto', color: '#e0620d' },
  { grado: 4, etiqueta: 'Muy alto', color: '#c8261b' },
]
export const infoGrado = (g: Grado) => GRADOS[(g ?? 1) - 1]

export interface ReporteApi {
  id: string
  tipo: TipoReporte
  grado: Grado
  lat: number
  lon: number
  creadoEn: string
  venceEn: string
  perfil: 'ciudadano' | 'autoridad'
  verificado: boolean
  confirman: number
  niegan: number
  fotos: number
  esMio: boolean
  yoVote: 'confirma' | 'niega' | null
  /** Validación comunitaria (los reportes antiguos pueden no traerla). */
  estado?: 'pendiente' | 'confirmada' | 'cuestionada' | 'requiere_verificacion' | 'solucionada' | 'incorrecta' | 'vencida'
  siguen?: number
  yaNo?: number
  incorrectas?: number
  ultimaVerificacion?: string | null
  ultimaConfirmacion?: string | null
  yoVerifique?: 'sigue' | 'ya_no' | 'incorrecta' | null
  radioVerificacionM?: number
}

export const TIPOS_REPORTE: { tipo: TipoReporte; etiqueta: string; icono: NombreIcono }[] = [
  { tipo: 'lluvia_fuerte', etiqueta: 'Lluvia fuerte', icono: 'lluviaFuerte' },
  { tipo: 'calle_inundada', etiqueta: 'Calle inundada', icono: 'olas' },
  { tipo: 'rio_crecido', etiqueta: 'Río crecido', icono: 'gotas' },
  { tipo: 'huaico_deslizamiento', etiqueta: 'Huaico o deslizamiento', icono: 'montaña' },
  { tipo: 'via_bloqueada', etiqueta: 'Vía bloqueada', icono: 'bloqueo' },
]

export const infoTipo = (t: TipoReporte) => TIPOS_REPORTE.find((x) => x.tipo === t) ?? TIPOS_REPORTE[0]
