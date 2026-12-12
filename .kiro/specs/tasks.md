# Tareas — Vigía Clima Perú

Ordenadas por dependencia. Cada etapa puede desplegarse de forma independiente.

---

## Etapa 1 — Fundamentos del proyecto

### T-01 Crear repositorio y estructura base
**Dependencias:** ninguna  
**Descripción:** Inicializar monorepo con frontend y backend.

```
vigia-clima-peru/
  frontend/        # React + TypeScript + Tailwind
  backend/         # Lambdas TypeScript
  infra/           # AWS CDK TypeScript
  .kiro/specs/     # Especificaciones
  README.md
  .env.example
```

**Criterio de aceptación:** `npm run dev` arranca el frontend vacío sin errores.

---

### T-02 Infraestructura base con CDK
**Dependencias:** T-01  
**Descripción:** Crear stacks CDK para DynamoDB, S3, Cognito y API Gateway.

Stacks a crear:
- `StorageStack`: tablas DynamoDB (`forecast-cache`, `locations`, `alerts`, `bulletins`, `recipients`, `rules`, `audit-log`) + bucket S3.
- `AuthStack`: Cognito User Pool con grupos `visitante`, `analista`, `admin`.
- `ApiStack`: API Gateway HTTP + autorizador Cognito.

**Criterio de aceptación:** `cdk deploy --context env=dev` crea los recursos sin error.

---

### T-03 Configurar autenticación Cognito en el frontend
**Dependencias:** T-02  
**Descripción:** Integrar AWS Amplify Auth (Cognito) en React. Pantallas de login, registro y recuperación de contraseña.

**Criterio de aceptación:** Un usuario puede registrarse, iniciar sesión y cerrar sesión. El token JWT se adjunta a cada llamada a la API.

---

## Etapa 2 — Mapa y pronósticos

### T-04 Preparar GeoJSON de límites administrativos
**Dependencias:** T-02  
**Descripción:**  
1. Descargar GADM 4.1 para Perú (adm1, adm2, adm3).  
2. Simplificar con `mapshaper` para web.  
3. Enriquecer con códigos UBIGEO del INEI.  
4. Subir a S3.  
5. Registrar versión, fecha y licencia en `docs/fuentes-geodatos.md`.

**Criterio de aceptación:** Los archivos GeoJSON están en S3 y se pueden cargar en el navegador en < 2 s para adm1.

---

### T-05 Mapa base con Google Maps
**Dependencias:** T-04  
**Descripción:** Integrar `@vis.gl/react-google-maps`. Cargar límites departamentales (adm1) como capa GeoJSON. Selector de vista mapa/satélite. Zoom y desplazamiento.

**Configuración requerida:**  
- Crear proyecto en Google Cloud Console.  
- Habilitar Maps JavaScript API.  
- Crear clave API restringida por dominio y por API.  
- Agregar clave a `.env.local` como `VITE_GOOGLE_MAPS_KEY`.

**Criterio de aceptación:** El mapa muestra el Perú con límites departamentales coloreados en gris. La clave no aparece en el repositorio.

---

### T-06 Integración Open-Meteo — weather-sync Lambda
**Dependencias:** T-02  
**Descripción:**  
- Implementar `OpenMeteoProvider` que implementa `WeatherProvider`.  
- Lambda `weather-sync` consulta las coordenadas configuradas (MVP: capitales de Lambayeque, Piura, Cajamarca + 5 puntos adicionales por región).  
- Normaliza y guarda en tabla `forecast-cache`.  
- EventBridge Scheduler lo ejecuta cada 60 minutos.

Variables a consultar: `precipitation_probability,precipitation,temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code`  
Endpoint: `https://api.open-meteo.com/v1/forecast`

**Supuesto:** `precipitation_probability` disponible; si no, guardar `null` y mostrarlo como "no disponible".

**Criterio de aceptación:**  
- DynamoDB tiene datos para los puntos configurados.  
- Si Open-Meteo falla, el dato anterior se conserva y se registra el error en CloudWatch.

