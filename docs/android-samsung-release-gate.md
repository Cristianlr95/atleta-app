# ATLETA · Bloque 06 · Protocolo físico Samsung S23 Ultra

**Estado inicial: NO-GO distribución.** Este documento es una lista de ejecución, no pruebas pasadas. Levantar estado real con PASS/FAIL/BLOCKED y evidencia para cada fila. No usar cuentas de clientes, ni alterar historiales, XP u OVR reales.

## Registro de ejecución

Fecha/hora y zona · responsable · versión Android/One UI, parche, WebView, modo navegación · SHA app y API realmente publicados · rama/commit de compilación · variante (debug o release) · package/versionCode/versionName · SHA-256 APK y huella certificado · API pública, environmentName y namespace · instalación limpia o actualización · dispositivo físico autorizado y cuenta QA (alias anonimizados).

## Matriz de aceptación

| ID | Prueba física | Criterio observable |
|---|---|---|
| PHY-01 | Instalación/actualización, arranque frío, reinicio | Firma compatible con canal; Atleta abre sin cierre inesperado, splash y estado correcto; no vuelve a sesión de otro entorno. Si firma incompatible, parar y no desinstalar. |
| PHY-02 | Barras de sistema, cámara, insets, portrait/landscape, navegación por gestos y botones | Contenido/foco visible; no dobles espacios ni superposición; CTA principal y pestañas alcanzables; gesto Atrás cierra primero teclado/modal y luego navega, no saca de Atleta accidentalmente. |
| PHY-03 | Login, registro y formularios de equipo/partido con Samsung Keyboard y Gboard si ya instalado | IME correcto por tipo de campo, íconos de contraseña accesibles, campo/CTA visible sin taps fallidos; introducir caracteres españoles; no saltos ni pérdida de datos al rotar/cerrar teclado. |
| PHY-04 | TalkBack activado desde Ajustes > Accesibilidad | Lectura ordenada de encabezados, campos, errores, iconos con nombre y estado, botones y navegación; focus visible; un tap enfoca, doble tap activa, scroll de dos dedos; modales sin pérdida de foco; completar login y consulta Perfil/Plantel/Jugar sin ayuda visual. |
| PHY-05 | Ajustes de tamaño de texto y zoom de pantalla normales y ampliados; modo vertical/horizontal; zoom real de WebView cuando esté soportado | Sin recortes, solapes o textos esenciales truncados; controles legibles y pulsables; acciones no dependen de color; si zoom pinch no disponible, registrar limitación y validar zoom de accesibilidad de Android; no confundir viewport Playwright con zoom real. |
| PHY-06 | Quitar/recuperar red y cambiar Wi-Fi/datos en lobby/formulario; background/foreground; matar proceso y abrir | Indicación comprensible, retry sin duplicados, valores y sesión según diseño, sin pantalla negra ni exposición de otra cuenta. Probar expiración de sesión con cuentas QA. |
| PHY-07 | Notificaciones locales con permisos rechazados y concedidos | Rechazo no bloquea uso; configuración de permisos comprensible; recibe aviso local autorizado y navega al destino adecuado, sin duplicados. |
| PHY-08 | FCM remoto con app en foreground, background y proceso normalmente cerrado (no forzar-stop); permisos Android 13+, pantalla bloqueada, tap y cambio de cuenta QA | Registro token y servicio beta confirmados sin exponer tokens; recepción visible en estados planificados; tap abre destino con permisos válidos; cuenta A no recibe eventos de B tras logout; no duplicados. Forzar-stop es caso aparte y no se exige entrega. No simular entrega con aviso local. |
| PHY-09 | Social: invitación, aceptación/rechazo, permisos de capitán y salida con/sin sucesor únicamente con dos cuentas/equipos QA | Estado coincide en ambos dispositivos/sesiones; bloqueos de autoridad correctos; no duplicados, datos ni mensajes de otra persona. |
| PHY-10 | Partido QA sintético completo según formato aprobado y cronómetro real; preparar equipos, programar, confirmar plantilla, iniciar, anotar, cerrar válido, votar MVP | Respetar duración reglada, comprobar cierre anticipado rechazado, cierre final y repetición idempotente, no forzar el reloj ni manipular DB real; captura local/visita y resultado. MVP abierto muestra conteo y voto propio sin desglose; desglose tras cierre; XP/OVR esperados sin recomputar históricos. |
| PHY-11 | Perfil, estadísticas y Ranking tras partido | Goles/asistencias/partidos consistentes con equipo/carrera/posición, cero distinguible de desconocido, filtros y scope claros, perfiles ajenos no exponen datos privados. |
| PHY-12 | Regresión de actualización firmada y permisos | APK de release no debuggable, API HTTPS, backup desactivado, fingerprint de canal correcto y versionCode monótono; instalación/update confirmados físicamente. No usar clave debug. |
| PHY-13 | Instrumentación nativa | Tres pruebas de AtletaInstrumentedTest pasan desde `connectedDebugAndroidTest`, informe nativo guardado; smoke verifica identidad/launcher, permiso, backup/target y política de red. |
| PHY-14 | Estabilidad y rendimiento de uso real | Navegación prolongada, transiciones, desplazamiento y reanudación sin bloqueos; registrar latencia perceptible, crashes y ANR con logs reducidos/saneados. |

## Evidencias y autorización

- Registrar PASS únicamente en el estado y dispositivo observado. Adjuntar capturas de pantalla o grabación breve solo de datos QA; separar duración real, prueba facilitada web y prueba física.
- Filtrar logs por proceso/etiqueta de crash; no publicar logcat completo, token FCM, JWT, contraseñas ni identificadores privados.
- Resultado de `android:verify` para el APK exacto, informe CI y nativo. Para comprobar FCM, usar el flujo autorizado de beta entre cuentas QA; no mandar a clientes ni usar servicios de pago sin permiso.
- Si se decide nueva distribución, repetir smoke de release exacta tras las mejoras de los bloques 02–05, aprobar canal/firmante y preservar rollback compatible. La prueba debug nunca sustituye ese smoke.
- **GO** solo si todos los pasos críticos PHY-01–14 se verifican con evidencia, sin regresiones ni bloqueos. Mantener **NO-GO** si el Samsung, la firma, notificación remota o la versión publicada faltan. El propietario debe aprobar la distribución por separado.

## Compilación de QA independiente del PC

El workflow `Android beta debug gate` usa un runner Ubuntu 24.04 con SDK Android 36, Node 22 y JDK 21. Compila el APK debug y el APK de instrumentación, ejecuta el verificador offline del APK debug y conserva un artefacto de QA identificado por commit. No ejecuta las pruebas instrumentales (requieren dispositivo), no comprueba FCM, no utiliza claves release ni publica en Google Play. Si falla, detiene el gate. Si la firma debug del runner difiere del APK ya instalado, no desinstalarlo ni perder datos: usar luego la clave debug previamente autorizada en el PC o dispositivo QA separado.

Referencia del entorno: https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md (SDK 36 y Build-tools 36.0.0).
