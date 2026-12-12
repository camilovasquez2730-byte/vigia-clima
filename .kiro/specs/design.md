# Diseño técnico — Vigía Clima Perú

## 1. Arquitectura general

```
┌─────────────────────────────────────────────────────────────────┐
│  Navegador (React + TypeScript + Tailwind CSS)                  │
│  Hosting: AWS Amplify Hosting                                   │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTPS / REST
┌──────────────────────────▼──────────────────────────────────────┐
│  Amazon API Gateway (HTTP API)                                  │
│  Autorizador: Amazon Cognito JWT                                │
└──────┬──────────┬──────────┬──────────┬──────────┬─────────────┘
       │          │          │          │          │
  ┌────▼────┐ ┌───▼────┐ ┌───▼────┐ ┌───▼────┐ ┌───▼──────┐
  │Lambda   │ │Lambda  │ │Lambda  │ │Lambda  │ │Lambda    │
  │forecast │ │alerts  │ │bulletins│ │auth    │ │admin     │
  └────┬────┘ └───┬────┘ └───┬────┘ └───┬────┘ └───┬──────┘
       │          │          │          │          │
┌──────▼──────────▼──────────▼──────────▼──────────▼──────────────┐
│  Amazon DynamoDB  │  Amazon S3  │  Amazon SES  │  Secrets Mgr   │
└─────────────────────────────────────────────────────────────────┘

Tareas programadas:
  EventBridge Scheduler → Lambda weather-sync (cada 60 min)
  EventBridge Scheduler → Lambda bulletin-expire (cada hora)

Cola de envíos:
  Lambda bulletin-send → SQS → Lambda email-worker → SES
  SQS DLQ para errores

Logs y alarmas: CloudWatch Logs + CloudWatch Alarms
Infraestructura: AWS CDK (TypeScript)
```

---

## 2. Frontend

### Stack
- React 18 + TypeScript
- Tailwind CSS
- React Router v6
- React Query (TanStack Query) para caché de datos
- Recharts para gráficos
- Google Maps JavaScript API (`@vis.gl/react-google-maps`)
- date-fns-tz para zona horaria America/Lima

### Pantallas

| Ruta | Pantalla | Acceso |
|------|----------|--------|
| `/` | Dashboard | Todos |
| `/mapa` | Mapa interactivo | Todos |
| `/ubicacion/:ubigeo` | Detalle de ubicación | Todos |
| `/alertas` | Alertas activas | Todos |
| `/boletines` | Lista de boletines | Todos |
| `/boletines/:id` | Detalle de boletín | Todos |
| `/boletines/nuevo` | Crear boletín | Analista, Admin |
| `/directorio` | Directorio de autoridades | Admin |
| `/configuracion` | Umbrales y reglas | Admin |
| `/auditoria` | Historial y trazabilidad | Admin |

### Componentes principales

```
src/
  components/
    map/
      MapaPerú.tsx          # Contenedor Google Maps
      CapaPrecipitacion.tsx # Capa GeoJSON coloreada
      CapaPeligro.tsx
      VentanaEmergente.tsx
      SelectorTemporal.tsx
      LeyendaMapa.tsx
    forecast/
      TarjetaPronostico.tsx
      GraficoHorario.tsx
      TablaZonasVigilancia.tsx
    bulletins/
      FormBoletín.tsx
      VistaPrevia.tsx
      EstadoBoletín.tsx
    ui/
      Encabezado.tsx
      PanelFiltros.tsx
      PanelDetalle.tsx
      BadgeNivel.tsx        # Verde/Amarillo/Naranja/Rojo/Gris
      AlertaBanner.tsx
  pages/
    Dashboard.tsx
    Mapa.tsx
    DetalleUbicacion.tsx
    Alertas.tsx
    Boletines.tsx
    Directorio.tsx
    Configuracion.tsx
    Auditoria.tsx
  hooks/
    usePronostico.ts
    useAlertas.ts
    useBoletines.ts
    useAuth.ts
  services/
    api.ts                  # Cliente API Gateway
    auth.ts                 # Cognito
  utils/
    fecha.ts                # Formateo America/Lima
    unidades.ts             # Conversión mm, %, m/s → km/h
    nivel.ts                # Lógica de color por nivel
```

### Lógica de colores y estados

| Estado dato | Color badge | Descripción UI |
|-------------|-------------|----------------|
| Vigente (< 90 min) | según nivel | Normal |
| Desactualizado (90–180 min) | según nivel + ⚠️ | "Dato con X min de antigüedad" |
| Vencido (> 180 min) | gris | "Sin datos recientes" |
| No disponible | gris | "Sin cobertura" |

