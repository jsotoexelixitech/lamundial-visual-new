# Monitor de expedientes — inventario de funciones y dónde quedó tras el rediseño

Rediseño solo de presentación y UX. No cambian: `src/lib/expedientes-api.ts`, los parámetros de URL, la lógica de negocio, Nexus/backend. La página pública del cliente (`ExpedientePublicoPage.tsx`, `AccesoCedula.tsx`, `expediente-publico.css`) queda fuera de alcance. Los estilos nuevos van en `expedientes-rediseno.css` (aditivo, con prefijo `mx-` y los tokens `--mx-*` existentes).

Leyenda de la columna «Dónde quedó»: **igual** = sin cambios de lugar ni de comportamiento; **mejorado** = misma función con presentación nueva; **nuevo** = función añadida (no sustituye nada).

## 1. Acceso, permisos y avisos

| # | Función actual | Archivo | Dónde quedó |
|---|---|---|---|
| 1 | Lista de acceso de Nexus (`obtenerAccesoMonitor`): sin acceso muestra «No tiene acceso al monitor de expedientes» | `MonitorExpedientesPage.tsx` | igual |
| 2 | Error al abrir el monitor (`AvisoError`) | ídem | igual |
| 3 | Pantalla «Abriendo el monitor…» | ídem | mejorado: esqueleto en lugar de spinner |
| 4 | Aviso «Acceso libre sin login» (con prefijo «QA ·» según el dominio) | encabezado | igual |
| 5 | Nombre y canal del usuario en el encabezado | encabezado | igual |
| 6 | Administrador: `isPortalAdmin` o acceso libre; abierto por SSO (Sis2000) no ve Configuración | página | igual |
| 7 | Pestaña Configuración solo si `puedeConfigurar` (admin y no SSO) | página | igual |
| 8 | Validar / Observar a mano solo administradores | `DetalleExpediente` | igual |
| 9 | Título de la ventana «Monitor de expedientes \| La Mundial de Seguros» | página | igual |
| 10 | Sin menú del portal, a ancho completo (embebido en Sis2000) | página | igual |

## 2. Navegación y parámetros de URL

| # | Función actual | Dónde quedó |
|---|---|---|
| 11 | Pestañas: Indicadores · Incompletos · Completos · Histórico 2026 · Configuración (admin) | igual; mejorado: contador en Incompletos y Completos |
| 12 | `?tab=indicadores\|incompletos\|completos\|historico\|configuracion` (por defecto indicadores) | igual (mismo nombre y valores) |
| 13 | `?exp=<id>` abre el detalle | igual |
| 14 | `?canal=<código>` / `?productor=<código>` + `?actor=<nombre>` (clic en el ranking de Indicadores filtra la bandeja y pasa a Incompletos) | igual |
| 15 | Pestañas con `role=tablist/tab/tabpanel`, flechas izquierda/derecha | igual; nuevo: Inicio y Fin |
| 16 | Pestañas se montan al abrirse y conservan sus filtros | igual |
| 17 | La pestaña activa se mantiene visible al desplazar la tira (móvil) | igual |
| 18 | Botón «Actualizar» (recarga resumen, pestañas y detalle por `recargaKey`) | igual |
| 19 | Descripción de la pestaña activa (`DescripcionPestana`) | igual |

## 3. Resumen (todas las pestañas) — franja clara bajo las pestañas desde el 7-dic

| # | Función actual | Dónde quedó |
|---|---|---|
| 20 | Barra de avance «Expedientes completos X de Y · N %» | mejorado: «61 de 312 expedientes completos · 19 %» y una sola barra repartida por motivo |
| 21 | Total = Completos + Incompletos, con «?» y «De ellos N validados por IA» | pie de la franja («312 pólizas = 61 completas + 251 incompletas») y «N por IA» junto a Completos |
| 22 | Desglose «Por qué siguen incompletas» (con errores, datos cambiados, no se pudo leer, por validar, analizando, faltan documentos…), línea de suma | leyenda de la barra con cifra y «?» por motivo; clic abre Incompletos (con filtro en errores y datos cambiados); nota «cada incompleta cuenta una sola vez» |
| 23 | Pendientes de pago (aparte del estado documental) | arriba a la derecha de la franja («Pago, aparte: N pendientes de pago») |
| 24 | Cuadre con Nexus y nota «Cifras en pólizas» | pie de la franja |
| 25 | «Ver todo el resumen / Ver menos» en móvil | ya no hace falta: en móvil la leyenda es una lista de una columna con todas las cifras |
| 26 | Cifras animadas (conteo) y barra con carga; sin animación con `prefers-reduced-motion` | igual (conteo en la cifra grande; la barra crece al cargar) |
| 27 | Cargando del resumen (`CargandoMonitor`) | igual, dentro de la franja |
| 28 | **Qué atender hoy**: tarjetas con las categorías urgentes (con errores, datos cambiados, documento sobrescrito, no se pudo leer) y acceso directo a la bandeja ya filtrada | nuevo: `AtencionHoy.tsx`, arriba de Indicadores e Incompletos |

