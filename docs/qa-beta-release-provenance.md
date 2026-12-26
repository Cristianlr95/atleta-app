# Comprobación de versión publicada (beta)

La CI valida una revisión de Git, pero por sí sola no prueba qué revisión sirve el hosting. La comprobación de frontend es de solo lectura, no autentica cuentas ni altera datos.

1. Obtener la revisión aprobada y sus dependencias desde `npm ci`.
2. Construir con configuración beta **pública** (no secretos; usar las variables reales del entorno):

```bash
ATLETA_APP_ENV=production ATLETA_ENV_NAME=beta \
ATLETA_API_BASE_URL=https://atleta-beta-api.onrender.com/api/v1 \
ATLETA_STORAGE_PREFIX=atleta.beta npm run build
```

3. Ejecutar `node tools/release/verify-beta-web.mjs www` con Node y conectividad HTTPS. Para comprobar módulos lazy, pasar como argumentos los nombres de sus chunks de la salida del build, p. ej. `chunk-XXXXXXXX.js`. El verificador compara hashes SHA-256 de los archivos descargados y locales; un mismatch, HTTP no exitoso o timeout produce código de salida 1. `node --test tools/release/verify-beta-web.test.mjs` no contacta al servicio.
4. Comprobar `GET https://atleta-beta-api.onrender.com/actuator/health/readiness`. `UP` confirma disponibilidad, no el SHA que se publicó. Verificar el SHA desplegado en el panel autorizado de Render; no exponer secretos ni habilitar endpoints de gestión únicamente para esta comprobación.
5. Con cuentas sintéticas autorizadas, verificar el ciclo de sesión, invitaciones, alineaciones de dos equipos, cierre normal y privacidad MVP (avance agregado durante votación, distribución y ganador al cerrar). No crear datos en producción para una comprobación de lectura. Los tests Playwright sobre fixtures checkean interfaz/contrato, no la API remota real.

## Cierre de la integración de diciembre 2026

26-12-2026, Chile: CI postmerge frontend main `f20dcbbed93c1cc5b18e9e1d489f959cc714159c` y beta `4e1c121de8cd598b36ea4fd786b97ea668080cb8`; API main `8a528ffad4a0b14c3af82dc1b6149d25713440d1` y beta `fdd57a43e3fc2db7adf697a057d65a16fca87637`: cuatro runs `success`. El build del árbol frontend oficial coincidió con doce recursos HTTP de la beta, incluido index, main, estilos, polyfills, config y chunks de partidos/Social/Ranking/Inicio/MVP. Readiness API HTTP200 `UP`; sin acceso autenticado al panel de Render no se certifica commit backend. Sin sesiones/cuentas remotas disponibles en el cloud, se monta QA sintético, sin modificar datos reales. El gate de APK físico queda separado.
