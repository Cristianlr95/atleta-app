# Roadmap unificado de Atleta

**Corte del inventario:** 27 de noviembre de 2026. Las secciones por lote recogen avances posteriores. Al 30 de noviembre, `codex/beta-20261102` apunta a `45272d7` en frontend y `5a72fa6` en backend. [Beta web](https://atleta-beta.pages.dev/home)

## ATLETA-LOTE-01A · 29 de noviembre de 2026

Base publicada previa al lote: frontend `45272d7`, backend `be498c7`. Evidencia local posterior al corte histórico del inventario. GO para el siguiente lote.

| Tarea | Evidencia local | Estado |
|---|---|---|
| R1-01 | Perfil sin valoraciones muestra vacío. Integración HTTP con persistencia cerrada devuelve 200 para historial vacío, general, por rol y por período, con goles, asistencias y MVP en la fixture con partido. | PASS |
| R1-02 | El resumen lee `TeamStats` persistido y se inicializa en cero. El contrato `external-record` calcula PJ/V/E/D y puntos desde partidos finalizados con dos equipos distintos, cuenta amistosos y partidos por puntos y excluye internos. | Pendiente definir si la ficha muestra ese récord o un agregado propio y qué partidos incluye. |
| R1-03 | Plantel conserva cero y excluye ausencias y fallos de la cobertura. Convocatoria deja de interpretar OVR nulo como cero. El 65 de respaldo para balanceo sigue vigente. | PASS local, frontend `63f2409`. |
| BE-RANK-01 a 05 | Fixture de dos equipos y dos posiciones valida goles, MVP y resultados por alcance. Asistencias verificadas para equipo y trayectoria en Plantel. Ranking no expone asistencias por posición. | PASS para contratos existentes, backend `7f69d13` solo pruebas. Pendiente definir si Ranking debe exponer asistencias y por qué alcances. |

Verificación: 13 pruebas dirigidas de Perfil, 59 de convocatoria, Plantel y Ranking, lint frontend, integración HTTP de ratings, 49 pruebas dirigidas de API/repositorio y una reejecución del caso ampliado. Sin QA manual ni publicación durante el lote.

### Checklist acumulado PC y Android

- [ ] Perfil de jugador sin valoraciones y de jugador con partidos. Contrastar métricas e historial general y por posición.
- [ ] Equipo con amistoso externo y partido interno finalizados. Contrastar ficha y récord externo conforme a la decisión de producto.
- [ ] Plantel y convocatoria con OVR real cero, otro de 80 y un jugador sin valoración. Media 40, cobertura 2/3 y reserva sin valoración visible.
- [ ] Ranking con dos equipos, dos posiciones y más de cinco partidos. Contrastar goles, MVP y orden de resultados por alcance. Contrastar asistencias de equipo y trayectoria en Plantel.

## ATLETA-LOTE-01B · 29 de noviembre de 2026

- **R1-04 · PASS local.** Pruebas dirigidas de creación, invitación y confirmación, eventos, límites del cierre, marcador, voto duplicado y expiración MVP. Queda la espera natural para QA manual.
- **R1-05 · PASS en los casos ejecutados.** El capitán debe transferir antes de abandonar o dar de baja su cuenta si hay sucesor elegible. La baja del capitán sin sucesor archiva el equipo. Verificados permisos tras transferencia, función DT, revocación y roles de partido. Se conserva evidencia PostgreSQL previa. Tres casos de capitanía condicionados a PostgreSQL quedaron omitidos en esta ejecución.
- **R1-06 · PASS local para los contratos probados.** Perfil, Social, Equipos, Partidos, Ranking y MVP. Cobertura nueva de rutas y parámetros Social en frontend (`9510004`) y respuesta 403 al leer recursos privados ajenos en backend (`5332ead`). Ambos commits contienen solo pruebas.
- **Verificación dirigida.** 13 pruebas frontend y seis en la repetición del smoke con Social. Backend: 180 aprobadas y cuatro omitidas por condiciones de PostgreSQL, incluida una de roles de partido. Perfil y Social pasaron en ejecuciones aisladas.
- **GO para LOTE-02.** DP-01 y DP-02 siguen pendientes de aprobación explícita. Sin cambios de producto ni publicación.

### Checklist acumulado PC y Android · Integridad

- [ ] Recorrer convocatoria y confirmación con dos cuentas. Registrar eventos, contrastar marcador y cerrar dentro de la ventana natural. Comprobar rechazo antes y después de la ventana.
- [ ] Votar MVP desde una cuenta elegible, repetir el envío y comprobar el rechazo al expirar. Verificar el resultado en las vistas participantes.
- [ ] En equipos QA, comprobar abandono y baja del capitán con sucesor y baja sin sucesor. Confirmar permisos del excapitán, conservación de DT y rechazo de access y refresh de sesiones revocadas.
- [ ] Comprobar que una segunda cuenta recibe 403 al acceder a invitaciones y notificaciones privadas ajenas.

## ATLETA-LOTE-02A/B · 29 de noviembre de 2026

- **02A · PASS local en la muestra.** Objetivo de 48 px en botones, campos compartidos y pestañas de Partidos, etiquetas e iconos mayores, foco visible, borde de campos con contraste mayor o igual a 3:1 y zoom habilitado. Chromium a 320/390/768/1440 px. H6 conserva la barra compartida ya alineada. Commit `be79f1f` y ajuste del viewport en `950c751`.
- **02B · PASS local.** UX-BOOT-01 usa el logo oficial y comunica conexión con el servidor. La configuración bloqueada vence a los 10 s y permite reintentar. La recuperación ONB se reutiliza ante 503 y bloquea acciones simultáneas. Commit `950c751`.
- **Evidencia.** 10 casos Playwright con API sintética, 11 pruebas unitarias dirigidas, lint y build de producción aprobados. [Capturas antes/después a 390 y 1440 px](docs/lote-02-evidencia/). Auditoría completa de accesibilidad, zoom real y Android físico pendientes.
- **GO para LOTE-02C/D.** DP-01, DP-02 y las cuatro pruebas PostgreSQL siguen pendientes.

### Checklist PC y Android · Interfaz y resiliencia

- [ ] PC: zoom real al 200 %, foco por teclado y pestañas de Partidos. Comprobar que la barra inferior sigue alineada y accesible al desplazar.
- [ ] Android: probar campos, botón de mostrar contraseña y pestañas con tamaño de fuente ampliado. Comprobar 48 dp y reducción de movimiento.
- [ ] PC y Android: arranque en frío con conexión lenta, pérdida y recuperación de red, un único reintento activo y continuación hacia el destino original. Verificar la lectura del aviso y del error con lector de pantalla.

## ATLETA-LOTE-02C/D · 29 de noviembre de 2026

- **02C · PASS con fixtures.** Acceso, registro y onboarding, Inicio y navegación, creación y convocatoria, confirmación y cierre, MVP, Perfil e historial, Equipos y Plantel, capitanía, Ranking, Social y Ajustes. MVP ya no reinicia el sondeo ni muestra una confirmación tardía al abandonar la vista (`ac8bcbb`).
- **02D · PASS en la muestra.** Botones MVP nombran al candidato y cierre y votación anuncian carga y error (`76008b8`). Se comprobó teclado, nombres, alternativa textual de Perfil y Plantel, tacto, regresión visual a 320/390/768/1440 px, zoom CSS al 200 % y movimiento reducido en capitanía. Las correcciones de interfaz fueron semánticas.
- **Pruebas.** 53 ejecuciones Playwright aprobadas en tres rondas dirigidas, con reejecuciones de Plantel y Ranking tras ajustar expectativas obsoletas. 25 unitarias, lint y build de producción aprobados. Quedan QA manual, zoom real, lector de pantalla y dispositivos Android físicos.
- **GO para LOTE-03 Android.** DP-01, DP-02 y las cuatro pruebas PostgreSQL siguen pendientes.

### Checklist PC y Android · Flujos accesibles

- [ ] Interrumpir un voto MVP pendiente regresando al partido y confirmar que no aparece un aviso tardío. Volver a MVP y comprobar el voto registrado.
- [ ] Con lector de pantalla, distinguir candidato y estado de voto. Provocar un error recuperable en MVP y cierre, comprobar anuncio y reintento.
- [ ] Con teclado y texto ampliado, recorrer los resultados de Ranking, leer las alternativas de los gráficos de Perfil y Plantel y confirmar el retorno del foco tras cerrar una ficha.
- [ ] Probar confirmación de descarte en capitanía y reducción de movimiento con las opciones del sistema.

## LOTE-03 Android · 29 de noviembre de 2026

APK debug compilada, firmada con la clave debug existente e instalada en emulador API 35. Corregidos el respaldo de API local en producción (`9b4c340`) y el contraste de iconos del sistema (`8ec7fc1`). Verificados Login, Registro, teclado y Atrás en la muestra, además de 335 unitarias, 23 Playwright, lint y build. **NO-GO para release:** backend/CORS nativo sin confirmar, recorridos autenticados y QA físico pendientes. DP-01, DP-02 y las cuatro pruebas PostgreSQL continúan pendientes. [Matriz, APK y checklist](docs/lote-03-android/verificacion.md)

## LOTE-03F Android · 30 de noviembre de 2026

El hotfix `5a72fa6` desplegado manualmente en Render cierra el bloqueo de conexión nativa del LOTE-03. La evidencia del 29/11 registra readiness y preflight Android/web HTTP 200, origen externo HTTP 403, 6/6 pruebas CORS y login en Samsung S23 Ultra. Git confirma el mismo SHA remoto. El SHA-256 de la APK debug V2 coincide con el registrado. [Evidencia Android](docs/lote-03e-manual/)

| Bloque | Estado | Criterio para avanzar |
|---|---|---|
| A · Consolidación | Cerrado | CON-01 confirma que `7253ac3` y `93d83ea` son equivalentes y que `7f69d13` y `5332ead` siguen locales. CON-02 revisa V3 sobre `c1d8c9e`, confirma selectores y guarda los 20 archivos del diff funcional en un parche binario verificado. Lint y 19/19 unitarias de autenticación aprobados. CON-03 registra el plan en este roadmap. [Respaldo V3](docs/lote-03e-manual/backup-v3-20261130.patch) |
| B · Safe areas y navegación nativa | Implementado · verificación local | NAT-01 a NAT-05 completados en código. Validación en Android físico pendiente. |
| C · Encabezados y retorno | Implementado · verificación local | HDR-01, HDR-02, NAV-01 y NAV-02 verificados en Chromium. Retorno físico pendiente. |
| D · Gestión de sesión | Implementado · verificación local | SES-01 a SES-03 verificados con API simulada y pruebas unitarias. Comprobación física pendiente. |
| E · Refinamiento visual | Pendiente | Revisar Perfil, Plantel y Ranking, el espacio inferior de Registro y el icono V3 bajo las máscaras del launcher físico. |
| F · Regresión y APK | Pendiente | Ejecutar regresión frontend y Android, compilar e instalar una APK trazable y registrar su hash. Validar los recorridos físicos antes de decidir distribución. |

El respaldo de A conserva el diff original de V3. El foreground V3 elimina el marco visible en V2 y los launchers legados conservan sus archivos V2. Los ajustes de Gradle quedan locales. La compilación, instalación y revisión física de V3 siguen pendientes.

### Verificación de NAT-01 a NAT-05

| Tarea | Estado local | Evidencia y validación pendiente |
|---|---|---|
| NAT-01 · Fuente de insets | Implementado | `SystemBars` de Capacitor 8.6 toma barras y recortes del sistema. Con WebView ≥140 y `viewport-fit=cover` entrega los valores a CSS. En WebView anteriores aplica padding nativo e inyecta cero. Ionic usa los valores inyectados con fallback a `env(safe-area-inset-*)`. Falta observar la entrega en API 35/36. |
| NAT-02 · Protección superior | PASS simulado | El contenedor de rutas aplica los cuatro insets una vez, incluidos los recortes laterales. Comprobar barra de estado y cámara en Samsung. |
| NAT-03 · Protección inferior | PASS simulado | Los footers vuelven al flujo de Ionic, usan su altura efectiva y comparten espaciado. Inicio, Partidos, Ranking, Perfil y Plantel pasan la comprobación de geometría y acceso al final. |
| NAT-04 · Compatibilidad | PASS web y simulado | Chromium sin desbordamiento horizontal a 320/360/390 px con insets simulados y en web a 390/1440 px. Falta comprobar gestos y tres botones en Android físico. |
| NAT-05 · Viewport y teclado | PASS simulado | `adjustResize` en el manifiesto. Login, Registro, recuperación y creación de partido permiten alcanzar sus campos o CTA con viewport reducido. Falta verificar apertura y cierre del IME real. |

Commit local `edec3a4`. Aprobados 12 Playwright en Chromium con fixtures, 19 unitarias de autenticación, lint, tipado de la configuración Capacitor y parseo del manifiesto. **GO para C** con la validación física de B pendiente para la regresión de F. [SystemBars](https://next.capacitorjs.com/docs/apis/system-bars) · [Insets en Android WebView](https://developer.android.com/develop/ui/views/layout/webapps/understand-window-insets)

### Verificación de HDR-01, HDR-02, NAV-01 y NAV-02

| Tarea | Estado local | Evidencia |
|---|---|---|
| HDR-01 · Encabezado principal | PASS web y simulado | `PageNav` en Inicio, Partidos, Ranking y Perfil. Incluye título, contexto y acciones opcionales. Geometría verificada a 320/360/390/1440 px con insets simulados. |
| HDR-02 · Encabezado secundario | PASS web | Patrón aplicado a Plantel, Ajustes, perfil público, flujos de partido y cancha, Jugar, Social, Estadísticas, Registro y recuperación. Volver tiene nombre accesible y área de 48 × 48 px. Título largo comprobado con texto ampliado a 320 px. |
| NAV-01 · Retorno visual | PASS web | Se conserva el origen en la pila de Ionic y se reemplaza la ruta directa por un destino interno definido en la configuración. Pruebas de foco al volver a Inicio, pestaña de Partidos y borrador de Plantel con retorno a Social. |
| NAV-02 · Retorno nativo | PASS simulado | Capacitor activa el evento de Ionic. Diálogos y menús conservan prioridad sobre la ruta y el guard de Plantel sigue decidiendo si se abandona el borrador. En pantallas raíz, Atrás mantiene la ruta activa. Validar gesto y botón físico en Android durante F. |

Commit local `6226d02`. Aprobados 22 casos Playwright en Chromium, incluidas las regresiones de insets y footers, 67 unitarias dirigidas, lint y tipado. **GO para D**. [Eventos de retorno de Capacitor 8](https://capacitorjs.com/docs/apis/app#addlistenerbackbutton-)

### Verificación de SES-01 a SES-03

| Tarea | Estado local | Evidencia |
|---|---|---|
| SES-01 · Acceso a Ajustes | PASS web | Acción Ajustes visible en el encabezado de Perfil, con nombre accesible y objetivo mínimo de 48 × 48 px. Responde al primer toque tras abrir Perfil desde la navegación inferior. |
| SES-02 · Cierre de sesión | PASS simulado | Acción separada de Eliminar cuenta, con confirmación, cancelación y estado de progreso. Se reutiliza `POST /athletes/auth/logout`. La limpieza local empieza de inmediato y la espera remota vence a los 4 s. Si falla la red o coincide una rotación, se informa que la revocación remota quedó sin confirmar. |
| SES-03 · Seguridad y limpieza | PASS local y simulado | Se borran credenciales y datos del usuario y se conservan preferencias globales. Se cancelan peticiones autenticadas, refresh y canales SSE. Se descartan resultados de una sesión anterior y se restablece la pila de Ionic en Login. Chromium verificó historial, acceso directo protegido y cambio de cuenta con una respuesta tardía. |

En F queda verificar en Android físico el gesto y botón Atrás después del cierre, la salida sin red y la limpieza de notificaciones nativas. La API de beta documenta la revocación del refresh presentado. Una rotación simultánea puede haber emitido otro token en el servidor. [Cancelación de peticiones en Angular](https://angular.dev/guide/http/making-requests)

Commit local `e0c2224`. Aprobadas 73 unitarias dirigidas, seis casos Playwright en Chromium, lint y tipado. **GO para E** con la comprobación física de D pendiente para F.

## Avance

- **Implementado** · 12/22 (54,5 %)
- **Publicado en beta** · 11/22 (50,0 %)
- **Verificado en beta** · 5/22 (22,7 %)

Cada fila del inventario cuenta una vez y tiene el mismo peso. **Implementado** significa que existe una solución o evidencia de cierre local para todo el alcance de la fila. **Publicado** requiere evidencia de que el alcance completo está en beta. **Verificado** requiere que se haya probado el criterio de cierre en beta. Los estados parciales no suman al numerador. Las tres columnas usan el mismo denominador y se leen por separado. Son indicadores del inventario actual, no una estimación del esfuerzo restante.

## Orden de trabajo

1. **QA funcional.** Corregir el historial de Perfil con partidos y el mensaje sin valoraciones. Aclarar el alcance del resumen general del equipo y contrastarlo con su récord externo. Ampliar la muestra a varios partidos para diferenciar equipo, posición y trayectoria. Verificar el recorrido de convocatoria, cierre en la ventana natural, MVP y notificaciones. [Evidencia de beta del 27/11](docs/qa-beta-estadisticas-2026-11-27.md)
2. **QA visual y accesibilidad.** Mantener la revisión física pendiente hasta contar con dispositivos y lectores de pantalla. Probar estados de carga, vacío, error y recuperación en el entorno de prueba.
3. **Decisiones de producto.** Resolver las reglas de XP, el tratamiento de canchas antiguas y la disponibilidad de una copia autorizada para analizar OVR histórico. La distribución Android depende de la configuración de release y la firma.

## Inventario vigente

| Bloque | Implementado | Publicado | Verificado | Evidencia o criterio de cierre |
|---|---|---|---|---|
| CAP-03 y CAP-05 · Invitación, retirada y transferencia | Sí | Sí | Sí | Flujos autenticados y permisos según capitanía activa. La función de DT se conserva al pasar a jugador. |
| CAP-05 · Abandono y baja del capitán | Sí | Sí | Parcial | Faltan evidencias en beta de los casos con y sin sucesor, incluida la protección del último capitán. |
| CAP-03A/B/C · Edición y archivado | Sí | Sí | Sí | Fundador pierde permisos al transferir. El sucesor puede editar y archivar. |
| CAP-06 · QA de capitanía y migraciones | Sí | Sí | Parcial | V030/V031 y recorrido JWT cubiertos en PostgreSQL aislado. Falta enlazar evidencia de ambas migraciones en la beta actual. |
| BETA-UX-08 · Mi equipo en Inicio | Sí | Sí | Sí | Dos cuentas en beta confirmaron ubicación y cambio de controles al transferir. |
| SEC-01 · Revocación de sesiones | Sí | Sí | Sí | Baja 204 y rechazo 401 de access y refresh de dos sesiones en beta. |
| SEC-02 · Roles de partido | Sí | Sí | Parcial | Beta confirmó los roles del organizador y el jugador en el flujo normal. La solicitud explícita de capitanía se cubrió en PostgreSQL local. |
| H0/H3/H5/H7 · Línea base y pulido de Inicio, Perfil, Plantel y Ranking | Sí | Parcial | Parcial | Aprobación visual local y evidencia de Inicio en beta. Falta contrastar el alcance completo de las pantallas con la beta actual. |
| H1/H2/H6 · Fundamentos de interfaz | Parcial | — | — | Completar tipografía y contraste fuera de la barra, foco, tamaños táctiles y zoom del navegador. |
| BE-PLANTEL-01/02/03 · Estadísticas e historial | Sí | Sí | Parcial | Tabla y ficha coinciden con la API en PJ, goles y asistencias para la muestra del 27/11, incluidos cero y ausencia. Falta un caso con totales distintos por alcance y decidir el tratamiento del resumen general tras el amistoso. |
| BE-PLANTEL-04 · OVR del plantel | Parcial | Parcial | Parcial | La beta mostró OVR medio 73,1 y cobertura 5 de 6 contra la API. Quedan OVR individual de cero y la verificación de la corrección de OVR nulo en convocatoria. |
| BE-RANK-01 a 05 · Datos de ranking | Sí | Sí | Parcial | La beta muestra puntuación, PJ, goles, MVP y resultado de un partido en Global, Ataque y Equipo. Faltan una serie de resultados y cifras distintas entre alcances. |
| Partidos · Convocatoria, cierre y MVP | Sí | Sí | Parcial | En beta se confirmó el amistoso 6 con resultado 2–1 y MVP resuelto. Se ajustó el inicio del partido sintético para entrar en la ventana. Quedan la espera natural y los avisos. |
| Correo y notificaciones remotas | Parcial | Parcial | — | Recuperación comprobada con SMTP local y sincronización push implementada. Validar proveedor y recepción en dispositivo real. |
| QA visual y accesibilidad | Parcial | — | — | Ampliar cobertura de acceso, onboarding, partidos, equipos y Social. Verificar teclado, lector de pantalla y dispositivos físicos, y registrar capturas con versión y estado. |
| OVR histórico | Parcial | — | — | Diagnósticos preparados. Falta una copia PostgreSQL autorizada para el análisis de solo lectura. Cualquier recálculo requiere una decisión posterior. |
| Permisos sensibles y canchas antiguas | Parcial | Parcial | — | Conserva la protección de canchas e incluye reglas pendientes de confianza y de asignación para canchas sin creador. |
| XP · Reglas y balance | Parcial | — | — | Definir reglas y límites del motor independiente antes de conectarlo al flujo deportivo. |
| QA de contratos y autorización | Parcial | — | — | Completar smoke frontend-backend con servicios vivos, revisar autorización de Social/Perfil y documentar responsables de endpoints sin consumidor. |
| Android · Distribución | Parcial | — | — | Hay evidencia de compilación y pruebas de desarrollo. Falta configuración de release, firma y prueba del artefacto final en dispositivo. |
| Mantenimiento frontend | Parcial | — | — | Revisar dependencias de desarrollo y la fijación temporal de Piscina en una entrega acotada. |
| Operación · Código de invitación | Sí | Sí | Sí | Rotación verificada el 27/11 en Render sobre `24d9b0c`. La API rechazó el registro sin código o con un código ficticio (403), aceptó el alta temporal con el nuevo (201) y permitió iniciar sesión (200). La cuenta se anonimizó (204) y su siguiente inicio de sesión fue rechazado (401). |

`—` indica que no se acredita esa etapa para el alcance de la fila. Las tareas de QA, operación o decisión pueden no requerir publicar código. Se mantienen visibles en el denominador como trabajo del roadmap.

## Fuentes históricas y evidencia

- [Plan de auditoría de julio](docs/plan-implementacion-50-por-ciento.md). Registra el primer hito de **10/19 (52,6 %)** y el cierre del inventario original de **19/19 (100 %)**. Las estimaciones de avance de las memorias pertenecen a otros cortes.
- [Backlog técnico original](atleta-app/docs/backlog.md), [roadmap frontend versionado](atleta-app/docs/roadmap-frontend.md) y [roadmap de pulido visual](docs/roadmap-pulido-visual-2026-11-07.md). Conservan criterios y evidencia de cada etapa.
- [Roadmap HTML del 2 de noviembre](docs/roadmap-atleta.html). Conserva avances y pendientes de la primera beta.
- [Memoria frontend](atleta-app/docs/memory.md), [memoria backend](atleta-server/docs/memory.md) y [auditoría de OVR histórico](atleta-server/docs/auditoria-ovr-historico.md). Las memorias reflejan la revisión de cada checkout.

Para actualizar el roadmap, cambiar la fila existente, registrar el SHA o evidencia que justifica el cambio y recalcular los tres indicadores. Si se agrega o divide una fila, indicar el cambio de denominador.

## CHECKPOINT-20261201 — Consolidacion local y auditoria

- Frontend: rama `checkpoint/atleta-20261201`, commit funcional `cad274a14c23dbe27ade13aaa8b51ab83d24e8d8`, base `e0c2224`.
- Backend: `5a72fa6`, sin cambios funcionales nuevos en el worktree auditado.
- E-02: Perfil, radar y trofeos; E-03: equipo ficticio restringido a demo explicita; E-03A: creacion directa de equipos y acceso al Plantel. QA local parcial.
- DS-01/02/03: superficies Clean Tactical, navegacion inferior, Inicio, Jugar y creacion de equipos. Implementados localmente.
- DS-04A/B: Plantel responsive y reorganizacion de informacion. 38/38 unitarias dirigidas; build dev aprobado. DS-04C/D pendientes.
- Auditoria recuperada: 347/347 unitarias frontend, 21/21 backend dirigidas, build debug correcto. Playwright 41/55 inicialmente, 12/14 recuperados en reejecucion; 2 fallos persistentes de foco de modal. Evidencia con fixtures; no equivale a QA real integral.
- INV-01A: invitacion real persistida y notificacion no leida; Social accesible por URL directa. Inicio no contabiliza invitaciones de equipo. Duplicidad HTTP 400 sin cuerpo. Fallo de Amistades puede ocultar Equipos.
- Presupuesto CSS de Plantel excede advertencia de produccion; dependencias de desarrollo requieren revision.
- Los indicadores historicos de 22 bloques permanecen sin cambios hasta reconciliar criterios de cierre y evidencia beta.
- Archivos generados, capturas de QA y cambios Gradle locales se conservan fuera del commit funcional para revision. No hay despliegue autorizado.

### Lotes de estabilizacion (propuestos)

| ID | Prioridad | Alcance | Estado |
|---|---|---|---|
| AUD-00 | P1 | Consolidacion Git y respaldo | Commit local; push por verificar |
| AUD-01 / AUD-02 | P0 | Navegacion, Social, contador, aislamiento de errores, invitaciones y QA de dos cuentas | Pendiente |
| AUD-03 | P1 | Plantel, foco, capitania y CSS | Pendiente |
| AUD-04 | P1 | Ciclo de partidos, cierre y MVP | QA real pendiente |
| AUD-05 | P1 | Ranking, OVR, XP e historial | QA y decisiones pendientes |
| AUD-06 / AUD-07 | P1 | Seguridad, sesiones, V029/V030/V031 e integridad | Verificacion pendiente |
| AUD-08 | P1 | Arquitectura, rendimiento y dependencias | Pendiente |
| AUD-09 / AUD-10 | P2/P1 | Clean Tactical, responsive y accesibilidad | Parcial |
| AUD-11 | P0 | Regresion integral y pruebas reales | Pendiente |
| AUD-12 | P0 | Android fisico, operacion y release | NO-GO |

GO: desarrollo local y QA controlado. NO-GO: merge a beta/produccion y APK release. Mantener la invitacion pendiente para QA. No resolver DP-01/DP-02 sin decision de producto.


## 2026-12-01 - Checkpoint Plantel DS-04C/D

- LOTE-01A/B/C: commit local e2a2ef8; cinco tabs, invitaciones de equipo en Inicio, aceptacion y persistencia verificadas con QA local; 349 pruebas unitarias aprobadas. Rechazo, permisos efectivos y E2E pendientes.
- DS-04C: filas compactas, capitan primero, OVR y rol visibles, estadisticas en ficha individual; diseno movil aprobado.
- DS-04D: Tactical Hub, OVR colectivo, minihexagono, detalle desplegable, barras por posicion, busqueda, filtros y menu contextual; diseno aprobado. QA funcional exhaustiva de filtros, permisos y escritorio pendiente.
- DS-04D.1: seis valores visibles en miniatura, conservando cero y sin valoracion.
- DS-04D.2: un solo hexagono al expandir; captura movil aprobada por el usuario el 2026-12-01. ESLint PASS, 351/351 unitarias PASS, build:dev PASS (8.303 s). E2E agregado, no ejecutado todavia.
- DS-04E pendiente: foco del modal, retorno y tab activa segun origen, warning Ionic ovr-explainer-trigger.
- DS-04F pendiente: regresion Playwright, escritorio, presupuesto CSS de produccion y permisos; no certificar release.
- DS-07A/B: Tactical Shield en Perfil y Tactical Intelligence en Estadisticas, direcciones visuales aprobadas, no implementadas.
- Publicacion: checkpoint de desarrollo solamente; NO-GO produccion y APK release. No se modifico backend ni base de datos en DS-04C/D.


## 2026-12-01 - Checkpoint DS-04E/F (Plantel)

- DS-04E.1: regresion de ficha, teclado, filtro y permisos simulados; 20/20 E2E PASS.
- DS-04E.2: popover OVR sin dependencia del trigger global; advertencia no observada en la ejecucion de unitarias; 2 escenarios H3 PASS.
- DS-04E.3: origen de navegacion de Plantel, recarga, retorno visual y evento Android simulado; transiciones Ionic verificadas; 29/29 E2E PASS.
- DS-04F.1: limpieza CSS; estilos compilados del padre 12.69 -> 12.09 kB, bundle Plantel 57.24 -> 56.34 kB.
- DS-04F.2: TeamPlayerDialogComponent independiente; se conserva ion-modal y su estado en Plantel. ESLint PASS, 355/355 unitarias PASS, build produccion 7.393 s y desarrollo 5.459 s, ambos exit 0; 29/29 E2E PASS.
- CSS padre 10.44 kB: aviso residual de 444 bytes sobre 10 kB, debajo del error de 16 kB. Presupuestos sin cambios. Bundle Plantel 58.42 kB (12.41 kB transferencia estimada); la extraccion mejora responsabilidad, no el peso total. CSS-01 sigue abierto; no fragmentar solo por el umbral.
- Regresion conjunta previa a este checkpoint: H3, Inicio/Perfil, Plantel, retorno y administracion; exit 0. No equivale a la suite completa ni a QA contra backend real.
- Pendientes: QA visual final de ficha tras extraccion, permisos efectivos, rechazo de invitaciones, regresion integral, dispositivo Android fisico. DS-05 Partidos es el siguiente bloque de desarrollo; NO-GO release.


## 2026-12-02 · DS-05B.1B · Integridad deportiva compartida

- DS-05B.1A queda consolidado sobre el checkpoint frontend `75da7e6`. El promedio OVR conserva el cero y excluye valores ausentes, y la agenda lo calcula con la convocatoria del partido correspondiente tras filtrar y ordenar.
- Partidos e Historial usan la misma consulta y cuentan UUID únicos. El creador informado por la API ocupa un cupo conforme a `MatchRosterPolicy`. El historial exige finalización y participación respaldada por una fila confirmada con asignación válida o un registro de rating. Inicio distingue cierre pendiente y usa la participación efectiva para la racha.
- El historial conserva el marcador 0–0 y muestra N/D cuando faltan datos. Se cubrieron partidos internos, amistosos y por los puntos. La API y la base de datos permanecen en su estado actual.
- Validación local: 9 pruebas nuevas, 48/48 específicas, lint PASS, 364/364 unitarias y build de producción PASS. Persiste el aviso de presupuesto de CSS de Plantel (444 bytes) y Karma informó 404 de imágenes de prueba.
- **GO para DS-05B.2 en desarrollo local. NO-GO para release.** Pendientes QA autenticado con backend real, Playwright y dispositivo Android físico. Se mantiene el rediseño fuera de DS-05B.1B.


## 2026-12-02 · DS-05B.2 · Modelo unificado de agenda de Partidos

- `MatchAgendaViewModel` agrupa en juego, atención, próximos e historial. Cada ID de partido ocupa un grupo. Las invitaciones sin vínculo verificable conservan su identidad. El estado deportivo, la participación, el rol y la acción son campos independientes.
- Agenda e historial reutilizan la lista por jugador o creador. Invitaciones e insignia comparten una única solicitud. Cada fuente tiene carga, error, parcial, vacío y listo, con reintento. Las solicitudes de OVR, detalle y MVP quedan protegidas ante reentrada y cambio de sesión.
- El CTA de cierre respeta el permiso actual del frontend para el creador y la ventana acreditada por el inicio real. MVP usa el estado y los candidatos del endpoint específico, con fechas acreditadas por el API. Si el cierre MVP ocurre mientras la agenda está abierta, el destino valida el estado vigente.
- Validación local de los comportamientos solicitados para PAR-04 a PAR-07. La ficha numerada original no se encontró en los roadmaps ni en la auditoría de Partidos consultados.
- Pruebas focalizadas 24/24. Regresión única con lint, 372/372 unitarias y build de producción aprobados. Playwright de Partidos, Inicio, Perfil y navegación 17 aprobadas y 4 smokes reales omitidos. Los 2 escenarios nuevos de agenda aprobaron también en la comprobación focalizada final.
- **NO-GO para release.** Pendientes smokes con backend real y QA en Android físico. Persisten el aviso de presupuesto CSS de Plantel (444 bytes) y los 404 de imágenes de prueba en Karma. DS-05B.3 permanece pendiente.

## 2026-12-12 · ATLETA-DOT-00 · Continuidad sobre checkpoints remotos

**Bases verificadas:** app `d1d509a8194e50e5e45370059ddb944835ca981b` en
`checkpoint/atleta-20261201`; server `5a72fa645d8b37a003556fafcc8b30254bfa7026`
en `codex/beta-20261102`. El agregador `72b9874` referencia `1e1ddd8`
y `e6b3f1a`; no se reconstruyó desde esos gitlinks. No se leyeron ni
alteraron cambios de la máquina de Cristian. El trabajo quedó en ramas
locales `dot/atleta-dot-00-social`, una por repositorio.

| Área | Estado y evidencia de este lote |
|---|---|
| DS-05 · Agenda e historial | Presentes en el checkpoint de frontend. Suite Playwright con API simulada: 4 pasaron y 1 falló en la comprobación de desborde del historial expandido con filtros abiertos. El mismo test falla en el SHA base con el mismo entorno. El fallo interrumpe ese recorrido antes de comprobar sus CTA finales. |
| DS-06 · Social existente | La ruta, el feed, las solicitudes, las invitaciones y el registro de notificaciones existen; el historial local posterior no está representado en estas bases. |
| DS-06F.2C.1 · Refresco automático | 43 pruebas reportadas el 10/12 para el trabajo local; no son evidencia de este checkout. El hook al entrar sí existe, pero no se identificó el polling de amistad en las bases. Recuperar el diff local antes de desarrollarlo otra vez. |
| DS-06F.2C.2 · Estabilización | Parcial. API: conflictos esperados de amistad pasan a `409` tipado. App: refresco ante el conflicto sin reenvío automático y bloqueo del segundo envío en vuelo desde la misma sesión. Validada la secuencia de API con dos identidades sintéticas y una tercera no autorizada. |
| DS-06 · Pendientes | Verificar dos sesiones de navegador, reconciliar el polling local, definir casos de solicitud simultánea y reenvío tras rechazo, y recorrer accesibilidad y Android físico. No se cambian XP, OVR ni reglas de permisos. |

**Validación de este lote:** build y lint de Angular correctos; 377 unitarias
en Chromium. Backend con Java 21: 17 pruebas dirigidas contra H2 y cuatro
pruebas del controlador contra PostgreSQL 17.12 aislado, sin fallos. La
prueba nueva verifica los dos sentidos del conflicto, permiso del
destinatario, lectura de la misma amistad por ambos usuarios y un único
aviso por tipo en la secuencia. Flyway ejecutado en el perfil de pruebas,
sin tocar Neon. Compilación web con advertencia CSS preexistente en Plantel.

**Decisión:** GO para revisión e integración controlada de este corte en
QA, luego de comparar con el trabajo local del 10/12. **NO-GO para release**:
faltan sincronización entre dos sesiones reales, regresión visual del
historial y QA en Android. No se hizo push, despliegue ni release.

### Cierre del corte de QA Social (actualiza el estado anterior)

DS-06F.2C.2 quedó **validado en QA web para casos secuenciales**. La API real
levantó PostgreSQL 17.12 efímero con 31/31 migraciones; dos sesiones
independientes completaron el spec Social real con envío, aceptación,
rechazo, duplicados, notificaciones, estados y cambio de cuenta. Polling
cada 15 segundos solo con la vista Social activa y visible; el feed
agrupa la notificación con el registro de amistad. La regresión dirigida
posterior del frontend pasó 49 pruebas. Los resultados 377 unitarias y
Playwright de agenda corresponden al corte anterior del mismo lote.

Se separó **AGENDA-320-01**, desborde de 12 px que precede al cambio Social.
Siguiente lote: reconciliar el trabajo del 10/12 antes de integrar y
validar concurrencia de solicitudes y decisiones, sin definir nuevas
reglas para reenvíos. Se mantiene **NO-GO de producción y distribución
Android** hasta aprobación del dueño.

**Otra incidencia independiente: NAV-320-02.** Playwright de logout simulado:
las tres variantes se detienen antes de Ajustes en el botón de Perfil fuera
del viewport de 320 px. Se reprodujo el mismo punto en el checkpoint base.
El logout/cambio de cuenta por la ruta de Ajustes sí pasó en el spec Social
real. Revisión localizada en QA permitida; no se aprueba integrar todo
DS-06 ni distribuir hasta reconciliar el trabajo local y resolver los
bloqueos de regresión.

## 2026-12-12 · ATLETA-DOT-01 · Estabilización de QA

Bases: frontend `a32c62c`; backend `3da2307`. Trabajo en
`dot/atleta-dot-01-stabilization`; sin fusión a ramas base ni despliegue.

| ID | Estado | Evidencia / siguiente paso |
|---|---|---|
| AGENDA-320-01 | Corregido en candidato | CSS de producción aplicable en pantalla y tamaño explícito de iconos raster. Filtros, historial expandido y CTA de cierre/MVP conservados. Playwright a 320, 360, 390, 768 y 1440 px. |
| NAV-320-02 | Corregido en candidato | La CSS diferida quedaba en modo impresión y el shell Ionic apilaba Login e Inicio. Corregida su carga sin cambiar los cinco destinos. Playwright de Perfil, Ajustes, logout y cambio de cuenta a 320 px; cinco accesos visibles con etiquetas e iconos en toda la matriz. |
| Regresión backend | Aprobada por fases | H2: 831 aprobadas, 6 omitidas por PostgreSQL. Selección PostgreSQL aislada: 15 aprobadas, incluidas las omitidas y Social. JVM acotada; el código 137 anterior es compatible con SIGKILL, no se confirmó OOM. |
| SOCIAL-CONC-01 | Riesgo reproducido; no se implementa corrección | Envíos opuestos duplicaron filas y avisos en 2/5. Decisiones opuestas: 5/5 con un ganador y un 409. Conciliar primero el backend local de 33 migraciones; luego evaluar bloqueo transaccional en orden por UUID. No se tocó una migración ni la política posterior al rechazo. |

La suite unitaria final del frontend pasó 381 casos, con build y lint.
Playwright dirigido pasó los 14 escenarios de áreas seguras simuladas,
navegación/logout y Agenda; el cambio posterior de reintento Social no
toca esos flujos. No se inició DS-07. **NO-GO para producción y distribución
Android.**

El candidato final pasó Social real con dos sesiones Chromium y
PostgreSQL aislado: el reintento recuperó un 503 simulado y el recorrido
verificó cambio de cuenta, recepción y respuesta, contadores y avisos.
**GO para QA controlado del candidato**; el riesgo de envíos cruzados
impide tratar el dominio Social como cerrado.

### Ampliación de regresión web

[Registro reproducible de QA del 12 de diciembre](qa/dot-regresion-20261212.md).
Se sincronizaron y verificaron doce casos de Playwright sin cambiar la app.
Quedan NAV-FAST-01, los escenarios de regresión abiertos y la conciliación
del backend local de Social. No se inició DS-07 ni se habilitó un release.
