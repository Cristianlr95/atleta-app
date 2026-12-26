import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('./sync-runtime-config.mjs', import.meta.url));

function generate(vars, mode = 'production') {
  const cwd = mkdtempSync(path.join(tmpdir(), 'atleta-runtime-config-'));
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^ATLETA_/i.test(key)));
    execFileSync(process.execPath, [script, '--mode=' + mode], {
      cwd, env: { ...env, ...vars }, stdio: 'pipe',
    });
    return JSON.parse(readFileSync(path.join(cwd, 'src/assets/app-config.json'), 'utf8'));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('beta writes correct URL, storage and upload isolation', () => {
  const config = generate({
    ATLETA_ENV_NAME: 'beta', ATLETA_API_BASE_URL: 'https://beta.example.test/api/v1/',
    ATLETA_STORAGE_PREFIX: 'atleta.beta',
  });
  assert.equal(config.apiBaseUrl, 'https://beta.example.test/api/v1');
  assert.equal(config.storagePrefix, 'atleta.beta');
  assert.equal(config.environmentName, 'beta');
  assert.equal(config.uploadsEnabled, false);
});

test('hosted environments reject HTTP before producing a deployable bundle', () => {
  for (const environmentName of ['beta', 'staging', 'production']) {
    assert.throws(() => generate({
      ATLETA_ENV_NAME: environmentName, ATLETA_API_BASE_URL: 'http://api.example.test/api/v1', ATLETA_STORAGE_PREFIX: 'atleta.test',
    }), /Hosted environments require HTTPS/);
  }
});

test('invalid URL, embedded credentials, query and fragment fail without leaking credential values', () => {
  for (const url of ['https://', 'https://fake-user:fake-secret@api.example.test/api/v1',
    'https://api.example.test/api/v1?x=1', 'https://api.example.test/api/v1#fragment']) {
    assert.throws(() => generate({ ATLETA_API_BASE_URL: url }), error => {
      assert.doesNotMatch(String(error), /fake-secret/);
      return true;
    });
  }
});

test('explicit development API retains local HTTP support', () => {
  const config = generate({
    ATLETA_ENV_NAME: 'development', ATLETA_API_BASE_URL: 'http://localhost:8080/api/v1',
  }, 'development');
  assert.equal(config.apiBaseUrl, 'http://localhost:8080/api/v1');
});

test('unknown ATLETA variables fail without leaking their values', () => {
  assert.throws(() => generate({ ATLETA_PRIVATE_SECRET: 'do-not-print-this' }), error => {
    assert.match(String(error), /Only public frontend variables are allowed/);
    assert.doesNotMatch(String(error), /do-not-print-this/);
    return true;
  });
});

test('beta and staging cannot fall back to the production endpoint or another session namespace', () => {
  for (const environmentName of ['beta', 'staging']) {
    assert.throws(() => generate({ ATLETA_ENV_NAME: environmentName }), /require an explicit/);
    assert.throws(() => generate({ ATLETA_ENV_NAME: environmentName, ATLETA_API_BASE_URL: 'https://api.example.test/api/v1' }), /require an explicit/);
  }
});
