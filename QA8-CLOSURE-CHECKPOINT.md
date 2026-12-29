# QA8 — Acta de cierre y MVP
Base local: 3f527ae. No se publicó en beta ni se editó main, producción, API o base de datos.
- Acta única entre clubes: Registrar resultado → Validar por ambos capitanes → Finalizar; la participación real permanece en el control del encuentro.
- Los eventos pendientes se revisan en el acta, se impide doble envío local y se recarga el estado autorizado si falla una solicitud (evita repetir goles parcialmente enviados).
- Marcador provisional separado del acordado; validación y estado FINALIZADO se comprueban contra datos del servidor, sin cambiar reglas de participación/MVP/XP.
- XP estimada opcional, equipos y goles identificados. Cierre muestra OVR personal actualizado únicamente si está confirmado por API; el cambio compara la vista previa con el valor vigente, no atribuye necesariamente toda la diferencia al partido. No se inventa XP entregada por jugador ni deltas globales.
- MVP oficial destacado, nombre completo, equipo/posición si consta en respuesta del partido, votos y distribución solo después del cierre; se elimina la cuadrícula deshabilitada al cerrar. Movimiento finito y reduced-motion.
- Pruebas: 156/156 Karma de Partidos, 6/6 Playwright en la primera regresión de lógica (320 empate 0-0, 390 0-1 con evento pendiente; doble validación, finish único, OVR 80→82,5 en fixture, legado y privacidad MVP). Compilación/lint de la lógica PASS. Se ejecuta otra regresión tras ordenar acciones visuales.
- Evidencia Playwright en docs/auditoria-ux-2026-11-07/capturas/etapa-1/recorridos/qa8-club-*.png, test-results/dot-match-control/390; son datos de fixtures locales, no resultados en Samsung.
- QA físico, integración con equipaciones/fechas y validación real de despliegue pendientes. No se crearon ni modificaron registros de usuario reales.
