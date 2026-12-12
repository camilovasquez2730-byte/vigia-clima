# Vigía Clima Perú

Aplicación web instalable (PWA) de alertas de lluvia y ayuda en emergencias para Perú.
No es una fuente oficial. No reemplaza los avisos de SENAMHI, INDECI ni las autoridades.

## Qué incluye

| Parte | Tecnología |
|-------|------------|
| Mapa | Leaflet + OpenStreetMap (siempre claro), rotación con `leaflet-rotate` |
| Pronóstico | Open-Meteo |
| Boletines oficiales | SENAMHI (IDESEP WFS), PHISIS, INDECI |
| Cuentas | Amazon Cognito (correo y contraseña) |
| API | AWS Lambda + API Gateway (HTTP y WebSocket) |
| Datos | Amazon DynamoDB y Amazon S3 |
| Correos | Amazon SES |
| Notificaciones | Web Push (VAPID) con service worker |
| Hosting | AWS Amplify |
| Infraestructura | AWS CDK (TypeScript) |

## Estructura

```
frontend/   App React + Vite (PWA)
backend/    Lógica y handlers Lambda (TypeScript) + pruebas Vitest
infra/      Pila AWS CDK
docs/       Fuentes oficiales y descripciones de cambios
.kiro/      Especificaciones (requisitos, diseño, tareas)
```

## Requisitos

- Node.js 20 o superior y npm
- AWS CLI v2 con un perfil configurado (solo para desplegar)
- Cuenta de AWS con CDK inicializado en la región (solo para desplegar)

## Ejecutar en local

```
cd frontend
npm install
copy .env.example .env.local   # luego completa los valores
npm run dev                    # http://localhost:5173
```

## Pruebas

```
cd backend
npm install
npm test
npm run typecheck

cd ../frontend
npx vitest run
npm run lint
npm run build
```

## Desplegar el backend (AWS CDK)

```
cd infra
npm install
$env:AWS_PROFILE="tu-perfil"
npx cdk bootstrap                      # una sola vez por cuenta y región
npx cdk deploy --require-approval never --outputs-file outputs.json
```

Copia `ApiUrl`, `WsUrl`, `UserPoolId` y `UserPoolClientId` de `infra/outputs.json` a `frontend/.env.local`.

Ajustes en `infra/cdk.json` (sección `context`):

| Clave | Uso |
|-------|-----|
| `env` | Nombre del entorno (`dev`) |
| `remitente` | Correo verificado en SES para enviar avisos |
| `vapidPublica` | Clave pública VAPID para Web Push |
| `urlApp` | URL pública de la app |
| `intervaloOficiales` | Minutos entre lecturas de boletines oficiales |

La clave privada VAPID no está en el código. Se guarda en AWS Systems Manager
Parameter Store como `SecureString` con el nombre `/vigia/vapid/privada`.

## Desplegar el frontend (AWS Amplify)

```
cd frontend
npm run build
aws amplifygen3 deploy
```

La configuración de Amplify está en `frontend/amplify.jsonc`.

## Seguridad

- No subas `.env.local`, `infra/outputs.json` ni claves. El `.gitignore` ya los excluye.
- Los secretos viven en AWS (SSM Parameter Store y Cognito), no en el repositorio.
