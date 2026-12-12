import type { Pronostico } from './core/tipos.js'

/** Proveedor de clima. Para agregar otro (OpenWeather, WeatherAPI), implementa esta interfaz. */
export interface WeatherProvider {
  nombre: string
  obtener(lat: number, lon: number): Promise<Pronostico>
}

interface Respuesta {
  hourly: {
    time: string[]
    precipitation_probability: (number | null)[]
    precipitation: (number | null)[]
  }
}

export const openMeteo: WeatherProvider = {
  nombre: 'Open-Meteo',
  async obtener(lat, lon) {
    const q = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      hourly: 'precipitation_probability,precipitation',
      timezone: 'UTC',
      forecast_days: '4',
    })
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`)
    if (!res.ok) throw new Error(`Open-Meteo respondió ${res.status}`)
    const d = (await res.json()) as Respuesta
    return {
      proveedor: 'Open-Meteo',
      horaConsulta: new Date().toISOString(),
      horas: d.hourly.time.map((t, i) => ({
        tiempo: new Date(`${t}:00Z`).toISOString(),
        // Open-Meteo entrega 0-100. Si un proveedor entregara 0-1, se convierte aquí.
        probabilidadPrecipitacion: d.hourly.precipitation_probability[i],
        precipitacionMm: d.hourly.precipitation[i],
      })),
    }
  },
}
