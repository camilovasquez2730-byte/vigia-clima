# Requisitos — Vigía Clima Perú

## Descripción general

Aplicación web para monitorear condiciones meteorológicas, consultar pronósticos de precipitación y generar boletines preventivos dirigidos a autoridades locales del Perú. MVP inicial para Lambayeque, Piura y Cajamarca con navegación nacional.

---

## RF-01 Mapa interactivo

**Como** visitante  
**Quiero** ver un mapa del Perú con capas de precipitación  
**Para** identificar zonas bajo vigilancia por lluvia

### Criterios de aceptación

- CA-01.1: El mapa carga con Google Maps JavaScript API, vistas mapa y satélite.
- CA-01.2: El usuario puede hacer zoom, desplazarse y seleccionar una ubicación por clic.
- CA-01.3: Se muestran límites administrativos con GeoJSON y códigos UBIGEO.
- CA-01.4: Hay un selector temporal: próximas 24, 48 y 72 horas; pronóstico extendido hasta 7 días cuando la fuente lo permite.
- CA-01.5: Al clic sobre una zona aparece ventana emergente con valores, fuente, vigencia y ubicación.
- CA-01.6: Las geometrías se cargan según el nivel de zoom y se simplifican para mantener rendimiento.
- CA-01.7: El mapa diferencia visualmente datos vigentes, desactualizados (> 90 min) y no disponibles (gris).
- CA-01.8: La capa de peligro usa la escala: verde / amarillo / naranja / rojo / gris.
- CA-01.9: Un punto representativo se identifica como tal; no se presenta como cobertura exacta del distrito.

---

## RF-02 Búsqueda y consulta de ubicaciones

**Como** visitante  
**Quiero** buscar por departamento, provincia, distrito, localidad o coordenadas  
**Para** consultar el pronóstico de un lugar específico

### Criterios de aceptación

- CA-02.1: La búsqueda acepta nombre de departamento, provincia, distrito o localidad.
- CA-02.2: La búsqueda acepta latitud y longitud en formato decimal.
- CA-02.3: Al seleccionar un resultado el mapa se centra y muestra el detalle.

---

## RF-03 Pronóstico meteorológico

**Como** visitante  
**Quiero** consultar datos de precipitación, temperatura y viento para una ubicación  
**Para** evaluar condiciones actuales y futuras

### Criterios de aceptación

- CA-03.1: Se muestran: probabilidad de precipitación (%), precipitación prevista (mm), temperatura (°C), humedad relativa (%), velocidad y dirección del viento.
- CA-03.2: La probabilidad se muestra como "máxima probabilidad horaria del período" cuando se agrega; nunca como suma.
- CA-03.3: Los acumulados respetan la duración de cada intervalo sin duplicar horas ni convertir datos faltantes en cero.
- CA-03.4: Se distingue si el dato es pronóstico de modelo, estimación de condición actual u observación de estación. No se llama "medición en tiempo real" a una salida de modelo.
- CA-03.5: Los datos se muestran en zona horaria America/Lima.
- CA-03.6: Ante fallo del proveedor se muestra el último dato válido con su antigüedad; si está vencido no se generan alertas automáticas.
- CA-03.7: Hay gráficos horarios de lluvia y probabilidad para las próximas 24 h.

---

## RF-04 Motor de reglas y escala de peligro

**Como** analista  
**Quiero** que el sistema clasifique zonas según reglas configurables  
**Para** identificar cuáles requieren un boletín

### Criterios de aceptación

- CA-04.1: El peligro se clasifica en cuatro niveles: bajo (verde), vigilancia (amarillo), peligro alto (naranja), peligro muy alto (rojo). Gris para datos insuficientes o vencidos.
- CA-04.2: La clasificación considera precipitación acumulada, intensidad por intervalo, duración y umbrales locales; no solo el porcentaje de lluvia.
- CA-04.3: Las reglas son configurables por zona, temporada y ventana temporal. Cada cambio se versiona con autor y fecha.
- CA-04.4: Las reglas de demostración se identifican como "simuladas" y no activan envíos operativos.
- CA-04.5: El sistema no calcula probabilidad de inundación, huaico ni deslizamiento solo con lluvia.
- CA-04.6: Cada clasificación muestra una explicación en lenguaje claro (ejemplo: "El acumulado previsto supera el umbral configurado para esta zona").
- CA-04.7: Datos faltantes producen estado "sin datos" (gris), nunca verde por defecto.

---

## RF-05 Avisos oficiales de SENAMHI

**Como** analista  
**Quiero** registrar y visualizar avisos oficiales de SENAMHI  
**Para** mostrarlos junto a las estimaciones propias sin confundirlos

### Criterios de aceptación

