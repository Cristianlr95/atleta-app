# Android: build, QA físico y distribución controlada

## Requisitos y alcance

- Node 22 LTS, dependencias del lockfile (`npm ci`), Java 21.
- Android Studio con Android SDK Platform 36, Build-Tools, Platform-Tools y (para pruebas instrumentadas) dispositivo autorizado o emulador.
- Definir `ANDROID_HOME` o `ANDROID_SDK_ROOT` con el SDK instalado; verificar `adb devices -l`.
- Aplicación `com.cristianlr.atleta`, minSdk 24, compileSdk/targetSdk 36; actualmente versionCode 1 y versionName 1.0. Antes de distribuir, confirmar el siguiente versionCode y la continuidad de firma del canal.
- Se necesita un backend beta vigente o un backend local aislado; nunca utilizar datos personales reales en las pruebas. Un APK debug, web responsiva o emulador no certifican distribución ni experiencia en un Samsung físico.

## Debug local (sin relajar seguridad de red)

En un teléfono, localhost es el propio teléfono. El manifiesto debug permite HTTP solo hacia localhost. No configurar una IP LAN HTTP.

Iniciar la API de QA local en puerto 8080, configurar CORS para `https://localhost` y conectar el dispositivo mediante ADB. En PowerShell:

```powershell
adb devices -l
adb reverse tcp:8080 tcp:8080
$env:ATLETA_API_BASE_URL = 'http://localhost:8080/api/v1'
$env:ATLETA_ENV_NAME = 'development'
$env:ATLETA_STORAGE_PREFIX = 'atleta.dev'
$env:ATLETA_UPLOADS_ENABLED = 'true'
npm ci
npm run android:apk
if ($LASTEXITCODE -ne 0) { throw 'Build debug fallido' }
npm run android:verify -- --apk android/app/build/outputs/apk/debug/app-debug.apk --kind debug --expected-api http://localhost:8080/api/v1 --expected-env development --expected-storage atleta.dev
if ($LASTEXITCODE -ne 0) { throw 'APK no validado' }
```

Para Linux/macOS usar los mismos valores con `export VARIABLE=valor`, luego ejecutar las instrucciones npm. `npm run android:apk` invoca el wrapper de Gradle correcto de cada plataforma. En Android Studio también se puede usar `npm run android:open` seguido de Run. Antes de finalizar la sesión de prueba, quitar el túnel `adb reverse --remove tcp:8080`.

## Debug para beta HTTPS, con versión publicada comprobada

Confirmar primero los SHA efectivamente publicados de app/API de beta; Git verde por sí solo no implica despliegue. En PowerShell:

```powershell
$env:ATLETA_API_BASE_URL = 'https://atleta-beta-api.onrender.com/api/v1'
$env:ATLETA_ENV_NAME = 'beta'
$env:ATLETA_STORAGE_PREFIX = 'atleta.beta'
$env:ATLETA_UPLOADS_ENABLED = 'false'
npm run android:apk
if ($LASTEXITCODE -ne 0) { throw 'Build beta fallido' }
npm run android:verify -- --apk android/app/build/outputs/apk/debug/app-debug.apk --kind debug --expected-api https://atleta-beta-api.onrender.com/api/v1 --expected-env beta --expected-storage atleta.beta
if ($LASTEXITCODE -ne 0) { throw 'APK no validado' }
```

Los usos autenticados deben ocurrir solo con cuentas QA. Verificar la versión y el SHA-256 del APK contra el informe de la ejecución. El comando `android:verify` es de solo lectura: comprueba identidad, SDK, permisos, depuración, firma mediante apksigner y configuración real dentro del APK, no lee claves privadas ni instala nada. Agregar `--require-push` para exigir indicios de configuración Firebase en el APK (no demuestra entrega real). Si falta SDK, archivo de firma o Firebase, no declarar PASS.

## Prueba instrumentada nativa

Confirmar dispositivo autorizado y backend QA antes de instalar. Preferir el paquete en un perfil de pruebas del Samsung. Si ya existe Atleta firmado con otro certificado y se obtiene INSTALL_FAILED_UPDATE_INCOMPATIBLE, no desinstalarlo ni borrar datos automáticamente; usar un dispositivo/perfil de QA separado o escalar.

```powershell
npm run android:sync
node tools/android/gradle.mjs connectedDebugAndroidTest
```

Las tres pruebas nativas de `AtletaInstrumentedTest` verifican identidad/launcher/permiso Internet, backup desactivado/target y aislamiento HTTP debug. Los resultados deben venir de Android, no de fixtures web. Guardar `android/app/build/reports/androidTests/connected/debug/` y evidencias de cada prueba del protocolo físico.

## Release firmado: solo tras QA aprobada y autorización de distribución

El bloque `release` de Gradle aplica firma únicamente si recibe las cuatro propiedades de forma completa. No hay claves de distribución en Git. Preparar el entorno autorizado de firma de forma segura (p. ej. propiedades de usuario Gradle o variables `ORG_GRADLE_PROJECT_ATLETA_STORE_FILE`, `..._STORE_PASSWORD`, `..._KEY_ALIAS`, `..._KEY_PASSWORD` de un gestor seguro); no pegar ni registrar contraseñas en terminal, informe o repositorio. No reutilizar el certificado debug, generar una clave sustituta ni exportar una clave existente. Si hay release previa, obtener la huella de su certificado por el canal autorizado para validar compatibilidad.

Configurar explícitamente API HTTPS, namespace y flags de producción o beta aprobada y preparar Firebase correspondiente al mismo `applicationId` de forma controlada. Solo con esta autorización ejecutar:

```powershell
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build optimizado fallido' }
npx cap sync android
if ($LASTEXITCODE -ne 0) { throw 'Capacitor sync fallido' }
node tools/android/gradle.mjs assembleRelease
```

El resultado esperado es `android/app/build/outputs/apk/release/app-release.apk`. Si Gradle produce `app-release-unsigned.apk` o hay cualquier duda de firma, **NO-GO**. Verificar el APK usando el certificado SHA-256 previamente registrado (huella del certificado, no la del propio APK), endpoint, entorno, storage y versionado exactos que corresponden a la autorización:

```powershell
npm run android:verify -- --apk android/app/build/outputs/apk/release/app-release.apk --kind release --expected-api https://atleta-beta-api.onrender.com/api/v1 --expected-env beta --expected-storage atleta.beta --expected-cert <HUELLA_SHA256_CERTIFICADO> --version-code 1 --version-name 1.0
```

El ejemplo de release beta usa las versiones actuales del código; sustituirlas por las aprobadas para el canal y ejecutar sin los marcadores `<...>`. El gate de release exige además permiso POST_NOTIFICATIONS y recurso Firebase google_app_id; no equivale a recepción real. Todos los controles pueden falsar una hipótesis, pero no dispensan el protocolo físico ni una autorización posterior de publicación. El AAB/Google Play, si se decide ese canal, necesita su propio control de firma y pista de testing: este script verifica APK, no AAB.

## Evidencias de cierre

Usar [protocolo físico Samsung](android-samsung-release-gate.md), `npm run android:tooling:test`, resultado JSON de `android:verify` y reportes nativos. No enviar logs con JWT/token FCM, correos de usuarios, passwords o identificadores privados.
