# Recuperación selectiva frontend
Se conserva el diseño publicado. Se rescata únicamente la navegación accesible del asistente de partido: restaurar foco al volver desde crear, usando la pestaña activa si se recarga la agenda; anunciar el paso al avanzar o retroceder.
La ficha de jugador ya tiene restauración de foco validada mediante E2E 16, por lo que no se vuelve a implementar. Se conserva OVR numérico, agenda vacía y permisos vigentes. No recuperar estilos anteriores ni CTA redundantes.