## 4. Bandeja (Incompletos y Completos) — `BandejaExpedientes.tsx`

| # | Función actual | Dónde quedó |
|---|---|---|
| 29 | Título y descripción por pestaña | igual |
| 30 | Búsqueda «Cédula o póliza» (con retardo de 400 ms) | igual |
| 31 | Botón «Filtros» con contador de activos y panel plegable (abierto en escritorio, cerrado en móvil) | igual |
| 32 | Filtros del panel: estado de pago (pagada / pendiente / recibo anulado), área, producto, «Emitida por», emitida desde, emitida hasta | igual |
| 33 | Interruptores: «Con documentos errados», «Datos cambiados», «Documento sobrescrito» (solo Incompletos) y «Archivo cambiado» (ambas) | mejorado: chips con contador (cifras de Indicadores) |
| 34 | Agrupar «Por póliza» / «Por asegurado» | igual |
| 35 | Filtro por canal o productor desde Indicadores, con «Quitar» | mejorado: chip con la misma acción |
| 36 | «Limpiar filtros» | mejorado: visible junto a los chips y en el estado vacío |
| 37 | Resultado del filtro en palabras («24 expedientes con documentos errados…») | nuevo |
| 38 | Chips de filtros activos, cada uno con su «×» | nuevo |
| 39 | Leyenda de estados (`LeyendaEstados`) | igual |
| 40 | Tabla de escritorio: póliza/producto, asegurado, estado, documentos, área/emitida por, recordatorios, acción «Ver» | mejorado: encabezado fijo y densidad cómoda/compacta |
| 41 | Tarjetas en móvil con «Ver documentos y datos» | igual |
| 42 | Fila clicable y con Enter | igual |
| 43 | Filtrado local de respaldo si Nexus no filtra (`conErrores`, etc.) | igual |
| 44 | Paginación: 25/50/100 por página, anterior/siguiente, «N–M de T» | igual |
| 45 | Esqueleto de la primera carga, barra «Actualizando» y estado de error con «Reintentar» | igual |
| 46 | Estados vacíos con pistas y acción «Quitar los filtros» | igual |
| 47 | Chips: estado documental, pago, datos cambiados, cambios detectados, «No enviar» (motivo), «Línea pendiente», requisitos ordenados por gravedad | igual |
| 48 | Densidad cómoda / compacta (se recuerda en el navegador) | nuevo |

## 5. Detalle del expediente — `DetalleExpediente.tsx`

| # | Función actual | Dónde quedó |
|---|---|---|
| 49 | Panel lateral con velo; cierre con «×», clic en el velo y `Esc` | igual |
| 50 | Bloqueo del scroll de la página mientras está abierto | igual |
| 51 | Cabecera: póliza, chips de pago, estado documental, datos cambiados, «No enviar» | igual |
| 52 | Sección Documentos: estado por requisito, motivo, diagnóstico campo a campo (¿Coincide?), enlace al archivo | igual |
| 53 | Cargar documento / Reemplazar (`subirDocumentoMonitor`) | igual |
| 54 | Validar / Observar (a mano en automática) con motivo (`validarRequisito`, `observarRequisito`, `validarArchivo`) | igual |
| 55 | Aviso de operación y recarga del detalle y de la bandeja tras un cambio (`onCambio`) | igual |
| 56 | Datos de la póliza, recordatorios, exclusión vigente | igual |
| 57 | Plegables «Intentos de recordatorio» (reenvíos), «Cambios detectados» y «Eventos» | igual |
| 58 | **Anterior / Siguiente** entre los expedientes de la lista abierta, con «3 de 25» | nuevo |
| 59 | Atajos Alt+← / Alt+→ para anterior/siguiente | nuevo |
| 60 | Trampa de foco (el Tab no sale del panel) y foco devuelto al cerrar | nuevo |

## 6. Indicadores — `IndicadoresExpedientes.tsx`, `IndicadoresKpi.tsx`, `OcrPorCanal.tsx`

