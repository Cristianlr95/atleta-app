# QA8 — Equipaciones persistidas
- El formulario conserva las opciones existentes de equipación. El comando orquestado envía los colores elegidos y la respuesta del servidor es autoritativa, tanto al crear como al cargar otro dispositivo. Ya no se generan Azul/Rojo al hidratar un encuentro histórico; si el servidor antiguo no devuelve colores, se muestran como “Sin color registrado”.
- La información se lee en cabecera, listado de participantes y pizarra de ambos clubes, con texto explícito y sin reinterpretar los acentos gráficos como equipaciones.
- Contrato backend aditivo V036; el despliegue debe instalar primero backend+migración y después frontend, únicamente tras aprobación.
- RED: 1/2 pruebas falló por los campos omitidos y defaults históricos inventados. GREEN: 12/12 Karma (servicio, cabecera, tableros, participantes); 2/2 Playwright, 320/390 px, detalle real con API simulada (Blanco/Azul y colores históricos nulos, sin desbordamiento); build de desarrollo por servidor Angular de Playwright y lint correctos.
- El flujo de cierre utiliza los mismos datos; sus dos fallbacks iniciales se coordinan con la rama de cierre QA8 para evitar conflicto.
