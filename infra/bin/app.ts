import { App } from 'aws-cdk-lib'
import { VigiaStack } from '../lib/vigia-stack'

const app = new App()
const entorno = (app.node.tryGetContext('env') ?? 'dev') as 'dev' | 'prod'

new VigiaStack(app, `VigiaClimaPeru-${entorno}`, {
  env: { region: process.env.CDK_DEFAULT_REGION ?? 'us-east-2', account: process.env.CDK_DEFAULT_ACCOUNT },
  entorno,
  intervaloMinutos: Number(app.node.tryGetContext('intervalo') ?? 60),
  presupuestoUsd: Number(app.node.tryGetContext('presupuesto') ?? 20),
  correoAlarmas: app.node.tryGetContext('correo'), // opcional: -c correo=tu@correo
  remitente: app.node.tryGetContext('remitente'), // correo remitente de SES
  envioOperativo: String(app.node.tryGetContext('operativo')) === 'true', // por defecto: solo pruebas
  urlApp: String(app.node.tryGetContext('urlApp') ?? 'http://localhost:5173'),
  // Otras direcciones de la app que también pueden llamar a la API (separadas por coma)
  origenesExtra: String(app.node.tryGetContext('origenesExtra') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  intervaloOficialesMin: Number(app.node.tryGetContext('intervaloOficiales') ?? 5),
  vapidPublica: String(app.node.tryGetContext('vapidPublica') ?? ''),
})
