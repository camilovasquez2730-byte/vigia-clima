# feat: integración PWA, notificaciones push, rotación del mapa y correcciones responsive

Rama: `feature/pwa-push-mobile-map-fixes`

## Cambios

- Responsive: selector de capas y segmentos que se ajustan (sin cortar texto), botones con texto que puede pasar a dos líneas, filas de rutas que se acomodan, área segura de iOS arriba en páginas internas, sin doble margen inferior en paneles, `interactive-widget=resizes-content`.
- Mapa: rotación con dos dedos (leaflet-rotate 0.6.2, nativa: gira el panel del mapa, no el contenedor), zoom y giro a la vez, Mayús + arrastre en escritorio, brújula propia que vuelve al norte, capa de lluvia redibujada en coordenadas de capa, cono de orientación corregido por el giro. Mapa siempre claro.
- PWA: manifiesto (id, nombre, nombre corto, standalone, scope), iconos PNG 192/512, maskable 192/512, Apple 180, metas de iOS, pantalla de carga.
- Perfil: "Instalar Vigía Clima" (iOS con pasos, Android con el aviso nativo o pasos manuales, oculto si ya está instalada) y "Notificaciones" (estados reales, tipos, nivel, "cerca de mí", lugares, prueba).
- Push: tipos por persona, "cerca de mí" (redondeado a 1 km), reportes de personas cercanos, incidentes sobre el recorrido activo, contador en el icono, notificación de prueba desde el servidor, apertura del aviso con respaldo.
- Backend: `POST /oficiales/push/prueba`, `POST /oficiales/suscripciones/estado`; el ciclo de 5 minutos también avisa reportes nuevos; permisos de lectura de Reportes y Rutas; permiso SSM para la API.

## Pruebas

| Comprobación | Resultado |
|---|---|
| Backend `vitest` | 186 pasan, 1 omitida (prueba en vivo) |
| Frontend `vitest` | 45 pasan |
| `tsc` backend y frontend | Sin errores |
| `oxlint` | 0 errores |
| `vite build` | Correcto |
| Desbordes 402x874, 375x667, 360x780, 430x932 (4 pantallas cada uno) | 0 elementos fuera |
| Recorrido real en 402x874 (Piura → clínica) | 0 desbordes; panel termina en la barra inferior; contenido desplazable |
| Rotación táctil emulada (2 dedos, 60°) | Mapa girado, zoom 8 → 9, botones sin girar, brújula visible; un toque vuelve al norte |
| Mapa claro en claro/oscuro/sistema | 0 teselas no OSM, sin filtros |
| Manifiesto | Sin errores; SW activo con scope `/` |
| Push de extremo a extremo (Edge escritorio, WNS) | La notificación de prueba llegó al service worker; segunda prueba bloqueada 1 minuto; desactivar borra la suscripción |

## No verificado en dispositivos físicos

iPhone 16 Pro real, Safari iOS, PWA instalada en iOS, Android real, pantalla bloqueada y app cerrada en teléfono. Se usó emulación de Edge.
