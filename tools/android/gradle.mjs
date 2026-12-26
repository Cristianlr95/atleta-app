import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const androidDir = fileURLToPath(new URL('../../android/', import.meta.url));
const args = process.argv.slice(2);

// Run only named Gradle tasks, without shell interpolation of arbitrary switches.
// This also works when the checked-in Unix wrapper has no executable mode.
if (args.length === 0 || args.some(arg => !/^[a-zA-Z0-9_:.-]+$/.test(arg))) {
  console.error('Specify one or more Gradle task names, e.g. assembleDebug.');
  process.exit(2);
}
const command = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
const commandArgs = process.platform === 'win32'
  ? ['/d', '/s', '/c', 'gradlew.bat', ...args]
  : ['./gradlew', ...args];
const result = spawnSync(command, commandArgs, { cwd: androidDir, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
