const LADO_MAXIMO = 1280
const LIMITE_BYTES = 3 * 1024 * 1024 - 64 * 1024 // un poco menos que el límite del servidor

/**
 * Convierte cualquier foto a JPEG pequeño. Al redibujarla se borran los datos ocultos de la foto
 * (ubicación GPS, modelo del celular, fecha), que no queremos publicar sin que la persona lo sepa.
 */
export async function aJpeg(archivo: File): Promise<Blob> {
  if (archivo.size > 25 * 1024 * 1024) throw new Error('La foto pesa demasiado (máximo 25 MB).')
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' }) // respeta la orientación del celular
  } catch {
    throw new Error('No pudimos leer esa imagen. Prueba con una foto JPG, PNG o WEBP.')
  }
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bmp.width, bmp.height))
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.max(1, Math.round(bmp.width * escala))
  lienzo.height = Math.max(1, Math.round(bmp.height * escala))
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('Tu navegador no puede preparar la foto.')
  ctx.fillStyle = '#fff' // los PNG con transparencia quedan sobre blanco
  ctx.fillRect(0, 0, lienzo.width, lienzo.height)
  ctx.drawImage(bmp, 0, 0, lienzo.width, lienzo.height)
  bmp.close()

  for (const calidad of [0.82, 0.65, 0.5]) {
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', calidad))
    if (blob && blob.size <= LIMITE_BYTES) return blob
  }
  throw new Error('No pudimos reducir la foto lo suficiente. Prueba con otra.')
}
