import { randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const sampleIds = ['cyclist-pursuit', 'tank-valves'];

async function statIfPresent(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function saveFixture(file, fixture) {
  const temp = file + '.' + randomUUID();
  try {
    await writeFile(temp, JSON.stringify(fixture) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

export async function openDemoState(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const storage = await lstat(directory);
  if (!storage.isDirectory() || (storage.mode & 0o077) !== 0) {
    throw new Error('Use an owner-only directory for demo data at ' + directory + '.');
  }

  const lockFile = join(directory, 'running.lock');
  const lock = await open(lockFile, 'wx', 0o600).catch(error => {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('The demo data is locked at ' + lockFile + '. Stop its launcher before restarting.');
  });
  async function close() {
    await lock.close();
    await rm(lockFile);
  }

  try {
    await lock.writeFile(String(process.pid) + '\n');
    const file = join(directory, 'fixture.json');
    const existing = await statIfPresent(file);
    let fixture;
    if (existing) {
      if (!existing.isFile() || (existing.mode & 0o077) !== 0) {
        throw new Error('The demo fixture must be an owner-only file at ' + file + '.');
      }
      fixture = JSON.parse(await readFile(file, 'utf8'));
      if (fixture?.version !== 1 || typeof fixture.password !== 'string'
        || sampleIds.some(id => typeof fixture.samples?.[id]?.requestId !== 'string')) {
        throw new Error('The demo fixture could not be read at ' + file + '.');
      }
    } else {
      if ((await readdir(directory)).some(name => name !== 'running.lock')) {
        throw new Error('Use an empty or existing Motion demo directory at ' + directory + '.');
      }
      fixture = {
        version: 1,
        password: 'Motion-' + randomBytes(12).toString('base64url') + '-local',
        samples: Object.fromEntries(sampleIds.map(id => [id, { requestId: randomUUID() }])),
      };
      await saveFixture(file, fixture);
    }

    const dataDir = join(directory, 'postgres');
    const database = await statIfPresent(dataDir);
    if ((database && !database.isDirectory()) || (!database && sampleIds.some(id => fixture.samples[id].token))) {
      throw new Error('The Motion demo database could not be opened at ' + dataDir + '.');
    }
    return { fixture, dataDir, save: () => saveFixture(file, fixture), close };
  } catch (error) {
    await close();
    throw error;
  }
}
