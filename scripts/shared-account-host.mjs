import { existsSync } from 'node:fs';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const motionRoot = fileURLToPath(new URL('../', import.meta.url));
const hostname = '127.0.0.1';
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

export function resolveSharedPlatform(checkout) {
  if (checkout) return resolve(checkout);
  const sibling = resolve(motionRoot, '../3d-platform');
  const acrossWorktrees = resolve(motionRoot, '../../3d-platform');
  return [sibling, acrossWorktrees].find(path => existsSync(join(path, 'server/app.ts'))) ?? sibling;
}

async function checkCheckout(hostRoot) {
  try {
    await access(join(hostRoot, 'server/app.ts'));
    await access(join(hostRoot, 'server/testing/pgliteDatabase.ts'));
  } catch {
    throw new Error('Expected a compatible 3d-platform checkout at ' + hostRoot
      + '. Pass its path to npm run demo or set MOTION_SHARED_PLATFORM for the browser check.');
  }
  const require = createRequire(join(hostRoot, 'package.json'));
  for (const dependency of ['@electric-sql/pglite', '@fastify/cookie', '@fastify/rate-limit', 'fastify', 'nodemailer']) {
    try {
      require.resolve(dependency);
    } catch {
      throw new Error('Missing ' + dependency + ' in ' + hostRoot + '. Run npm ci in that checkout.');
    }
  }
  return require;
}

function mountFrontend(app, outputs, buildDirectory) {
  const files = new Set(outputs.flatMap(output => output.output).map(file => file.fileName));
  if (!files.has('index.html')) throw new Error('The Motion build did not emit index.html.');

  async function serve(name, reply) {
    if (!files.has(name)) return reply.callNotFound();
    reply.header('Cache-Control', 'no-store');
    return reply.type(contentTypes[extname(name)] ?? 'application/octet-stream')
      .send(await readFile(join(buildDirectory, name)));
  }

  app.get('/motion', (request, reply) => reply.redirect('/motion/' + request.url.slice('/motion'.length), 308));
  app.get('/motion/', (_request, reply) => serve('index.html', reply));
  for (const name of ['sw.js', 'precache.json', ...[...files].filter(name => name.endsWith('.html'))]) {
    app.get('/motion/' + name, (_request, reply) => serve(name, reply));
  }
  app.get('/motion/assets/*', (request, reply) => serve('assets/' + request.params['*'], reply));
}

export async function prepareSharedMotion(hostRoot, { authProviders = '' } = {}) {
  const requireHost = await checkCheckout(hostRoot);
  const { build, createServer } = await import('vite').catch(error => {
    if (error.code === 'ERR_MODULE_NOT_FOUND') throw new Error('Run npm ci in the Motion checkout at ' + motionRoot + '.');
    throw error;
  });

  const buildDirectory = await mkdtemp(join(tmpdir(), 'motion-account-'));
  let runtime;
  async function close() {
    try {
      await runtime?.close();
    } finally {
      await rm(buildDirectory, { recursive: true, force: true });
    }
  }
  try {
    const buildResult = await build({
      root: motionRoot,
      configLoader: 'runner',
      envFile: false,
      define: {
        'import.meta.env.VITE_MOTION_CLOUD': JSON.stringify('true'),
        'import.meta.env.VITE_MOTION_AUTH_PROVIDERS': JSON.stringify(authProviders),
      },
      build: { outDir: buildDirectory, emptyOutDir: false },
    });
    const outputs = Array.isArray(buildResult) ? buildResult : [buildResult];
    runtime = await createServer({
      root: motionRoot, configFile: false, appType: 'custom', envFile: false,
      server: { middlewareMode: true, ws: false, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    const loadHost = path => runtime.ssrLoadModule('/@fs' + join(hostRoot, 'server', path));
    const [{ createApp }, { loadConfig }, { PgliteDatabase }, { migrate }, { findByEmail }, session, { motionRoutes }] =
      await Promise.all([
        loadHost('app.ts'),
        loadHost('config.ts'),
        loadHost('testing/pgliteDatabase.ts'),
        loadHost('db/migrate.ts'),
        loadHost('auth/accounts.ts'),
        loadHost('auth/session.ts'),
        runtime.ssrLoadModule('/server/index.ts'),
      ]);
    const { PGlite, types } = requireHost('@electric-sql/pglite');

    async function createHost({ port, dataDir, mailer, oauthProviders, configure }) {
      const hostAddress = hostname + ':' + port;
      const origin = 'http://' + hostAddress;
      const db = dataDir
        ? new PgliteDatabase(await PGlite.create({ dataDir, parsers: { [types.INT8]: Number } }))
        : await PgliteDatabase.createInMemory();
      let app;
      async function stop() {
        try {
          await app?.close();
        } finally {
          await db.close();
        }
      }
      try {
        await migrate(db);
        if (!dataDir) {
          const { setOAuthProviders } = await loadHost('auth/oauthProviders.ts');
          setOAuthProviders(oauthProviders ?? { get: () => null });
        }
        const config = loadConfig({
          NODE_ENV: dataDir ? 'development' : 'test', HOST: hostname, PORT: String(port),
          LOG_LEVEL: 'silent', PUBLIC_ORIGIN: origin, DATABASE_URL: 'postgres://pglite/motion-local',
        });
        app = await createApp({ db, config, logger: false, mailer });
        app.addHook('onRequest', (request, reply, done) => {
          if (request.headers.host !== hostAddress) return reply.code(421).send();
          done();
        });
        await app.register(motionRoutes, {
          prefix: '/motion/api',
          db, publicOrigin: origin,
          requireStorageSession: request => session.requireStorageSession(db, request),
          logout: {
            cookieName: session.SESSION_COOKIE,
            destroySession: (request, reply) => session.destroySession(db, request, reply),
          },
        });
        mountFrontend(app, outputs, buildDirectory);
        configure?.(app);
        await app.ready();
        return {
          app, db, origin, hostAddress, stop,
          listen: () => app.listen({ host: hostname, port }),
        };
      } catch (error) {
        await stop();
        throw error;
      }
    }
    return { createHost, close, runtime, findByEmail, session };
  } catch (error) {
    await close();
    throw error;
  }
}
