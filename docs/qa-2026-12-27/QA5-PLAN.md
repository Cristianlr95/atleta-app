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