---

### T-07 API de pronóstico — Lambda forecast
**Dependencias:** T-06  
**Descripción:**  
- `GET /pronostico?lat=&lon=&horas=24|48|72`  
- Lee de caché DynamoDB (punto más cercano a las coordenadas pedidas).  
- Calcula acumulados por período.  
- Calcula máxima probabilidad horaria del período (nunca suma).  
- Devuelve metadatos: fuente, antigüedad, si el dato está vigente/desactualizado/vencido.

**Criterio de aceptación:**  
- Consulta para Chiclayo (-6.77, -79.84) devuelve datos con `esPronostico: true`.  
- Acumulado 24 h = suma de `precipitacionMm` de horas 1–24 (sin duplicados).  
- Probabilidad agregada = máxima horaria, etiquetada correctamente.

---

### T-08 Panel de detalle y tarjetas de pronóstico
**Dependencias:** T-05, T-07  
**Descripción:**  
- Clic en el mapa → llama a `/pronostico` → muestra panel lateral.  
- Tarjetas: probabilidad de lluvia, precipitación acumulada, temperatura, viento, nivel de peligro.  
- Gráfico horario (Recharts) de lluvia y probabilidad para 24 h.  
- Selector temporal 24/48/72 h.  
- Diferenciación visual de datos vigentes, desactualizados y no disponibles.

**Criterio de aceptación:**  
- Seleccionar Chiclayo muestra datos reales de Open-Meteo con la fuente indicada.  
- Si el dato tiene > 90 min, aparece advertencia de antigüedad.  
- Un punto se identifica como "representativo" en la ventana emergente.

---

### T-09 Búsqueda de ubicaciones
**Dependencias:** T-05  
**Descripción:**  
- Búsqueda en encabezado por nombre (departamento / provincia / distrito).  
- Búsqueda por latitud y longitud.  
- Al seleccionar, el mapa se centra y abre el panel de detalle.  
- Datos de localidades se cargan de la tabla `locations` en DynamoDB.

**Criterio de aceptación:** Buscar "Piura" centra el mapa en Piura y muestra su pronóstico.

---

## Etapa 3 — Alertas y motor de reglas

### T-10 Motor de reglas de peligro
**Dependencias:** T-07  
**Descripción:**  
- Implementar evaluador de reglas (ver diseño, sección 7).  
- Reglas de demostración para Lambayeque, Piura, Cajamarca marcadas como `esSimulada=true`.  
- Lambda `alerts` expone `GET /alertas` y `POST /alertas/evaluar`.  
- Lambda `weather-sync` ejecuta evaluación tras cada actualización.  
- Resultados guardados en tabla `alerts`.

**Criterio de aceptación:**  
- Un pronóstico de 25 mm en 24 h con umbral demo de 20 mm produce nivel `vigilancia`.  
- Un 90 % de probabilidad sin acumulado relevante no produce nivel `rojo`.  
- Datos vencidos producen `sin_datos`, no `bajo`.

---

### T-11 Capa de peligro en el mapa
**Dependencias:** T-10, T-05  
**Descripción:**  
- Colorear polígonos GeoJSON según nivel de peligro.  
- Escala: verde / amarillo / naranja / rojo / gris.  
- Leyenda visible con colores, nombres e iconos.  
- Tabla de zonas bajo vigilancia debajo del mapa.  
- Indicar que los colores son estimaciones propias (no avisos oficiales).

**Criterio de aceptación:**  
- Zonas con datos muestran el color correcto.  
- Zonas sin datos muestran gris.  
- La leyenda explica cada nivel en español.

---

### T-12 Pantalla de alertas
**Dependencias:** T-10  
**Descripción:**  
- Lista de alertas activas ordenadas por nivel (rojo primero).  
- Filtro por departamento y nivel.  
- Cada alerta muestra: zona, nivel, motivo, vigencia, fuente.  
- Alertas simuladas se identifican visualmente.

