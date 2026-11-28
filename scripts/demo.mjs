import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const usage = 'Usage: npm run demo -- [--data-dir path] [path/to/3d-platform]';
const motionRoot = fileURLToPath(new URL('../', import.meta.url));

function start() {
  const { positionals, values } = parseArgs({
    options: { help: { type: 'boolean' }, 'data-dir': { type: 'string' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (positionals.length > 1) throw new Error(usage);

  const sibling = resolve(motionRoot, '../3d-platform');
  const acrossWorktrees = resolve(motionRoot, '../../3d-platform');
  const hostRoot = positionals[0]
    ? resolve(positionals[0])
    : [sibling, acrossWorktrees].find(path => existsSync(resolve(path, 'server/app.ts'))) ?? sibling;
  const dataDirectory = values['data-dir']
    ? resolve(values['data-dir'])
    : resolve(motionRoot, '.motion-demo');
  const worker = fileURLToPath(new URL('./demo-host.mjs', import.meta.url));

  // The worker inherits no provider, mail, database, or Vite environment variables.
  const child = spawn(process.execPath, [worker, hostRoot, dataDirectory], {
    cwd: motionRoot,
    stdio: 'inherit',
    env: {},
  });
  const interrupt = () => child.kill('SIGINT');
  const terminate = () => child.kill('SIGTERM');
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  child.once('error', error => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.once('close', code => {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
    process.exitCode = code ?? 1;
  });
}

try {
  start();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
