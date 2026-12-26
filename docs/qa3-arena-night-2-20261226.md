# QA3 · Arena Night 2 / Plantel / teclado

Base: `097134cf775a90eee94565194706d0a1491a06bd` (main comprobada al iniciar).
Rama candidata aislada: `dot/qa3-arena-night-20261226`. No se modifican contratos deportivos, autenticación, Ranking ni paquetes Android.

## Hipótesis y cambios

- Material ya disponible: fotografía del estadio Arena Night, 800×1200 WebP; conservamos el activo, el balón y las líneas de la cancha. Se redistribuye la cobertura opaca del fondo para recuperar focos y césped; el acceso usa un fondo más brillante detrás de una superficie oscura y un acento verde/cian.
- Acceso: márgenes superiores en función del ancho y no de la altura libre; al abrir/cerrar teclado no cambia simultáneamente el centrado vertical del formulario. En móvil el fondo top-aligned mantiene tamaño suficiente para una pantalla vertical al reducir el viewport.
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
