/** Read-only proof that selected published beta assets equal a local production build. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const betaOrigin = 'https://atleta-beta.pages.dev';
const assetPath = /^(?:index\.html|(?:main|polyfills|styles|chunk)-[A-Z0-9]+\.(?:js|css)|assets\/app-config\.json)$/;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function referencedAssets(index) {
  return [...new Set(['index.html', 'assets/app-config.json',
    ...Array.from(index.matchAll(/(?:href|src)=["']((?:main|polyfills|styles|chunk)-[A-Z0-9]+\.(?:js|css))["']/g), match => match[1])])];
}

export async function verifyBetaWeb(buildDir, extra = [], request = fetch) {
  const index = await readFile(path.join(buildDir, 'index.html'), 'utf8');
  const names = [...new Set([...referencedAssets(index), ...extra])];
  if (!names.some(name => name.startsWith('main-'))) throw new Error('No hashed main bundle in build index. Use the production build.');
  if (names.some(name => !assetPath.test(name))) throw new Error('Invalid verification asset path.');
  const results = [];
  for (const file of names) {
    const local = await readFile(path.join(buildDir, file));
    try {
      const response = await request(new URL(file === 'index.html' ? '/' : file, betaOrigin + '/'), {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const actual = Buffer.from(await response.arrayBuffer());
      const expectedSha256 = sha256(local); const actualSha256 = sha256(actual);
      results.push({ file, expectedSha256, actualSha256, match: expectedSha256 === actualSha256 });
    } catch (error) {
      results.push({ file, match: false, error: error.message });
    }
  }
  return { origin: betaOrigin, checkedAt: new Date().toISOString(), match: results.every(result => result.match), results };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [buildDir = 'www', ...extra] = process.argv.slice(2);
  try {
    const report = await verifyBetaWeb(buildDir, extra);
    console.log(JSON.stringify(report, null, 2));
    if (!report.match) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