---

## 3. Backend — Funciones Lambda

### weather-sync (EventBridge → Lambda)
- Consulta Open-Meteo para las coordenadas configuradas (MVP: capitales de Lambayeque, Piura, Cajamarca + puntos representativos adicionales).
- Normaliza y guarda en DynamoDB.
- Registra proveedor, modelo, hora de consulta, período de validez.
- Registra en CloudWatch si falla; no borra caché anterior.

### forecast (API Gateway → Lambda)
- GET /pronostico?lat=&lon=&horas=24|48|72
- Devuelve datos de caché DynamoDB.
- Calcula acumulados respetando intervalos.
- Calcula "máxima probabilidad horaria del período" (nunca suma).
- Incluye metadatos: fuente, modelo, hora de consulta, antigüedad.

### alerts (API Gateway → Lambda)
- GET /alertas — lista alertas activas.
- POST /alertas/evaluar — evalúa reglas para una zona (solo Admin/Analista).
- Aplica motor de reglas versionado.
- No genera alertas si datos están vencidos o incompletos.

### bulletins (API Gateway → Lambda)
- CRUD boletines con control de estados.
- POST /boletines/:id/enviar — encola en SQS (requiere rol Analista/Admin).
- GET /boletines/:id/pdf — genera PDF con PDFKit.
- Validación de permisos en cada endpoint.

### email-worker (SQS → Lambda)
- Consume mensajes de SQS.
- Verifica que el boletín siga en estado "Aprobado".
- Envía con SES usando plantilla HTML.
- Registra resultado: aceptado por SES / error.
- En modo prueba: registra pero no envía.
- Idempotencia: verifica si ya se envió antes de reintentar.

### admin (API Gateway → Lambda)
- CRUD directorio de autoridades.
- CRUD reglas de umbrales con versionado.
- GET /auditoria — historial de cambios (solo Admin).

---

## 4. Modelos de datos — DynamoDB

### Tabla: `forecast-cache`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| PK | S | `LOC#<lat>#<lon>` |
| SK | S | `FORECAST#<iso8601>` |
| proveedor | S | `open-meteo` |
| modelo | S | Nombre del modelo GFS/ICON/etc. si está disponible |
| horaConsulta | S | ISO 8601 UTC |
| emisionPronostico | S | ISO 8601 UTC (si la fuente lo provee) |
| periodoValidez | M | `{inicio, fin}` ISO 8601 |
| datos | M | Variables normalizadas por hora |
| resolucionKm | N | Resolución espacial conocida |
| ttl | N | Unix timestamp para expiración automática |

### Tabla: `locations`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| PK | S | `UBIGEO#<codigo>` |
| SK | S | `INFO` |
| nombre | S | Nombre de la localidad |
| departamento | S | |
| provincia | S | |
| distrito | S | |
| lat | N | Coordenada representativa |
| lon | N | Coordenada representativa |
| esRepresentativo | BOOL | true = punto, no cobertura exacta del distrito |
| activo | BOOL | |

### Tabla: `alerts`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| PK | S | `ALERT#<id>` |
| SK | S | `META` |
| ubigeo | S | |
| nivel | S | `bajo|vigilancia|peligro_alto|peligro_muy_alto|sin_datos` |
| motivo | S | Texto explicativo en español |
| reglaNombre | S | |
| reglaVersion | S | |
| esSimulada | BOOL | true = no activa envíos operativos |
| inicioVigencia | S | ISO 8601 America/Lima |
| finVigencia | S | ISO 8601 America/Lima |
| estado | S | `activa|vencida|cancelada` |
| datosPronostico | M | Snapshot del pronóstico usado |
| creadoEn | S | |

### Tabla: `bulletins`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| PK | S | `BOLETIN#<codigo>` |
| SK | S | `V<version>` |
| codigo | S | Formato: VCP-AAAA-NNN |
| version | N | |
| titulo | S | |
| emision | S | ISO 8601 America/Lima |
| inicioVigencia | S | |
| finVigencia | S | |
| ubigeo | S | |
| departamento | S | |
| provincia | S | |
| distrito | S | |
| nivel | S | |
| motivo | S | |
| probabilidadLluvia | N | % |
| periodoProbabilidad | S | Texto: "máxima horaria 24 h" |
| precipitacionPrevista | N | mm |
| acumulados | M | `{h24, h48, h72}` mm |
| fuentes | L | Lista de fuentes usadas |
| avisosRelacionados | L | IDs de avisos SENAMHI |
| recomendaciones | L | De plantilla |
| responsableRevision | S | sub de Cognito |
| estado | S | `borrador|en_revision|aprobado|enviado|vencido|cancelado` |
| historialEstados | L | `[{estado, usuario, fecha, nota}]` |
| reglaVersion | S | |
| snapshotDatos | M | |
| creadoPor | S | |
| creadoEn | S | |