- CA-05.1: Los avisos oficiales y las estimaciones propias se muestran en capas separadas con etiquetas claras.
- CA-05.2: El nivel y el texto del aviso oficial se conservan sin alteraciones.
- CA-05.3: Cada aviso tiene fecha de vencimiento y se marca como expirado automáticamente.
- CA-05.4: La aplicación se identifica como herramienta de apoyo, sin atribuirse autoridad oficial.
- CA-05.5: Si no existe API pública de SENAMHI, el aviso se registra mediante formulario con enlace oficial, número, fechas, zona y nivel.

---

## RF-06 Boletines preventivos

**Como** analista  
**Quiero** generar, revisar y publicar boletines preventivos  
**Para** alertar a autoridades sobre zonas bajo vigilancia

### Criterios de aceptación

- CA-06.1: El sistema genera un borrador cuando una regla válida detecta vigilancia o aumento de nivel.
- CA-06.2: El boletín incluye: código único, versión, título, fecha/hora de emisión, inicio/fin de vigencia, ubicación con UBIGEO, nivel estimado, motivo, probabilidad de lluvia con período indicado, precipitación prevista, acumulados, fuentes, avisos relacionados, recomendaciones de plantilla, responsable y enlace al detalle.
- CA-06.3: El flujo de estados es: Borrador → En revisión → Aprobado → Enviado → Vencido. Incluye actualización y cancelación con historial.
- CA-06.4: Se puede hacer vista previa, editar, descargar en PDF y publicar en web.
- CA-06.5: Las recomendaciones provienen de plantillas deterministas; no se usa IA generativa en el MVP.

---

## RF-07 Directorio de autoridades y envíos

**Como** administrador  
**Quiero** gestionar un directorio de autoridades y enviarles boletines  
**Para** que reciban alertas según su jurisdicción

### Criterios de aceptación

- CA-07.1: El directorio incluye: institución, cargo, contacto, correo verificado, jurisdicción con UBIGEO, niveles y zonas de interés, estado de suscripción.
- CA-07.2: Los destinatarios se seleccionan según jurisdicción y nivel del evento.
- CA-07.3: El envío requiere revisión y aprobación antes de salir; hay modo automático configurable para reglas validadas.
- CA-07.4: Hay modo prueba que no envía a autoridades reales.
- CA-07.5: El historial registra intentos, errores y eventos de entrega; diferencia "aceptado por SES" de "entregado".
- CA-07.6: Hay reintentos controlados y prevención de duplicados con período de enfriamiento configurable.
- CA-07.7: No se inventan correos ni se incluyen destinatarios reales en datos de prueba.

---

## RF-08 Autenticación y control de acceso

**Como** sistema  
**Quiero** validar permisos en el backend para cada rol  
**Para** proteger funciones sensibles

### Criterios de aceptación

- CA-08.1: Tres roles: Visitante (consulta), Analista (revisa y prepara boletines), Administrador (gestión completa).
- CA-08.2: Los permisos se validan en el backend (Lambda), no solo en la interfaz.
- CA-08.3: El envío de boletines sin permisos devuelve error 403.
- CA-08.4: La autenticación usa Amazon Cognito.

---

## RF-09 Historial y auditoría

**Como** administrador  
**Quiero** consultar historial de pronósticos, alertas, boletines y cambios  
**Para** trazabilidad y rendición de cuentas

### Criterios de aceptación

- CA-09.1: Se registra historial de pronósticos con proveedor, modelo, coordenadas, hora de consulta, emisión del pronóstico y período de validez.
- CA-09.2: Se registra historial de boletines con versiones, aprobaciones y envíos.
- CA-09.3: Se registra historial de cambios en umbrales con autor, fecha y versión anterior.
- CA-09.4: La auditoría de envíos es accesible solo para administradores.

---

## RF-10 Actualización automática de datos

**Como** sistema  
**Quiero** actualizar datos meteorológicos mediante tareas programadas  
**Para** mantener pronósticos vigentes sin consultas masivas por usuario

### Criterios de aceptación

- CA-10.1: La frecuencia inicial es configurable; valor por defecto: 60 minutos.
- CA-10.2: Hay caché compartida; los usuarios no disparan consultas al proveedor directamente.
- CA-10.3: Los fallos se registran en CloudWatch y no interrumpen el servicio para datos en caché.

---

## Requisitos no funcionales

| ID | Requisito |
|----|-----------|
| RNF-01 | Toda la interfaz en español. |
| RNF-02 | Zona horaria America/Lima en toda fecha y hora mostrada. |
| RNF-03 | Diseño responsive; vista móvil con paneles plegables. |
| RNF-04 | HTTPS en todos los endpoints. |
| RNF-05 | Secretos fuera del repositorio (Secrets Manager / variables de entorno). |
| RNF-06 | Separación de entornos desarrollo y producción. |
| RNF-07 | Presupuesto y alertas de consumo AWS y APIs externas. |
| RNF-08 | Clave de Google Maps restringida por dominio y API; no tratarla como secreto de servidor. |
| RNF-09 | Límites de solicitudes (rate limiting) en la API. |
| RNF-10 | Validación de entradas en el backend. |
