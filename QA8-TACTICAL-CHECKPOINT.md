# QA8 — Cancha táctica (candidato local)
- Base: eccf75ce3071e7cad6b40abaff9ac9d6d94d8b7c; QA7 beta y producción sin despliegue de código nuevo.
- Tablero gráfico con datos confirmados, titulares por posición, suplentes, selección del capitán independiente, animación 190 ms y movimiento reducido.
- Validación del prototipo: 7 pruebas unitarias (3 nuevas, 4 club workflow), 2 recorridos Playwright y anchos 320/390/768; lint y compilación correctos, antes del ajuste de texto de convocatoria.
- Errores de categoría visibles junto al botón Guardar alineación; recordatorio de equilibrio en partido mixto.
- QA7 #28: categoría inicialmente MIXTO con 12 participantes de prueba masculinos; cambiada únicamente a SOLO_HOMBRES en beta. Ambos clubes guardaron 5 titulares y 1 suplente, partido en juego confirmado. Reloj adelantado 65 min para prueba de cierre y MVP; no se registró ningún resultado ni voto.
- Pendiente: revisar contrato de fecha programada; en pantalla quedó 06:30 y el inicio real 03:30 (Chile). El inicio real tiene serializador servidor con offset, por lo que no debe reinterpretarse sin revisar. Confirmar preservación de fechas históricas antes de cualquier migración.
- Pendiente: colores de camiseta no persistidos por el backend; distinguir datos reales de colores de interfaz. Revisar repetición de actividad y estadísticas.
- El usuario continúa la prueba física QA7. No publicar QA8 hasta completar validación/revisión.