**Criterio de aceptación:** Un analista ve las alertas activas con el motivo en texto claro.

---

## Etapa 4 — Avisos SENAMHI

### T-13 Módulo de avisos SENAMHI
**Dependencias:** T-02  
**Descripción:**  
- Formulario para registrar aviso manualmente: enlace oficial, número, fechas, zona, nivel, texto.  
- Se muestra en capa separada del mapa con etiqueta "Aviso oficial SENAMHI".  
- Vencimiento automático por fecha.  
- El texto oficial no se modifica.

**Supuesto:** No existe API pública documentada de SENAMHI para integración automática (a verificar antes de producción).

**Criterio de aceptación:**  
- Un aviso registrado aparece en el mapa con su capa independiente.  
- Al vencer, pasa a estado "expirado" sin borrar el registro.

---

## Etapa 5 — Boletines preventivos

### T-14 Generador de borradores de boletines
**Dependencias:** T-10, T-13  
**Descripción:**  
- Cuando una regla válida (no simulada en producción) detecta vigilancia o aumento de nivel, generar borrador automáticamente.  
- Formulario para crear borrador manual.  
- Contenido según especificación (RF-06, CA-06.2).  
- Plantillas deterministas de recomendaciones por nivel y zona.

**Criterio de aceptación:**  
- El borrador incluye todos los campos requeridos con datos reales.  
- Las cifras del boletín coinciden con el pronóstico usado.

---

### T-15 Flujo de estados y aprobación
**Dependencias:** T-14  
**Descripción:**  
- Flujo: Borrador → En revisión → Aprobado → Enviado → Vencido.  
- Actualización y cancelación con historial de estados.  
- Vista previa antes de aprobar.  
- Solo analistas y admins pueden avanzar estados.

**Criterio de aceptación:** Un visitante no puede aprobar un boletín (error 403 en el backend).

---

### T-16 Descarga PDF de boletines
**Dependencias:** T-15  
**Descripción:**  
- Lambda genera PDF con PDFKit.  
- Logo, datos de la aplicación, contenido del boletín.  
- Almacenado en S3 con URL firmada temporal (15 min).  
- Protección contra inyección de contenido HTML/JS en PDF.

**Criterio de aceptación:** El PDF descargado contiene todos los campos del boletín sin contenido HTML crudo.

---

### T-17 Publicación web de boletines
**Dependencias:** T-15  
**Descripción:**  
- Página pública `/boletines/:id` accesible sin login para boletines aprobados.  
- Lista pública de boletines vigentes en `/boletines`.  
- Boletines vencidos siguen accesibles como historial.

**Criterio de aceptación:** Un visitante sin cuenta puede leer un boletín aprobado.

---

## Etapa 6 — Directorio y envíos

### T-18 Directorio de autoridades
**Dependencias:** T-02  
**Descripción:**  
- CRUD de autoridades (solo admin).  
- Campos: institución, cargo, nombre, correo, UBIGEO, niveles de interés, estado, es_prueba.  
- No incluir correos reales en datos de prueba.

**Criterio de aceptación:** Un admin puede crear, editar y desactivar una autoridad.

---

### T-19 Integración Amazon SES
**Dependencias:** T-18  
**Descripción:**  
- Lambda `email-worker` consume de SQS.  
- Envía correo HTML con contenido del boletín.  
- Registra resultado en tabla `audit-log`.  
- Modo prueba (`TEST_MODE=true`): registra sin enviar.  
- Idempotencia: no reenvía si ya fue enviado.

**Configuración requerida antes de producción (documentada, no automática):**  
1. Verificar dominio remitente en SES.  
2. Verificar dirección remitente.  
3. Solicitar salida del sandbox de SES.  
4. Configurar notificaciones de rebotes y quejas.

**Criterio de aceptación en modo prueba:** El historial registra el intento con estado "prueba" sin llamar a SES.

---

