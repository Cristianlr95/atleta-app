# Selector de canchas nacional (QA)

El flujo de creación de partidos consulta `/fields/search` en páginas de 20,
con búsqueda por nombre, comuna o dirección. El selector mantiene la lista
acotada, espera solo 180 ms para escritura de texto, no demora artificialmente
la apertura vacía y reutiliza un caché de páginas de 30 s, máximo 24 páginas.
Una búsqueda anterior no puede reemplazar el resultado de una nueva; cambiar
sesión invalida el caché. El resultado paginado indica si hay otra página sin
descargar el catálogo total. Las consultas de referencias de partido por ID o
coordenadas usan endpoints directos; coordenadas consultan una coincidencia
a distancia máxima 120 m, no una lista de puntos en un radio urbano.

La pantalla de agregar cancha permite buscar en páginas, seleccionar marcadores
de esa página y usar una cancha ya existente evitando volver a crearla.
El mapa no crea un marcador para cada cancha del país. Nombres importados se
renderizan mediante texto, no HTML. Se preservan operaciones manuales de mapa,
coordenadas y creación.

Ubicaciones importadas de OpenStreetMap son geográficas, no una reserva ni
disponibilidad. Se muestra el origen, indicación de acceso según el mapa y
atribución © OpenStreetMap contributors con vínculo a ODbL. La información de
acceso/horarios debe confirmarla el usuario con el recinto. No se inventan
direcciones y no se guardan coordenadas ficticias de Concepción.

## Verificación

Backend candidato debe estar desplegado primero en un entorno aislado,
con migración V034 y los endpoints nuevos; la API original se conserva para
otros clientes.

Pruebas unitarias: `venue.service.spec.ts`, `venue-search.component.spec.ts`,
`match-venue-resolver.service.spec.ts` y `metallic-location-picker.component.spec.ts`.
Playwright: fixture paginada y prueba a 320 px de la navegación del catálogo
en `08-match-flow-captures.spec.ts`; reintento, foco por teclado y coordenadas
se preservan. Pruebas con dobles de API no certifican disponibilidad de recintos.
