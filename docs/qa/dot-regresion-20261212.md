# QA ampliado de ATLETA · 12 de diciembre de 2026

Base frontend `87126f72680d6320a0d555bfb126de22d030f0eb`; backend publicado `95be2e6e2be55b4ea85cb3a6680732bb889d9ca6`. Solo cambian pruebas y documentación. Sin deploy, credenciales reales ni cambios en reglas de negocio.

## Qué se ejecutó

- Compilación Angular de producción con configuración API loopback y subidas desactivadas. Exit 0; persiste una advertencia de presupuesto SCSS en detalle de equipo (10.44 kB frente a 10 kB).
- Playwright con Chromium 143 local y API interceptada: **124 casos registrados: 96 aprobados, 18 fallidos y 10 omitidos** en el candidato intacto. Los omitidos requieren usuarios/API de prueba o partidos sembrados. Se excluyeron previamente `20`, `22`, `23` y `24`: ya cuentan con evidencia dirigida de DOT-01.
- Se actualizaron **12 casos** que usaban rutas, texto, selectores u orden de foco antiguos: Inicio (incluye creación de equipo e invitación), Historial directo y expandible, recuperación de fuentes de Agenda/Historial, creación/cierre y cuatro tamaños de controles compartidos. **12/12 aprobados** en ejecuciones focalizadas; no es un nuevo resultado de la pasada completa.
- Perfil H3 volvió a pasar **2/2** a 390 y 1440 px cuando se sirvió la misma fuente Rajdhani desde loopback. La pasada aislada bloquea la red del navegador y la fuente externa generaba tres errores de consola por caso. Para separar infraestructura de producto se creó una copia temporal del build, cambiando solo URLs de preload/CSS de esa fuente por la copia de QA. La app publicada no cambió.
- El empaquetado del backend no estuvo disponible para las pruebas nuevas con API; la preparación de Maven no completó la descarga de dependencias. No se repitieron pruebas H2, PostgreSQL ni Social real que ya tenían evidencia en DOT-01.

## Pendientes que merecen seguimiento

1. **NAV-FAST-01 (reproducido a 390 px).** En Playwright se fijó la hora antes de navegar de Jugar a Perfil y se pulsó Ranking a +250 ms (el clic no navega); un segundo intento a +500 ms tampoco navega; a +700 ms sí. La combinación del bloqueo global de 450 ms y el antirrebote de 400 ms por instancia explica la pérdida de una navegación válida y el segundo bloqueo. La prueba normal de navegación fue intermitente (falló en la pasada amplia, luego pasó). Proponer un bloqueo por navegación en curso o repetición del mismo destino; no ampliar el tiempo fijo. Probar tanto el clic repetido como la transición a un destino distinto. No se cambió el código de navegación.
2. **Tres escenarios abiertos:** ranking de demostración (fixture espera tabla/caso Matías Rojas), jerarquía de equipo/perfil público (un elemento no pudo hacerse visible antes de captura) y evento Android de vuelta desde detalle directo (a veces conserva `/matches/64` en vez de volver a `/matches`). No equivalen aún a fallos confirmados en un Android físico. No se cambiaron aserciones para ocultarlos.
3. **SOCIAL-CONC-01:** GitHub sigue sin resolver el SHA local `7253ac32c230ec5489008726a41a41f476f482dc`; la lista de ramas y los adjuntos recientes no mostraron el respaldo. El candidato histórico V033 ya demostró unicidad en PostgreSQL aislado en la comprobación anterior. Falta comparar con el worktree que efectivamente contiene V032/V033 y verificar HTTP 409, una sola fila y una sola notificación con la versión reconciliada.

## Reproducción local

Los tests modificados viven en `e2e/08-match-flow-captures.spec.ts` y `e2e/19-foundations-startup.spec.ts`. Instalar dependencias con `npm ci` y Chromium Playwright. Servir localmente el frontend de producción con fallback SPA, `ATLETA_API_BASE_URL=http://127.0.0.1:8080/api/v1`, `ATLETA_STORAGE_PREFIX=atleta.dev` y `ATLETA_UPLOADS_ENABLED=false`; comprobar el JSON generado antes de iniciar el navegador. Ejecutar con `E2E_BASE_URL` apuntando al servidor local, sin variables de cuentas, por ejemplo:

```sh
npx playwright test e2e/08-match-flow-captures.spec.ts e2e/19-foundations-startup.spec.ts \
  --grep 'Inicio sin desbordamiento|Inicio ofrece crear equipo|acceso directo a Historial|reintenta las fuentes|controles compartidos|agenda vacía ofrece|documenta partido confirmado|Inicio recibe y responde|keeps shared controls'
```

**GO:** revisión técnica y QA aislado. **NO-GO:** integración a ramas base, producción y distribución Android.