### Tabla: `recipients`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| PK | S | `DEST#<id>` |
| SK | S | `INFO` |
| institucion | S | |
| cargo | S | |
| nombreContacto | S | |
| correo | S | Verificado en SES |
| ubigeos | SS | Conjunto de UBIGEO bajo su jurisdicción |
| niveles | SS | Niveles de interés: `vigilancia`, `peligro_alto`, etc. |
| activo | BOOL | |
| esPrueba | BOOL | true = no recibe en modo operativo |

### Tabla: `rules`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| PK | S | `REGLA#<nombre>` |
| SK | S | `V<version>` |
| version | N | |
| descripcion | S | |
| zonas | SS | UBIGEO o `*` para nacional |
| temporada | S | `lluviosa|seca|todo` |
| condiciones | L | Lista de condiciones evaluables |
| nivelResultante | S | |
| esSimulada | BOOL | |
| activa | BOOL | |
| creadaPor | S | |
| creadaEn | S | |

### Tabla: `audit-log`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| PK | S | `AUDIT#<entidad>#<id>` |
| SK | S | `<iso8601>#<uuid>` |
| accion | S | `crear|editar|aprobar|enviar|cancelar|cambiar_umbral` |
| usuario | S | sub de Cognito |
| rol | S | |
| detalle | M | Cambios realizados |
| ip | S | (si disponible vía API Gateway) |

---

## 5. Interfaz WeatherProvider

```typescript
interface WeatherProvider {
  nombre: string;
  version: string;
  obtenerPronostico(params: {
    lat: number;
    lon: number;
    horas: 24 | 48 | 72 | 168;
  }): Promise<PronosticoNormalizado>;
}

interface PronosticoNormalizado {
  proveedor: string;
  modelo?: string;
  horaConsulta: string;        // ISO 8601 UTC
  emisionPronostico?: string;  // ISO 8601 UTC si disponible
  periodoValidez: { inicio: string; fin: string };
  resolucionKm?: number;
  horas: HoraPronostico[];
}

interface HoraPronostico {
  tiempo: string;              // ISO 8601 UTC
  probabilidadPrecipitacion: number;  // 0–100 (nunca 0–1)
  precipitacionMm: number;
  temperaturaCelsius: number;
  humedadRelativa: number;
  vientoVelocidadKmh: number;
  vientoDireccionGrados: number;
  codigoCondicion: number;
  esPronostico: true;          // nunca "medición en tiempo real"
}
```

**Proveedor inicial: Open-Meteo**
- API gratuita, sin clave, cobertura global.
- Endpoint: `https://api.open-meteo.com/v1/forecast`
- Variables usadas: `precipitation_probability`, `precipitation`, `temperature_2m`, `relative_humidity_2m`, `wind_speed_10m`, `wind_direction_10m`, `weather_code`
- `precipitation_probability` disponible en modelos que lo soportan (verificar por zona).
- Referencia: https://open-meteo.com/en/docs

**Extensión futura:** OpenWeatherMap One Call 3.0 o WeatherAPI — implementar como segundo `WeatherProvider` sin modificar el resto de la aplicación.

---

## 6. GeoJSON y límites administrativos

**Fuente:** GADM (Global Administrative Areas) — https://gadm.org/  
Versión: GADM 4.1, nivel administrativo 1 (departamentos), 2 (provincias), 3 (distritos).  
Licencia: uso académico y no comercial libre; uso comercial requiere licencia.  
Archivo a usar: `PER_adm1.geojson`, `PER_adm2.geojson`, `PER_adm3.geojson`