| # | Función actual | Dónde quedó |
|---|---|---|
| 61 | Indicadores por área con filtros de fecha desde/hasta y selector de área | igual |
| 62 | KPI (anillo de avance, embudo, barras, sparkline, tarjetas por área) con animación de entrada | igual (respeta `prefers-reduced-motion`) |
| 63 | Ranking por canal y por productor; clic abre la bandeja filtrada (`?canal`/`?productor`) | igual |
| 64 | OCR por canal (admin): selector de producto, cambio de estado por canal, cambio masivo, últimos cambios | igual |
| 65 | Ayudas «?» (`AyudaInfo`) y textos (`ayudas-texto.ts`) | igual |
| 66 | «¿Cómo leer este monitor?» (glosario, recuerda si está plegado) | igual |

## 7. Histórico 2026 — `HistoricoPolizas.tsx`

| # | Función actual | Dónde quedó |
|---|---|---|
| 67 | Filtros: buscar póliza, mes, resultado del OCR, origen, ramo y canal | igual |
| 68 | «Exportar Excel» (`descargarHistoricoExcel`) con estado «Preparando Excel…» y error | igual |
| 69 | Resúmenes por mes, origen, ramo y emisor (15 primeros; el Excel trae todos) | igual |
| 70 | Detalle con orden por fecha, tabla y lista en móvil; enlace a expediente abre el detalle (`?exp`) | igual; nuevo: anterior/siguiente en el detalle |
| 71 | Cifras: pólizas del año, pasaron por el OCR, no pasaron, % | igual |

## 8. Configuración (solo admin, no SSO) — `ConfiguracionExpedientes.tsx`

| # | Función actual | Dónde quedó |
|---|---|---|
| 72 | Alcance, validación (automática/manual), documentos requeridos por producto | igual |
| 73 | Guardar configuración (`guardarConfig`) y aviso; actualiza el modo en la página | igual |
| 74 | Historial de cambios de configuración | igual |
| 75 | Exclusiones de recordatorios: crear (individual y por lote), listar y eliminar; búsqueda de pólizas, actores y puntos de canal | igual |

## 9. Teclado, movimiento y accesibilidad

| # | Función actual | Dónde quedó |
|---|---|---|
| 76 | Flechas en pestañas; Enter en filas; Esc en el detalle | igual |
| 77 | `prefers-reduced-motion`: sin conteos ni animaciones | igual; ampliado a lo nuevo |
| 78 | Objetivos táctiles de 44 px, foco visible | igual; ampliado a lo nuevo |
| 79 | Responsive desde 360 px (tarjetas apiladas, tira de pestañas desplazable) | igual; chips de filtros con desplazamiento horizontal |

## Notas del rediseño

- 7-dic: encabezado claro y compacto (sin la banda oscura), pestañas fijas arriba con subrayado, resumen en una franja y glosario «¿Cómo leer este monitor?» plegado por defecto (se recuerda si el usuario lo abre).
- El resumen, «Qué atender hoy» y los contadores de las pestañas usan una sola llamada `obtenerIndicadores({})` de la página: se quitó la consulta extra que hacía el resumen.
- «Qué atender hoy» muestra lo que trae la lista al hacer clic (pólizas con algún documento en esa situación); la barra cuenta cada incompleta una sola vez, en su primer motivo. Por eso las cifras pueden diferir (p. ej. 146 vs 140) y una línea lo aclara. El contrato de `expedientes-api.ts` no cambia.
- Los contadores de los chips de la bandeja (con errores, datos cambiados, sobrescrito, archivo cambiado) son las cifras globales de Indicadores: informan el volumen total, no el resultado del filtro en curso (ese va en la frase «N expedientes incompletos · …»).
- Los atajos de «Qué atender hoy» aplican el filtro dentro de la bandeja (estado interno); no se añadió ningún parámetro de URL.
- El anterior / siguiente del detalle recorre la página de resultados que se ve (bandeja o histórico), no todas las páginas.
- Estilos nuevos: `expedientes-rediseno.css` (aditivo). Componentes nuevos: `AtencionHoy.tsx`, `bandeja-filtros.ts` (con prueba `bandeja-filtros.test.mjs`).

## Cómo verlo localmente

1. `cd C:\wt\portal-monitor && npm run dev` y abrir `http://localhost:5173/monitor-expedientes`.
2. El monitor lee de Nexus (`expedientes-api.ts`). Sin sesión ni acceso libre mostrará «No tiene acceso». Con Nexus QA y `EXPEDIENTES_ACCESO_LIBRE` activo (según ambiente) se ven datos reales de solo lectura; no se incluyen datos de ejemplo en el repositorio.
3. Para ver solo el diseño sin red, abrir las herramientas del navegador y simular respuestas, o usar un Nexus de QA. No se tocó ningún servidor.
