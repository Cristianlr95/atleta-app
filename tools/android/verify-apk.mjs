/**
 * Offline APK gate. Requires the Android SDK Build-Tools and JDK 21.
 * Does not install, sign, publish, inspect a keystore or contact an API.
 */
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const CONFIG_PATH = 'assets/public/assets/app-config.json';

export function normalizeCert(fingerprint) {
  const hex = fingerprint?.replaceAll(':', '').trim().toLowerCase();
  assert.match(hex ?? '', /^[0-9a-f]{64}$/, 'Expected a SHA-256 certificate fingerprint.');
  return hex;
}

export function validateExpected(expected) {
  assert.ok(['debug', 'release'].includes(expected.kind), '--kind must be debug or release.');
  assert.ok(expected.env?.trim() && expected.storage?.trim() && expected.api, 'Specify the expected public API, environment and storage namespace.');
  const url = new URL(expected.api);
  assert.ok(!url.username && !url.password && !url.search && !url.hash, 'Expected API URL cannot contain credentials, query or fragment.');
  assert.ok(url.protocol === 'https:' || (expected.kind === 'debug' && url.protocol === 'http:' && url.hostname === 'localhost'),
    'APK API must use HTTPS; only a debug APK may use localhost HTTP via adb reverse.');
  if (expected.packageName !== undefined) {
    assert.ok(expected.packageName === 'com.cristianlr.atleta' ||
      (['com.cristianlr.atleta.qa', 'com.cristianlr.atleta.qa2', 'com.cristianlr.atleta.qa3', 'com.cristianlr.atleta.qa4', 'com.cristianlr.atleta.qa5'].includes(expected.packageName) && expected.kind === 'debug' && expected.env === 'beta'),
      'Only the explicitly isolated debug beta may use the QA package ID.');
  }
  if (expected.kind === 'release') {
    assert.ok(!['development', 'dev', 'local'].includes(expected.env.toLowerCase()), 'Release cannot use development configuration.');
    assert.ok(!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Release cannot point to localhost.');
    normalizeCert(expected.cert);
    assert.match(expected.versionCode ?? '', /^[1-9][0-9]*$/, 'Release must explicitly declare the expected versionCode.');
    assert.ok(expected.versionName?.trim(), 'Release must explicitly declare the expected versionName.');
  }
  return expected;
}

export function validateBadging(output, expected) {
  const packageLine = output.split(/\r?\n/).find(line => line.startsWith('package:'));
  const packageName = packageLine?.match(/\bname='([^']+)'/)?.[1];
  const versionCode = packageLine?.match(/\bversionCode='([^']+)'/)?.[1];
  const versionName = packageLine?.match(/\bversionName='([^']+)'/)?.[1];
  assert.equal(packageName, expected.packageName ?? 'com.cristianlr.atleta', 'APK package ID mismatch.');
  assert.match(versionCode ?? '', /^[1-9][0-9]*$/, 'APK has no valid versionCode.');
  assert.ok(versionName, 'APK has no valid versionName.');
  if (expected.versionCode !== undefined) assert.equal(versionCode, expected.versionCode, 'APK versionCode mismatch.');
  if (expected.versionName !== undefined) assert.equal(versionName, expected.versionName, 'APK versionName mismatch.');
  // AAPT2 renamed sdkVersion to minSdkVersion (Android upstream d228691c8c4e).
  // Accept both formats, never a different or missing API level.
  const minSdkValues = [...output.matchAll(/^[ \t]*(?:sdkVersion|minSdkVersion):[ \t]*'(\d+)'[ \t]*\r?$/gm)].map(match => match[1]);
  const targetSdkValues = [...output.matchAll(/^[ \t]*targetSdkVersion:[ \t]*'(\d+)'[ \t]*\r?$/gm)].map(match => match[1]);
  assert.ok(minSdkValues.length && minSdkValues.every(value => value === '24'), `APK minSdk mismatch (expected 24; observed ${minSdkValues.join(', ') || 'missing'}).`);
  assert.ok(targetSdkValues.length && targetSdkValues.every(value => value === '36'), `APK targetSdk mismatch (expected 36; observed ${targetSdkValues.join(', ') || 'missing'}).`);
  assert.match(output, /^uses-permission: name='android\.permission\.INTERNET'/m, 'Missing INTERNET permission.');
  assert.equal(/^application-debuggable\s*$/m.test(output), expected.kind === 'debug', 'APK debuggable flag does not match requested kind.');
  if (expected.requirePush || expected.kind === 'release') {
    assert.match(output, /^uses-permission: name='android\.permission\.POST_NOTIFICATIONS'/m, 'Missing POST_NOTIFICATIONS permission.');
  }
  return { packageName, versionCode, versionName, minSdk: 24, targetSdk: 36 };
}