### T-20 Envío y seguimiento de boletines
**Dependencias:** T-15, T-18, T-19  
**Descripción:**  
- Flujo: Analista aprueba → encola en SQS → `email-worker` selecciona destinatarios por UBIGEO y nivel → envía.  
- Historial con estado SES por destinatario.  
- Período de enfriamiento configurable para evitar reenvíos.  
- Diferencia "aceptado por SES" de "entregado".

**Criterio de aceptación:**  
- Aprobar un boletín y ejecutar el worker registra el intento en el historial.  
- Un segundo intento dentro del período de enfriamiento no reenvía.

---

## Etapa 7 — Administración y auditoría

### T-21 Gestión de reglas y umbrales
**Dependencias:** T-10  
**Descripción:**  
- CRUD de reglas con versionado (solo admin).  
- Cada cambio registra autor, fecha y versión anterior en `audit-log`.  
- Reglas simuladas claramente identificadas; no activables para envíos operativos.

**Criterio de aceptación:** Cambiar un umbral guarda la versión anterior y registra el autor.

---

### T-22 Pantalla de auditoría
**Dependencias:** T-21, T-20  
**Descripción:**  
- Historial de cambios en umbrales.  
- Historial de aprobaciones y envíos.  
- Historial de accesos al directorio.  
- Filtros por fecha, usuario y acción.  
- Solo accesible para admins.

**Criterio de aceptación:** Un admin ve el historial completo con usuario, fecha y detalle del cambio.

---

### T-23 Presupuesto y alertas de consumo
**Dependencias:** T-02  
**Descripción:**  
- Configurar presupuesto en AWS Billing (alerta a $20/mes).  
- Alarma en CloudWatch para errores de Lambda > 10/hora.  
- Alarma para DLQ con mensajes > 0.

**Criterio de aceptación:** El presupuesto aparece configurado en la consola AWS.

---

## Etapa 8 — Calidad y entregables finales

### T-24 Pruebas unitarias de funciones críticas
**Dependencias:** T-07, T-10, T-16  
**Descripción:**  
Cubrir con Jest:
- Cálculo de acumulados (sin duplicar horas, sin convertir null en cero).
- Cálculo de máxima probabilidad horaria (nunca suma).
- Motor de reglas (casos: datos vencidos → sin_datos; probabilidad alta sin acumulado → no rojo).
- Idempotencia del envío.
- Generación de PDF sin inyección HTML.

**Criterio de aceptación:** Todos los tests pasan. Los casos del punto 12 del brief están cubiertos.

---

### T-25 README y documentación
**Dependencias:** T-24  
**Descripción:**  
- README con: descripción, arquitectura, prerrequisitos, instalación, ejecución local, despliegue, eliminación de recursos.  
- `.env.example` sin secretos.  
- `docs/api.md` con endpoints, parámetros y respuestas.  
- `docs/fuentes-geodatos.md` con procedencia, versión y licencia del GeoJSON.  
- `docs/integraciones.md` con estado de cada integración: operativa / pendiente de configuración.  
- `docs/costos.md` con estimación y supuestos.

---

### T-26 Datos de demostración
**Dependencias:** T-05, T-10, T-14  
**Descripción:**  
- Script de seed con datos de demostración para Lambayeque, Piura, Cajamarca.  
- Reglas de demostración marcadas `esSimulada=true`.  
- Boletines de ejemplo en estado `borrador`.  
- Ningún correo real en el directorio de prueba.  
- Todos los datos de demo identificados visualmente con banner "DATOS DE DEMOSTRACIÓN".

---

## Resumen de dependencias

```
T-01 → T-02 → T-03
            → T-04 → T-05 → T-08 → (panel)
            → T-06 → T-07 → T-08
                          → T-10 → T-11
                                 → T-12
                                 → T-13 → T-14 → T-15 → T-16
                                                       → T-17
                                                       → T-20
            → T-18 → T-20
            → T-19 → T-20
T-10 → T-21 → T-22
T-02 → T-23
T-07, T-10, T-16 → T-24 → T-25
T-05, T-10, T-14 → T-26
```
