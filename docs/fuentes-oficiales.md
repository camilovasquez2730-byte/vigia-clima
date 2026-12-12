# Registro técnico: fuentes oficiales de avisos

Verificado el 11 de diciembre de 2026, con consultas reales desde esta computadora y desde AWS (us-east-2).

## Estado por institución

| Institución | Estado | Cómo se consulta | Credenciales |
|---|---|---|---|
| SENAMHI · avisos meteorológicos | Conectado | WFS público de IDESEP (`g_aviso:view_aviso` y `view_aviso_aux`) | No |
| SENAMHI · PHISIS (ríos) | Conectado | WFS público de IDESEP (`g_dbphisis:aviso_hidro_pub`) | No |
| INDECI · COEN | Conectado, con límite | RSS `https://portal.indeci.gob.pe/emergencias/feed/` + cada publicación | No |
| CENEPRED · SIGRID | No conectado | JSON `escenario-aviso/data-lluvia` (868 filas). El territorio es texto libre ("SIERRA CENTRO Y NORTE"), sin UBIGEO ni polígono | No |
| GEOPERÚ | No conectado | Visor con `/api/datos` y WMS. No se halló un servicio de avisos | No lo sabemos |
| ANA | No conectado | Sin servicio de avisos consultable hallado | Por confirmar |
| COER y municipalidades | No conectado | No hay un canal único. Necesita acuerdo con cada gobierno regional | Por confirmar |

## Límites que hay que conocer

1. `www.senamhi.gob.pe` no responde desde AWS (la conexión se corta). Por eso el texto del aviso (descripción por día) no se lee. Sí se leen número, fechas, niveles, polígonos, departamentos, provincias y cancelación.
2. En SENAMHI, `pub = 4` significa aviso cancelado. Se comprobó con 4 de 4 avisos que la web marca como cancelados.
3. Los códigos de fenómeno de SENAMHI no distinguen temperatura diurna y nocturna. El título dice "Incremento de temperatura". Los códigos sin nombre comprobado salen como "Fenómeno meteorológico".
4. INDECI publica la cobertura territorial dentro de un PDF. No se procesa. Esos avisos salen como "sin cobertura geográfica disponible". Los reportes de emergencia sí traen el distrito en el título y se ubican.
5. PHISIS solo da estaciones. El aviso afecta al río y a sus orillas, no a todo el distrito. La cuenca viene como texto. No se calcula la cuenca de la persona.
6. El servicio `http://phisis.senamhi.gob.pe:8765/...` (centros poblados) no responde desde Internet. No se usa.
7. Los polígonos se simplifican a unos 1 000 m. El límite distrital se simplifica a unos 90 m.

## Reglas de territorio

- Con polígono oficial y un punto exacto: se usa la intersección. Estar fuera del polígono es estar fuera del área.
- Con un distrito elegido (lugar guardado): se usa la lista de distritos con puntos de referencia dentro del polígono.
- Un aviso solo departamental nunca se asigna a un distrito. Sale como "región".
- Sin cobertura legible: solo aparece en "Todo el Perú". Nunca notifica.

## Estados

`vigente`, `programado`, `actualizado` (cambió desde que se registró), `cancelado`, `vencido`, `sin_vigencia`. Un documento "sin vigencia" cuenta como vigente solo 36 horas.

## Arquitectura

EventBridge Scheduler (cada 5 minutos) -> Lambda `OficialesSync` -> DynamoDB `Oficiales` + S3 `oficiales/geo/` (polígonos) -> Lambda `OficialesApi` -> API Gateway -> frontend.

- Reintentos con espera 1, 2 y 4 segundos. Un 4xx no se reintenta.
- Candado en DynamoDB: dos ciclos no corren a la vez.
- Una fuente caída no borra lo anterior. Se cuenta el error y se muestra la antigüedad.
- Un aviso de PHISIS se cancela tras dos ausencias seguidas.
- Duplicados: el identificador es `fuente:idOficial`. Un cambio sube la versión.
- Notificaciones: Web Push (VAPID). La clave privada está en SSM `/vigia/vapid/privada`. Solo se guarda el UBIGEO del distrito. Un aviso por cambio y por persona.

## Datos de límites

`backend/data/ubigeo.json.gz` (1 873 distritos, INEI). Se regenera con `node scripts/importar-ubigeo.mjs`. Viaja dentro del paquete de la Lambda.

## Pendiente

- Procesar los PDF de INDECI para obtener su territorio.
- Conseguir el texto de los avisos de SENAMHI (hace falta un canal que responda desde la nube, o un convenio).
- CAP: no se halló un servicio CAP público en ninguna de las fuentes.
- ANA, CENEPRED, COER y municipalidades.
- Cuenca hidrográfica de la persona.
- Guardar la preferencia de avisos en la cuenta.
