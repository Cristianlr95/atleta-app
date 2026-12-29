# CR-CODE-01 · ATLETA
Baseline QA8: 05c79495235653b7c49f78b6c00db7f94e79bb0a. Integración gradual: no modificación de reglas de negocio ni despliegue.
- Los cambios en funciones deben tener CRAP < 10 con cobertura real disponible; CC >= 10 no puede cumplir el límite.
- Dryer compara todo el código del lenguaje, y bloquea pares >= 0.80 que intersectan líneas nuevas/modificadas. No equivale a porcentaje de duplicación.
- La deuda previa se registra, no se corrige masivamente. Borrados cerca de un límite pueden requerir revisión adicional. Cambios declarativos o sin funciones analizadas no son certificación de comportamiento.
- CI obtiene JaCoCo/LCOV fresco mediante las pruebas existentes. No hay aprobación automática cuando falla la cobertura, el parser o el checkout.
- Mutator: piloto separado y acotado; no se declara cobertura de mutación integral del sistema. Su habilitación global exige calibrar tiempos y mutantes equivalentes.
- Mantener los controles existentes y no desplegar desde esta rama. Revisión manual para seguridad, arquitectura, migraciones y móvil físico.

El job también exige el piloto de mutación sobre código real específico: positionLevel (app) o MatchNotFoundException (API), copiado a un directorio temporal, sin modificar fuentes originales. Su resultado no representa todo ATLETA. Los paquetes y parches están fijados por versión/hash, con licencia 0BSD.

R1: added a second targeted mutation gate for match-history-insights.util.ts. It runs the actual Jasmine contract expressions with a small Node test adapter and only changes the test import path in a disposable source copy. An unexpected exception from an executed test body fails the assertion; import/compilation failures are not killed mutants.
