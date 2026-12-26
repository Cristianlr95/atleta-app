# ATLETA — RC de roadmap 01–06 (26-12-2026)

## Decisión

Candidato preparado y verificado en entorno aislado; no confundir avance de ingeniería con publicación de una nueva beta, homologación Android ni aprobación de producción. Se preservan reglas de XP/OVR y los datos reales. PC del usuario apagado durante todo el trabajo. La base se tomó de los árboles oficiales integrados el 26-12: app main `f20dcbbed93c1cc5b18e9e1d489f959cc714159c`, API main `8a528ffad4a0b14c3af82dc1b6149d25713440d1`, equivalentes a sus respectivas ramas beta.

| Bloque | Estado del trabajo en cloud | Gate pendiente |
|---|---|---|
| 01 · Nueva beta | CI de la base 4/4, build web reproducido, 18/18 recursos publicados con SHA-256 idéntico; API readiness `UP`; regression MVP y alineación sintética. | Confirmar SHA publicado de la API en Render y sesión/ciclo nuevo con cuentas QA autorizadas. No se ha publicado este candidato. |
| 02 · Equipos/Social | Política de decisiones simultáneas, priorización entrante, recuperación/error 400/409, JWT; regresión de capitanía, permisos y sesión con base aislada PostgreSQL. | Prueba beta autenticada sobre versión nueva. |
| 03 · Estadísticas/OVR | Historial MVP oficial, aporte real vs ajuste rotativo, ausencia/cero, resultados y scopes; 2 diagnósticos históricos SQL sobre fixtures sintéticos de solo lectura. | Diagnóstico real solo con copia autorizada; no recalcular historial sin decisión explícita. |
| 04 · Tactical Intelligence | Estadísticas y perfil público alineados al HUD, botones ≥48 px, 4 anchos y ampliación 200% sin desborde horizontal, privacidad/empty/error/retry. | Validación visual humana y accesibilidad nativa. |
| 05 · Operaciones | Configuración estricta y recuperación, listeners y fallback de notificaciones, SMTP con TLS/timeout configurables, pipeline sin despliegues simulados peligrosos, dependencias actualizadas. | SMTP real; implementación de envío FCM seguro, consentimiento y ownership de token, outbox, credenciales beta. No prometer recepción hasta prueba real. |
| 06 · Android | Script multiplataforma, verificador APK offline de firma/identidad/SDK/entorno, pruebas de tooling, plan Samsung 14 controles. | SDK/compilación, firma válida, instalación/actualización y QA físico, TalkBack, zoom/IME, push y partido completo. Distribución NO-GO. |

## Evidencia reproducible

- Frontend candidato consolidado: `npm ci`, `npm run lint`, `npm run build` exitosos; bundle inicial 840.06 kB (221.02 kB estimados transferencia), bajo presupuesto 2/5MB. 435/435 unitarias con Chromium headless, 67/67 pruebas Playwright con fixtures sintéticos en el build de producción servido localmente, 16/16 contratos Node (runtime, release, Android). Los diez archivos e2e se ejecutaron sin cuentas remotas ni mutaciones reales.
- Auditoría dependencias: runtime 0; dev/total 175 → 33 (críticas 2 → 0; altas 23 → 8). Las restantes requieren revisión de compatibilidad; no presentar dev como libre de hallazgos.
- Backend dirigido Social/Equipos: 117 H2 pasadas, 3 omitidas por condición PostgreSQL, 87/87 PostgreSQL 18.7 reales con datos sintéticos. Estadísticas/OVR: 38 H2 + 28 PostgreSQL dirigidas, scripts históricos preservaron digest de datos. Operaciones: 5/5 contratos. Las mediciones dirigidas se solapan con otras suites y **no deben sumarse como pruebas únicas**.
- Primera regresión de baseline local tuvo dos crashes de navegador durante cargas concurrentes; una ejecución consolidada serial posterior pasó las 67 pruebas y no repitió los crashes.

## Orden de liberación recomendado

1. CI de ambos candidatos y revisión de cambios; confirmar estado y fuente efectiva del hosting beta.
2. Integrar primera beta solo con controles verdes y consentimiento de publicar cuando corresponda; confirmar sesión autorizada y ciclo completo (datos sintéticos).
3. Acotar diagnóstico OVR sobre copia autorizada, configurar SMTP/FCM beta e implementar transporte seguro con prueba de no fuga de identidades.
4. Ejecutar [`android-samsung-release-gate.md`](android-samsung-release-gate.md) y conservar evidence de cada gate. No distribuir un APK debug ni firmar con una clave no autorizada.

El inventario anterior sigue siendo histórico: [`roadmap-maestro-20261201.md`](roadmap-maestro-20261201.md). Verificación reproducible de frontend: [`qa-beta-release-provenance.md`](qa-beta-release-provenance.md). No hay porcentaje artificial de finalización.
