# ATLETA · Fluidez de navegación e Inicio

Base de trabajo: beta QA5 `7476a00f84529f4a126e04d8244d3070f8cee68d`. Rama aislada. No despliegue.

## Hallazgos y cambios

1. Todas las pantallas protegidas bloqueaban el cambio de pestaña para consultar perfil y posiciones, secuencialmente. El servicio de comprobación de onboarding ahora comparte una solicitud concurrente, lee en paralelo y reutiliza **solo una confirmación positiva** por 15 segundos en memoria. La clave incorpora usuario, revisión de sesión y revisión de los datos de onboarding; las escrituras de perfil/posición y borrado de cuenta invalidan la verificación. Incompletitud y errores jamás quedan cacheados. Las guardias mantienen recuperación, redirección, expiración y validación de sesión; el backend continúa autorizando cada solicitud.
2. Inicio esperaba el `forkJoin` completo incluso para mostrar XP y agenda: ahora publica cada sección al llegar su propia respuesta. La etiqueta de carga corresponde a la agenda; no se presenta «sin partido» ni se habilita la acción de crear antes de que la agenda inicial esté consultada. Se elimina el pedido redundante de invitaciones al refrescar insignia en paralelo con el store que ya coalesca.
3. Inicio conserva invitaciones confirmadas del mismo usuario durante una actualización, desactiva aceptar/rechazar hasta que exista confirmación fresca y limpia datos de una sesión distinta. Los errores vuelven a estado desconocido (no muestran cero inventado). Se cancelan recargas anteriores de la vista y se protege el resultado por revisión de sesión.

## Medición reproducible de la dependencia de onboarding

```bash
npx --no-install esbuild tools/performance/onboarding-guard-benchmark.ts --bundle --platform=node --format=esm --outfile=/tmp/atleta-onboarding-benchmark.mjs
node /tmp/atleta-onboarding-benchmark.mjs
```

Fixture RxJS en Node, latencia fija de 250 ms por endpoint, una entrada fría y tres cambios calientes. Baseline modela la secuencia original comprobada en el código; candidato llama a la clase de producción real. No representa FPS, red real, dispositivo ni tiempo total de renderizado.

| Métrica | Secuencia anterior | Servicio candidato |
|---|---:|---:|
| Comprobación fría | 530 ms | 253 ms |
| Comprobaciones calientes | 501, 504, 501 ms | 0, 0, 0 ms (redondeados) |
| Peticiones de perfil | 4 | 1 |
| Peticiones de posiciones | 4 | 1 |

El mismo harness verifica invalidación por revisión, no almacenar incompletitud, coalescencia de tres consultas concurrentes y salida inmediata cuando falta alias con posiciones lentas.

**No implica lag cero:** la latencia ajena al guard, el lazy-load de JavaScript, el renderizado, la API y el dispositivo requieren medición en navegador y móvil.

## Validación pendiente de ejecución en navegador

Se añadieron cuatro regresiones de guardia y dos de Inicio para Jasmine, y una prueba Playwright con latencia simulada y conteo de peticiones de onboarding. El navegador del entorno remoto no pudo arrancar: Chromium local no estaba instalado por completo, y Chrome for Testing terminó con `process_singleton_posix socket() failed: Operation not permitted` pese a HOME temporal y el intento de ejecución autorizada. El análisis estático de esos dos casos de Astra detectó una discrepancia concreta: el tamaño de texto móvil podía reducirse a 11 px, pese al contrato de 13 px de la regresión, y el orden de foco del test había quedado anterior a las acciones nuevas de QA5. Se fija navegación a 13 px manteniendo grid y control de overflow; el caso de foco verifica además el nuevo acceso Crear partido y la información XP y nivel, sin retirar controles ni rebajar exigencias. Los dos casos quedan **pendientes de ejecución en navegador**. Ejecutar la suite en Android/web y CI reales antes de declarar resultados visuales.
