import test from 'node:test';
import assert from 'node:assert/strict';
import { validateExpected, validateBadging, validateSignature, validateConfig, validatePushResources } from './verify-apk.mjs';

const fingerprint = 'ab'.repeat(32);
const beta = { kind: 'release', env: 'beta', api: 'https://beta.example/api/v1', storage: 'atleta.beta', cert: fingerprint, versionCode: '1', versionName: '1.0' };
const badging = [
  "package: name='com.cristianlr.atleta' versionCode='1' versionName='1.0'",
  "sdkVersion:'24'",
  "targetSdkVersion:'36'",
  "uses-permission: name='android.permission.INTERNET'",
  "uses-permission: name='android.permission.POST_NOTIFICATIONS'"
].join('\n');
const config = { apiBaseUrl: beta.api, environmentName: beta.env, storagePrefix: beta.storage, uploadsEnabled: false };
const signature = 'Signer #1 certificate SHA-256 digest: ' + fingerprint;

test('debug localhost only via adb reverse; beta release HTTPS', () => {
  validateExpected(beta);
  validateExpected({ kind: 'debug', env: 'development', api: 'http://localhost:8080/api/v1', storage: 'atleta.dev' });
  assert.throws(() => validateExpected({ ...beta, api: 'http://beta.example/api/v1' }));
  assert.throws(() => validateExpected({ ...beta, kind: 'debug', api: 'http://192.168.0.10:8080/api/v1' }));
  assert.throws(() => validateExpected({ ...beta, env: 'development' }));
  assert.throws(() => validateExpected({ ...beta, api: 'https://localhost/api/v1' }));
  assert.throws(() => validateExpected({ ...beta, api: 'https://user:pass@beta.example/api/v1' }));
});

test('release needs expected signer and version independently declared', () => {
  assert.throws(() => validateExpected({ ...beta, cert: undefined }));
  assert.throws(() => validateExpected({ ...beta, versionCode: undefined }));
  assert.throws(() => validateExpected({ ...beta, versionName: '' }));
});

test('packaged identity, SDK, debugging and permissions verified', () => {
  assert.equal(validateBadging(badging, beta).versionCode, '1');
  assert.throws(() => validateBadging(badging.replace('com.cristianlr.atleta', 'com.getcapacitor.app'), beta));
  assert.throws(() => validateBadging(badging.replace("targetSdkVersion:'36'", "targetSdkVersion:'35'"), beta));
  assert.throws(() => validateBadging(badging.replace("sdkVersion:'24'", "sdkVersion:'23'"), beta));
  assert.throws(() => validateBadging(badging.replace("versionCode='1'", "versionCode='2'"), beta));
  assert.throws(() => validateBadging(badging.replace("versionName='1.0'", "versionName='2.0'"), beta));
  assert.throws(() => validateBadging(badging.replace('android.permission.INTERNET', 'android.permission.CAMERA'), beta));
  assert.throws(() => validateBadging(badging.replace('android.permission.POST_NOTIFICATIONS', 'android.permission.CAMERA'), beta));
  assert.throws(() => validateBadging(badging + '\napplication-debuggable', beta));
  validateBadging(badging + '\napplication-debuggable', { ...beta, kind: 'debug' });
  assert.throws(() => validateBadging(badging, { ...beta, kind: 'debug' }));
});

test('signer assertion rejects missing, mismatching or unexpected multiple signers', () => {
  assert.deepEqual(validateSignature(signature, beta), [fingerprint]);
  assert.throws(() => validateSignature('', beta));
  assert.throws(() => validateSignature(signature, { ...beta, cert: 'cd'.repeat(32) }));
  assert.throws(() => validateSignature(signature + '\nSigner #2 certificate SHA-256 digest: ' + fingerprint, beta));
  validateSignature(signature, { ...beta, cert: fingerprint.match(/../g).join(':').toUpperCase() });
});