export function validateSignature(output, expected) {
  const fingerprints = [...output.matchAll(/^Signer #[0-9]+ certificate SHA-256 digest:\s*([0-9a-f:]+)\s*$/gmi)]
    .map(match => normalizeCert(match[1]));
  assert.ok(fingerprints.length > 0, 'No verified signer certificate found.');
  if (expected.cert) {
    assert.deepEqual(fingerprints, [normalizeCert(expected.cert)],
      'APK signer differs from the single independently recorded certificate.');
  }
  return fingerprints;
}

export function validateConfig(config, expected) {
  assert.equal(config.apiBaseUrl, expected.api, 'APK API URL mismatch.');
  assert.equal(config.environmentName, expected.env, 'APK environment mismatch.');
  assert.equal(config.storagePrefix, expected.storage, 'APK storage namespace mismatch.');
  if (expected.env === 'beta') assert.equal(config.uploadsEnabled, false, 'Beta on Render Free must disable uploads.');
}

export function validatePushResources(output) {
  assert.match(output, /\bstring\/google_app_id\b/, 'No packaged Firebase application ID found. Native push configuration is incomplete.');
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (exit ${result.status}). ${(result.stderr ?? '').trim().slice(0, 1500)}`);
  return result.stdout;
}

function locateBuildTools(sdkRoot, requested) {
  assert.ok(sdkRoot, 'Set ANDROID_HOME/ANDROID_SDK_ROOT or pass --sdk.');
  const root = join(sdkRoot, 'build-tools');
  const versions = requested ? [requested] : readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^\d+\.\d+\.\d+$/.test(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const version of versions) {
    const dir = join(root, version);
    const aapt2 = join(dir, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
    const apksigner = join(dir, 'lib', 'apksigner.jar');
    if (existsSync(aapt2) && existsSync(apksigner)) return { aapt2, apksigner, version };
  }
  throw new Error('Android Build-Tools with aapt2 and lib/apksigner.jar are not installed.');
}

const fileSha256 = async (file) => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
};

async function main() {
  const { values: flags } = parseArgs({ options: {
    apk: { type: 'string' },
    kind: { type: 'string' },
    'expected-api': { type: 'string' },
    'expected-env': { type: 'string' },
    'expected-storage': { type: 'string' },
    'expected-cert': { type: 'string' },
    'expected-package': { type: 'string' },
    'version-code': { type: 'string' },
    'version-name': { type: 'string' },
    'sha256': { type: 'string' },
    'require-push': { type: 'boolean' },
    sdk: { type: 'string' },
    'build-tools': { type: 'string' }
  }});
  const expected = validateExpected({
    kind: flags.kind, env: flags['expected-env'], api: flags['expected-api'], storage: flags['expected-storage'],
    cert: flags['expected-cert'], versionCode: flags['version-code'], versionName: flags['version-name'],
    requirePush: flags['require-push'], packageName: flags['expected-package']
  });
  assert.ok(flags.apk, 'Pass --apk with an actual APK file.');
  const apk = resolve(flags.apk);
  assert.ok(statSync(apk).isFile(), 'APK must be a file.');
  const sha256 = await fileSha256(apk);
  if (flags.sha256) assert.equal(sha256, normalizeCert(flags.sha256), 'APK file hash mismatch.');
  const sdkRoot = flags.sdk || process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  const tools = locateBuildTools(sdkRoot, flags['build-tools']);
  const details = validateBadging(run(tools.aapt2, ['dump', 'badging', apk]), expected);
  const fingerprints = validateSignature(run('java', ['-jar', tools.apksigner, 'verify', '--verbose', '--print-certs', apk]), expected);
  if (expected.requirePush || expected.kind === 'release') {
    validatePushResources(run(tools.aapt2, ['dump', 'resources', apk]));
  }
  // Extract only the generated public configuration into an isolated temporary dir.
  const temporary = mkdtempSync(join(tmpdir(), 'atleta-apk-'));
  try {
    run('jar', ['xf', apk, CONFIG_PATH], temporary);
    const config = JSON.parse(readFileSync(join(temporary, CONFIG_PATH), 'utf8'));
    validateConfig(config, expected);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  assert.equal(await fileSha256(apk), sha256, 'APK changed while it was being verified.');
  console.log(JSON.stringify({
    status: 'PASS', sha256, ...details, kind: expected.kind, environment: expected.env,
    apiBaseUrl: expected.api, storagePrefix: expected.storage,
    signerSha256: fingerprints, buildTools: tools.version,
    pushResourcesChecked: !!(expected.requirePush || expected.kind === 'release'),
    physicalValidation: 'NOT_RUN'
  }, null, 2));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(`APK gate FAILED: ${error.message}`);
    process.exitCode = 1;
  });
}
