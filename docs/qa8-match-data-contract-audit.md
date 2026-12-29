# QA8 — Auditoría de datos visibles del partido

Base app QA8 `3f527ae`; inspección backend QA7 local `dabda40`.
No se modifica la base de datos, beta, main, producción ni reglas de premios.

## MVP e historial: corregido en frontend
- Los tres avisos MVP de Inicio no equivalen a tres duplicados del sistema de
  notificaciones: el mapper `home-activity.util.ts` generaba el mismo mensaje
  genérico para encuentros distintos. El usuario ve ahora el identificador
  real del encuentro, rival si es verificable y la fecha de agenda existente.
  No se concede ni se deduce XP, votos o ganador nuevo. Los datos no jugados
  (ni finalizados) no se presentan como premio.
- `MatchHistoryService` ya obtiene los lados y clubes desde `matchTeams` y
  los participantes reales. Se conserva equipo propio, marcador, resultado,
  posición y demás métricas; se añade rival solo cuando se verifica lado,
  pertenencia e identidad de dos clubes distintos. En partido interno o
  con datos incompletos/ambiguos no se inventa un rival.
- RED Chrome Headless: 19 PASS / 3 FAIL (reproducción de los dos problemas y
  una falsa concesión de MVP a datos no jugados). GREEN: 33 PASS en cuatro
  suites, incluyendo integración del hub y render del componente real a
  320/390 px; Playwright de navegación real Inicio → Partidos/Historial
  con dos premios independientes y clubes verificados, 2/2 PASS a 320 y 390 px,
  fixture HTTP local y capturas revisadas. ESLint del diff PASS con configuración
  heredada del repositorio. No representa aceptación en el Samsung.

## Horario — pendiente de contrato aditivo, no cambiar semántica histórica
- `match.service.ts:146,509` crea `fechaHoraProgramada` por
  `toApiLocalDateTime` (reloj local sin offset). En API
  `CreateMatchRequest`, `Match` y `MatchResponse` usan LocalDateTime.
- `MatchResponse.startedAt`, `finalizedAt`, `mvpVotingClosedAt` usan
  `ServerLocalDateTimeSerializer` que agrega el offset de la zona del
  servidor. No es equivalente al campo de agenda. En QA7 #28 se adelantó
  artificialmente el horario del encuentro, así que la captura no reproduce
  por sí sola una falla natural del usuario.
- Riesgo real: `MatchService:697` y `MatchAutomatedStatusService:61,82,98,158`
  comparan la agenda sin offset con LocalDateTime.now() del servidor. Si
  el servidor usa UTC y el dispositivo Santiago (-03 en diciembre), una
  agenda 02:34 local corresponde a 05:34Z, no a 02:34Z; puede alterar ventanas
  de inicio/caducidad. No añadir una Z al campo antiguo ni cambiar startedAt.
- Propuesta: DTO nuevo opcional versionado con instante ISO 8601 explícito
  `scheduledAtInstant` (RFC3339/offset, persistencia TIMESTAMPTZ o Instant)
  y zona de agenda IANA opcional para visualización. Validar coherencia del
  offset/zona, elegir una política de horario inexistente/ambiguo DST, no
  reinterpretar fechas ya guardadas. Migración aditiva nullable sin backfill
  heurístico. Nuevas escrituras: cliente envía ambos campos mientras haya
  versiones antiguas; API valida y usa el instante para comparar con Clock
  inyectado en ventanas/consultas, serializa offset; legacy conserva política
  explícita separada hasta inventario y decisión de migración. No almacenar
  una UTC ficticia en la columna antigua.
- Pruebas futuras: dispositivo America/Santiago y servidor UTC y Santiago,
  verano/invierno, DST, límites antes/en/después de la hora, la cancelación
  y cierre, clientes QA6/7 sin nuevo campo, fecha de agenda histórica
  inalterada. Ningún cambio de esquema/despliegue se realiza aquí.

## Equipación — evidencia, trabajo separado
- Formulario conserva colores elegidos en draft, pero request
  `createMatchOrchestrated` no transmite los colores (match.service.ts:146)
  y API no tiene campos en CreateMatchRequest, Match ni MatchResponse.
  Hidratación antes de QA8 asigna constantes Azul/Rojo (724–725) aun cuando
  el capitán eligió Blanco/Azul. Es una pérdida de datos, no un defecto de
  animación.
- Contrato aditivo propuesto: homeKitColor/awayKitColor opcionales con
  catálogo controlado de colores, validación de par distinto al guardar
  cuando ambos se especifican, campos persistidos nullable sin rellenar
  históricos, devolver los valores realmente almacenados. Clientes previos
  conservan su request sin colores; UI no debe presentar valores faltantes
  como si fueran acordados. Pruebas futuras: creación con Blanco/Azul, recarga
  en ambos capitanes, idempotencia de creación, rechazo de color inválido o
  par igual, solicitud legacy y ausencia honesta de color previo. Un color
  constante usado únicamente como estilo gráfico debe estar etiquetado como
  identificación visual, no equipación confirmada.
