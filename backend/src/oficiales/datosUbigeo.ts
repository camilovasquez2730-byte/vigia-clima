import { gunzipSync } from 'node:zlib'
// El archivo comprimido viaja dentro del paquete de la función (esbuild lo incluye como bytes): no depende de S3 ni de red.
import comprimido from '../../data/ubigeo.json.gz'
import { Ubigeo, type DatosUbigeo } from './ubigeo.js'

let cache: Ubigeo | null = null

/** Límites distritales oficiales (INEI) simplificados. Se descomprimen una vez por instancia de Lambda. */
export function ubigeoCargado(): Ubigeo {
  if (!cache) cache = new Ubigeo(JSON.parse(gunzipSync(Buffer.from(comprimido)).toString('utf8')) as DatosUbigeo)
  return cache
}