test('APK runtime config cannot silently switch environment, backend or storage', () => {
  validateConfig(config, beta);
  assert.throws(() => validateConfig({ ...config, apiBaseUrl: 'http://localhost:8080/api/v1' }, beta));
  assert.throws(() => validateConfig({ ...config, environmentName: 'development' }, beta));
  assert.throws(() => validateConfig({ ...config, storagePrefix: 'atleta' }, beta));
  assert.throws(() => validateConfig({ ...config, uploadsEnabled: true }, beta));
});

test('native push resources are a necessary but not sufficient gate', () => {
  validatePushResources('  resource 0x7f120055 string/google_app_id');
  assert.throws(() => validatePushResources('  resource 0x7f120055 string/app_name'));
});

// Android upstream renamed the badging key in AAPT2. Both genuine spellings
// must describe the same explicitly expected level; a missing or conflicting
// line remains a failed gate.
test('modern AAPT2 minSdkVersion and legacy sdkVersion preserve strict SDK checks', () => {
  const modern = badging.replace("sdkVersion:'24'", "minSdkVersion:'24'");
  assert.equal(validateBadging(modern, beta).minSdk, 24);
  assert.equal(validateBadging(modern.replaceAll('\n', '\r\n'), beta).targetSdk, 36);
  assert.throws(() => validateBadging(modern.replace("minSdkVersion:'24'", "minSdkVersion:'23'"), beta), /observed 23/);
  assert.throws(() => validateBadging(modern.replace("minSdkVersion:'24'", "sdkVersion:'24'\nminSdkVersion:'23'"), beta), /observed 24, 23/);
  assert.throws(() => validateBadging(modern.replace("minSdkVersion:'24'", ''), beta), /observed missing/);
});

test('isolated QA package requires explicit debug beta identity and cannot pass release gate', () => {
  const qa = {...beta, kind: 'debug', packageName: 'com.cristianlr.atleta.qa', versionName: undefined};
  const qaBadging = badging.replace('com.cristianlr.atleta', 'com.cristianlr.atleta.qa') + '\napplication-debuggable';
  validateExpected(qa);
  assert.equal(validateBadging(qaBadging, qa).packageName, 'com.cristianlr.atleta.qa');
  assert.throws(() => validateBadging(qaBadging, {...qa, packageName: undefined}));
  assert.throws(() => validateExpected({...qa, kind:'release'}));
  assert.throws(() => validateExpected({...qa, env:'production'}));
});


test('QA7 debug beta is separately installable and cannot bypass release isolation', () => {
  const qa7 = {...beta, kind: 'debug', packageName: 'com.cristianlr.atleta.qa7', versionName: '1.0-qa7'};
  const qa7Badging = badging.replace('com.cristianlr.atleta', qa7.packageName).replace("versionName='1.0'", "versionName='1.0-qa7'") + '\napplication-debuggable';
  validateExpected(qa7);
  assert.equal(validateBadging(qa7Badging, qa7).packageName, qa7.packageName);
  assert.throws(() => validateExpected({...qa7, kind: 'release'}));
  assert.throws(() => validateExpected({...qa7, env: 'production'}));
  assert.throws(() => validateExpected({...qa7, packageName: 'com.cristianlr.atleta.qa99'}));
});

test('QA8 debug beta retains install isolation and refuses production/release', () => {
  const qa8 = {...beta, kind: 'debug', packageName: 'com.cristianlr.atleta.qa8', versionName: '1.0-qa8'};
  const qa8Badging = badging.replace('com.cristianlr.atleta', qa8.packageName).replace("versionName='1.0'", "versionName='1.0-qa8'") + '\napplication-debuggable';
  validateExpected(qa8);
  assert.equal(validateBadging(qa8Badging, qa8).packageName, qa8.packageName);
  assert.throws(() => validateExpected({...qa8, kind: 'release'}));
  assert.throws(() => validateExpected({...qa8, env: 'production'}));
});