**Proceso:**
1. Descargar desde gadm.org, registrar versión y fecha de descarga.
2. Simplificar geometrías con `mapshaper` para reducir tamaño.
3. Enriquecer con códigos UBIGEO del INEI (https://www.inei.gob.pe/).
4. Subir a S3 con caché largo (Cache-Control: max-age=86400).

**Carga por zoom:**
- Zoom < 7: solo departamentos (adm1).
- Zoom 7–10: provincias (adm2).
- Zoom > 10: distritos (adm3).

**Supuesto documentado:** El pronóstico de un punto (lat/lon) se muestra como representativo del distrito; no implica cobertura exacta. Se indica en la ventana emergente: "Pronóstico para punto representativo de [nombre]".

---

## 7. Escala de peligro — motor de reglas

```
Entrada: PronosticoNormalizado + RulesConfig
Salida:  NivelPeligro + motivo (texto en español)

NivelPeligro = "bajo" | "vigilancia" | "peligro_alto" | "peligro_muy_alto" | "sin_datos"
```

**Condiciones evaluables por regla:**
- `acumulado_24h_mm > umbral`
- `acumulado_48h_mm > umbral`
- `max_prob_horaria_pct > umbral`
- `max_intensidad_intervalo_mm > umbral`
- `duracion_lluvia_continua_h > umbral`

**Restricciones del motor:**
- Si datos incompletos o vencidos → `sin_datos`, no evalúa.
- Si `esSimulada = true` → no encola envíos operativos.
- El nivel nunca sube solo por probabilidad; requiere al menos una condición de acumulado o intensidad.

---

## 8. Amazon SES — configuración requerida

**Pasos antes de operar con destinatarios externos (documentados, no automatizados):**

1. Verificar dominio remitente en SES (registro DNS TXT + DKIM).
2. Verificar dirección remitente.
3. Solicitar salida del sandbox de SES (enviar ticket a AWS Support).
4. Configurar política de supresión de rebotes.
5. Configurar notificaciones SNS para rebotes y quejas.

**Mientras esté en sandbox:** solo se puede enviar a correos verificados manualmente en SES.  
**Modo prueba de la app:** `TEST_MODE=true` en Secrets Manager; el worker registra pero no llama a SES.

---

## 9. Infraestructura AWS CDK

```
infra/
  bin/
    app.ts
  lib/
    storage-stack.ts      # DynamoDB + S3
    auth-stack.ts         # Cognito User Pool + grupos
    api-stack.ts          # API Gateway + Lambdas
    scheduler-stack.ts    # EventBridge Scheduler
    queue-stack.ts        # SQS + DLQ
    hosting-stack.ts      # Amplify Hosting
    monitoring-stack.ts   # CloudWatch alarms + budget
```

**Separación de entornos:** parámetro `--context env=dev|prod` en `cdk deploy`.

---

## 10. Supuestos documentados

| # | Supuesto | Impacto |
|---|----------|---------|
| S-01 | Open-Meteo provee `precipitation_probability` para Perú en su modelo por defecto. Verificar al integrar. | Si no, mostrar "probabilidad no disponible" en lugar de cero. |
| S-02 | No existe API pública documentada de SENAMHI para avisos automáticos (a verificar). | Se usa registro manual hasta confirmar. |
| S-03 | Los límites GADM 4.1 son suficientemente precisos para visualización; no son oficiales del INEI. | Se identifica la fuente en la UI. |
| S-04 | Los umbrales del MVP son de demostración; no están validados por SENAMHI. | Se marcan como `esSimulada=true`; no activan envíos operativos. |
| S-05 | La clave de Google Maps se restringe por dominio; es pública y va en variables de entorno del frontend, no en Secrets Manager. | Documentar restricción en Cloud Console. |
| S-06 | Google Earth Engine es extensión opcional; el MVP no depende de esa integración. | No bloquea el MVP. |

---

## 11. Estimación de costos (hipótesis: uso bajo, < 1000 usuarios/mes)

| Servicio | Supuesto | Costo estimado/mes |
|----------|----------|--------------------|
| AWS Amplify Hosting | < 5 GB almacenamiento, < 15 GB transferencia | ~$0–2 |
| API Gateway (HTTP) | < 1M solicitudes | ~$1 |
| Lambda | < 1M invocaciones, 128 MB, < 1s promedio | ~$0–1 |
| DynamoDB (on-demand) | < 1M lecturas, < 500K escrituras | ~$1–3 |
| S3 | GeoJSON + PDFs, < 1 GB | ~$0.03 |
| SES | < 1000 correos | ~$0.10 |
| EventBridge Scheduler | 2 reglas | ~$0 |
| SQS | < 100K mensajes | ~$0 |
| CloudWatch | Logs básicos | ~$1 |
| Secrets Manager | 2 secretos | ~$0.80 |
| **Total estimado** | | **~$5–10/mes** |

Tarifas verificadas en https://aws.amazon.com/pricing/ (diciembre 2026, región us-east-2).  
El costo puede variar; configurar presupuesto en AWS Billing con alerta a $20/mes.

> **Nota:** Open-Meteo es gratuito para uso no comercial con límite de solicitudes razonable. Verificar términos en https://open-meteo.com/en/terms antes de producción.
