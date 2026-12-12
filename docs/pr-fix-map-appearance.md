# fix: mantener el mapa claro independientemente del tema de la interfaz

Rama: `fix/map-appearance`

## Cambios

- `frontend/src/mapa/MapaBase.tsx`: se quita la prop `oscuro`, las teselas oscuras de Esri y el reemplazo de teselas al cambiar el tema. El mapa usa siempre las teselas claras de OpenStreetMap.
- `frontend/src/pages/Mapa.tsx`: la pantalla del mapa ya no lee el tema (`useTema`) ni se lo pasa al mapa. Se quita la atribución "Esri, HERE, Garmin", que solo aparecía en modo oscuro.
- `frontend/src/index.css`: se quitan `.vg-teselas-oscuras`, `.vg-nombres-oscuros` (filtros de brillo y contraste), la variable `--color-mapa` y los colores del tema en los tooltips de Leaflet. El contenedor del mapa usa colores fijos y `color-scheme: light`.
- `frontend/src/pruebas/tema.test.ts`: 3 pruebas nuevas que fallan si el mapa vuelve a depender del tema.

El modo oscuro de la interfaz no cambia: paneles, menús, botones, formularios y navegación siguen con sus variables de tema.

## Pruebas

| Comprobación | Resultado |
|---|---|
| `npx vitest run` (frontend) | 41 de 41 pasan |
| `npx tsc -b` | Sin errores |
| `npm run lint` (oxlint) | 0 errores. Los avisos son anteriores a este cambio |
| `npm run build` | Correcto |

## Verificación en la vista previa (Edge sin ventana, por el protocolo de depuración)

URL: https://preview-vvxh--vigia-clima-peru.amplify.app

| Caso | Interfaz | Teselas | Teselas no OSM | Filtro en el mapa |
|---|---|---|---|---|
| Claro, móvil 390 px | Clara | 28 | 0 | ninguno |
| Oscuro, móvil 390 px | Oscura | 28 | 0 | ninguno |
| Sistema con dispositivo oscuro, móvil | Oscura | 28 | 0 | ninguno |
| Sistema con dispositivo claro, móvil | Clara | 28 | 0 | ninguno |
| Claro, escritorio 1366 px | Clara | 24 | 0 | ninguno |
| Oscuro, escritorio 1366 px | Oscura | 24 | 0 | ninguno |
| Oscuro, tableta 820 px | Oscura | 60 | 0 | ninguno |

Cambio en vivo de claro a oscuro desde el menú de cuenta: las 24 teselas siguen en pantalla (no se recargan), el centro y el zoom son iguales, la URL no cambia.

Ancho de página igual al de la ventana en los 7 casos: no hay desbordes horizontales.

## Sin verificar

- Celulares reales (iOS y Android). Se usó emulación de pantalla.
- Pruebas manuales de rutas activas y formularios abiertos al cambiar el tema. El mapa no se recrea, así que no deberían perderse.
