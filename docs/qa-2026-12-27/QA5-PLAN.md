# QA5 — revisión física Samsung S23 Ultra, 27 diciembre 2026

Base QA4: frontend 13f73ab8a0f49f91822a9f1703ab1263ae725ad4. Beta, no producción. Cuenta sintética Capitán QA y cuenta propia probadas; no conservar contraseñas ni adjuntar capturas con datos privados al repositorio.

## Hechos verificados
- APK instalada y sesión recuperada; no se comprobó entrega automática de correo de recuperación.
- Inicio y ficha: capitán 5 PJ, 7 goles, 4 asistencias, 89.4 OVR, 2 MVP, 46/100 XP. OVR colectivo 81.4 (cinco valorados de seis inscritos), 5 PJ, 3 PG, 1 PE, 1 PP y 10 pts. Ranking #1/11 global, #1/5 equipo, #1/4 ataque, sin clasificar en mediocampo y defensa.
- Histórico: filtros de victoria y modalidad funcionan, pero orden cronológico incorrecto; resumen total no se diferencia de resultados filtrados. Una ficha de prueba muestra 218 minutos e inicio real anterior al programado: revisar origen y zona horaria, no alterar evidencia histórica sin comprobar.
- Formulario: interno 6v6, 6/12; amistoso 5v5, 6/10; ambos bloquean paso 3. Solo se listan integrantes propios. Vista de balance omite al capitán aunque se cuenta como convocado; OVR estimado 65 para reserva sin valoración. No probaron confirmación, inicio ni cierre en teléfono.
- Social: lectura reduce contador 6→5; búsqueda de QA funciona. Un amigo existente aparece como elegible para solicitud y ambos alias aparecen en lista. Perfil público activa Inicio cuando se entra desde Social; prioridades 1,3,2. Invitación a equipo debe diferenciar miembros existentes. Algunos eventos leídos retienen botón “Marcar leído” y estados históricos aparentan estado actual.
- Rendimiento: grabación Android 23.9 s, observado solapamiento de pantallas en transición, estados vacíos en Perfil/Partidos y recarga del Ranking. No medir tiempos de red o FPS a partir del video como si fuese un trace.

## Puerta de aceptación (pendiente de completar)
P0: corregir solapamiento y repetición de consultas; nunca retener datos de otro usuario o mostrar resultado de filtro antiguo como nuevo. Respetar modo de movimiento reducido; verificar back, sesión, recuperación red. Revisar SMTP/recuperación segura aparte, sin credenciales en repo.
P0: revisar contrato de convocatoria progresiva e invitación a red para amistosos, diferenciando permisos de internos/por puntos; permitir revisar y continuar si falta gente, no comenzar con menos del mínimo confirmado. Probar servidor y cliente conjuntamente y no relajar validación de permisos, duplicados ni cupos.
P1: balance incluye creador exactamente una vez sin autoinvitar; mostrar diferencia entre valoración real y estimación. No inventar posiciones históricas ni OVR ausente. Orden descendente estable de historial y resumen/estado explícitos.
P1: corregir estado amistad/invitación, rol y origen del perfil; conservar búsqueda y panel de lectura.
P2: calendario compacto en español, fecha futura, cancha en una tarjeta, pasos y colores de camiseta/progreso; pulso breve y feedback táctil sin bloquear. Corregir ortografía, listas, estadísticas comparables Equipo/Trayectoria, OVR sin valoración neutro, radar redondeo uniforme, botones y navegación.
P2: información accesible ℹ️ para OVR, XP, posiciones, confianza, métricas PJ/PG/PE/PP/Pts, criterios Ranking. Mantener puesto propio visible al desplazar y no cambiar números reales.
P2: probar 320/390/768, 200% texto y safe area Android. Confirmar sin regresiones de login, notificaciones, historial, goles/asistencias, roles y permisos.
Final: CI build, unit, E2E, APK QA separada y beta solo tras pasar pruebas; Samsung físico repite las siete secciones. No promocionar producción ni declarar aprobada la prueba manual que falta.

## Seguimiento de implementación
- Primer checkpoint 3541b742dc0c958c094fa908f2b0f5ddd6da90e5: CI verde (workflow 52197475145).
- Segundo bloque: convocatorias parciales, ampliación desde estado del partido, amigos aceptados en amistosos, caché breve Ranking por ámbito/rol, conservación del historial al actualizar, fecha y cancha compactas, ayuda contextual, ficha comparativa, estados de amistad e integrantes. La API beta verificada por código fuente admite lista incompleta en OrchestratedMatchCreationService y comprueba mínimo confirmado en MatchService.changeMatchStatus. No se reduce mínimo real.
- Causa de los 218 minutos: el cliente infería tiempo jugado restando startedAt del timestamp de creación del último evento confirmado. El API no expone minutos efectivos por jugador. Mostrar N/D hasta contar con dato formal (sin modificar estadísticas ni inventar duraciones). Ambas fechas se formatean con el huso del dispositivo; no se deduce error temporal del histórico QA.
- Hallazgo de contrato externo: el API actual exige dos equipos distintos para finalizar un partido no interno (MatchPostMatchRatingService.validateFriendlyMatchTeamCount), pero la creación orquestada actual vincula únicamente un equipo. No relajar el cálculo ni el requisito de dos equipos: falta seleccionar rival de forma explícita y asociar invitados a la escuadra correspondiente antes del cierre. Debe resolverse coordinando frontend/API y probarse antes de declarar amistosos/por puntos completos. El flujo interno sigue con un equipo y dos lados.
- Pendiente: validación CI de este segundo bloque, corrección de contrato rival y pruebas nativas. No enviar APK hasta completar gates.

### Etapa 3 — contrato de clubes rivales (candidato, no desplegado)
- API rama dot/qa5-rival-contract-20261228, commit 603ee10224bc34be8b25db49377adcd10dcabcdf: solicitud atómica con rival explícito y convocados diferenciados, validaciones de equipo activo, distinto y miembros visitantes, cupos externos por club y promoción de espera. CI pendiente.
- UI: código de equipo visible en Plantel, rival verificado mediante GET de equipo activo, selección de jugadores por club, alternativa de amigos aceptados para local en amistoso. Separación de listas en solicitud y ampliación de convocatoria desde detalle. No iniciar externos sin dos clubes o cupos por lado. Los internos conservan balance libre y convocatoria parcial.
- Se preserva compatibilidad de solicitudes anteriores en la API; la nueva UI requiere rival en externos. No enviar ningún candidato nuevo a beta si el backend no está primero actualizado. Sin modificar registros históricos.

### Etapa 4 — pulido visual del candidato
- Evidencia sintética 390/320 px de etapa 2 verificada (artefacto 18012811627; 462 pruebas unitarias y 70 E2E, compilación y auditoría runtime sin vulnerabilidades). La posición global de la fixture sin dato se mantuvo explícita.
- Inicio: acción contextual directa al encuentro o creación; etiqueta coherente con el estado. Ranking general más compacto en móvil, manteniendo todas las estadísticas y etiquetas accesibles; roles con totales específicos conservan ancho completo. Botón de información OVR con símbolo legible; respuesta de selección de iconos 180 ms, sin animación completa de cambio de pestañas, respetando movimiento reducido.
- No certificar desempeño físico con capturas. Pendiente CI de candidato visual y revisión 320/390 del artefacto final; verificar la APK en Samsung S23 Ultra.
