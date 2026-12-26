# QA3 · Arena Night 2 / Plantel / teclado

Base: `097134cf775a90eee94565194706d0a1491a06bd` (main comprobada al iniciar).
Rama candidata aislada: `dot/qa3-arena-night-20261226`. No se modifican contratos deportivos, autenticación, Ranking ni paquetes Android.

## Hipótesis y cambios

- Material ya disponible: fotografía del estadio Arena Night, 800×1200 WebP; conservamos el activo, el balón y las líneas de la cancha. Se redistribuye la cobertura opaca del fondo para recuperar focos y césped; el acceso usa un fondo más brillante detrás de una superficie oscura y un acento verde/cian.
- Acceso: márgenes superiores enteros por breakpoint de ancho y no de la altura libre; al abrir/cerrar teclado no cambia simultáneamente el centrado vertical del formulario. En móvil el fondo top-aligned mantiene tamaño suficiente para una pantalla vertical al reducir el viewport.
- Social/Plantel/Acceso: no se añade altura manual del teclado a `adjustResize`; se deshabilitan compensación de anclaje y scroll animado en el elemento real de scroll de Ionic. El control debe seguir visible y el área debe poder desplazarse cuando el teclado está abierto.
- Plantel: placeholder con forma de escudo, datos externos, rendimiento y filtros; nunca valores inventados ni controles accionables durante carga. Se conserva la lógica de acceso a acciones de capitán.
- Ficha: shell de Ionic inmediatamente opaco, sin crossfade entre plantel y ficha; transición de 200 ms de encabezado/rendimiento con transform únicamente. Estado con movimiento reducido sin esta transición. Se conserva cierre, retorno de foco y navegación.
- Microinteracciones: tacto finito, escalado más mesurado (sin desplazamientos de layout ni loops nuevos). Controles de lectura no se animan.
- Pruebas: unit de placeholder; Playwright existente HUD ampliado para Login a 320/390 px, cambio de viewport por teclado simulado, Plantel retrasado y ficha opaca, Social con búsqueda y vuelta de viewport. Capturas archivadas por el workflow existente. Los cambios de viewport son una simulación, no una captura del IME Samsung: esa validación física queda pendiente.

## QA física final

1. En Social > Equipos > Invitar jugador, escribe un carácter y cierra teclado con Atrás; conserva campo/valor y navegación inferior visible, sin salto adicional después de asentarse el viewport.
2. Abre Plantel con red lenta: debe renderizar placeholder y después datos, sin parpadeo vacío.
3. Abre/cierra varias fichas: no superponer texto de pantallas, no perder foco/posición de scroll.
4. Prueba movimiento reducido de Android y modo horizontal; contraste, teclado y TalkBack deben verificarse en dispositivo.

## Contraste del fondo (cálculo sobre arte, no auditoría WCAG completa)

Se calculó luminancia relativa del RGB compuesto de fotografía original 800×1200 y capa de oscurecimiento, muestreando nueve viewports: 320×760, 390×760, 396×775, 390×470, 768×760, 844×360, 1366×768, 1440×760 y 1920×1080. La cromaticidad media en la franja 57–80 % del fondo móvil 390×760 era aproximadamente RGB (9, 24, 27) en QA2; tras ajustar la capa por contraste queda aproximadamente (23, 48, 28). Se preserva mayor verde sin el incremento de luminancia excesivo de la primera iteración.
El cálculo excluye gráficos superpuestos y no certifica contraste final de cada control ni accesibilidad física. El texto claro `#b6c2c6` sobre el mayor valor de luminancia del fondo fotografiado supera 5:1 en la muestra; `#a6b3bb` supera aproximadamente 4,5:1. Las superficies y controles sólidos conservan sus propios colores. La fotografía de login es deliberadamente más luminosa porque el contenido ocupa una tarjeta opaca.

Primera ejecución 51999005467: lint correcto, 449/449 unit, 53/55 E2E. Las pruebas nuevas del acceso a 320/390 y del campo Social al reducir/restaurar el viewport pasaron. Dos fallos detectados antes de integrar: recorte fraccional de 0,4px al desplazar el campo en el viewport crítico 320×340 (ajuste de padding entero por breakpoint, sin reducir el umbral), y selector de prueba que buscaba contenido Angular desde el wrapper de diálogo Ionic en shadow DOM (se conserva comprobación del rol accesible y se localiza el contenido en el host). Se repite la suite completa en el candidato corregido.
