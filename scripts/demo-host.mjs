import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { openDemoState } from './demo-state.mjs';

const [, , hostRoot, dataDirectory] = process.argv;
const motionRoot = process.cwd();
const hostname = '127.0.0.1';
const port = 4180;
const hostAddress = hostname + ':' + port;
const origin = 'http://' + hostAddress;
const teacher = 'teacher@motion.example.test';
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

async function checkCheckout() {
  try {
    await access(join(hostRoot, 'server/app.ts'));
    await access(join(hostRoot, 'server/testing/pgliteDatabase.ts'));
  } catch {
    throw new Error('Expected a compatible 3d-platform checkout at ' + hostRoot + '. Pass its path to npm run demo.');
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
  app.get('/motion/assets/*', (request, reply) => serve('assets/' + request.params['*'], reply));
}

function responseCookie(response, key) {
  return [response.headers['set-cookie']].flat()
    .find(value => value?.startsWith(key + '='))
    ?.split(';')[0];
}

function expectStatus(response, status, action) {
  if (response.statusCode !== status) throw new Error(action + ' returned ' + response.statusCode + '.');
}

async function registerTeacher(app, letters, headers, cookieName, password) {
  const register = await app.inject({
    method: 'POST', url: '/api/auth/register', headers, payload: { email: teacher, password },
  });
  expectStatus(register, 204, 'Registering the demo teacher');
  const binding = responseCookie(register, 'register_binding');
  const link = letters.find(letter => letter.to === teacher)?.text.split(/\s+/)
    .find(word => word.startsWith(origin + '/'));
  const token = link && new URLSearchParams(new URL(link).hash.slice(1)).get('confirm');
  if (!binding || !token) throw new Error('The shared registration route did not issue a local confirmation.');

  const confirm = await app.inject({
    method: 'POST', url: '/api/auth/confirm',
    headers: { ...headers, cookie: binding }, payload: { token },
  });
  expectStatus(confirm, 204, 'Confirming the demo teacher');
  const cookie = responseCookie(confirm, cookieName);
  if (!cookie) throw new Error('The shared confirmation route did not issue a session.');
  return cookie;
}

async function loginTeacher(app, headers, cookieName, password) {
  const login = await app.inject({
    method: 'POST', url: '/api/auth/login', headers, payload: { email: teacher, password },
  });
  expectStatus(login, 204, 'Signing in the demo teacher for the initial publications');
  const cookie = responseCookie(login, cookieName);
  if (!cookie) throw new Error('The shared sign-in route did not issue a session.');
  return cookie;
}

async function seedPublicTasks(app, runtime, headers, state) {
  const [{ catalog }, { createTaskSnapshot }] = await Promise.all([
    runtime.ssrLoadModule('/src/content/catalog.ts'),
    runtime.ssrLoadModule('/src/sharing/snapshot.ts'),
  ]);
  const signedIn = await app.inject({ url: '/api/auth/me', headers });
  expectStatus(signedIn, 200, 'Reading the demo teacher account');
  const accountHeaders = { ...headers, 'x-expected-account': signedIn.json().uid };
  for (const [lessonId, sample] of Object.entries(state.fixture.samples)) {
    if (sample.token) continue;
    const lesson = catalog.find(item => item.id === lessonId);
    if (!lesson) throw new Error('Missing demo lesson ' + lessonId + '.');
    const publication = await app.inject({
      method: 'POST', url: '/motion/api/publications', headers: accountHeaders,
      payload: { requestId: sample.requestId, snapshot: createTaskSnapshot({ version: 2, lesson, notes: [] }) },
    });
    expectStatus(publication, 200, 'Publishing demo lesson ' + lessonId);
    const { token } = publication.json();
    if (typeof token !== 'string' || !token) throw new Error('The demo publication did not return a link.');
    sample.token = token;
    await state.save();
  }
}

async function start(stopping) {
  const requireHost = await checkCheckout();
  const { build, createServer } = await import('vite').catch(error => {
    if (error.code === 'ERR_MODULE_NOT_FOUND') throw new Error('Run npm ci in the Motion checkout at ' + motionRoot + '.');
    throw error;
  });

  const buildDirectory = await mkdtemp(join(tmpdir(), 'motion-account-demo-'));
  let runtime;
  let app;
  let db;
  let state;
  try {
    state = await openDemoState(dataDirectory);
    const buildResult = await build({
      root: motionRoot,
      configLoader: 'runner',
      envFile: false,
      define: {
        'import.meta.env.VITE_MOTION_CLOUD': JSON.stringify('true'),
        'import.meta.env.VITE_MOTION_AUTH_PROVIDERS': JSON.stringify(''),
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
    db = new PgliteDatabase(await PGlite.create({ dataDir: state.dataDir, parsers: { [types.INT8]: Number } }));
    await migrate(db);
    const config = loadConfig({
      NODE_ENV: 'development', HOST: hostname, PORT: String(port),
      LOG_LEVEL: 'silent', PUBLIC_ORIGIN: origin, DATABASE_URL: 'postgres://pglite/motion-demo',
    });
    const letters = [];
    let captureConfirmation = true;
    const mailer = {
      async send(letter) {
        if (captureConfirmation && letter.to === teacher) letters.push(letter);
      },
    };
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

    await app.ready();
    const headers = { host: hostAddress, origin };
    const existingTeacher = await findByEmail(db, teacher);
    const needsSamples = app.hasRoute({ method: 'POST', url: '/motion/api/publications' })
      && Object.values(state.fixture.samples).some(sample => !sample.token);
    let seedCookie;
    if (!existingTeacher?.emailVerified) {
      seedCookie = await registerTeacher(app, letters, headers, session.SESSION_COOKIE, state.fixture.password);
    } else if (needsSamples) {
      seedCookie = await loginTeacher(app, headers, session.SESSION_COOKIE, state.fixture.password);
    }
    captureConfirmation = false;
    letters.length = 0;
    if (seedCookie) {
      const seedHeaders = { ...headers, cookie: seedCookie };
      if (needsSamples) await seedPublicTasks(app, runtime, seedHeaders, state);
      const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: seedHeaders });
      expectStatus(logout, 204, 'Signing out the initial fixture session');
    }

    await app.listen({ host: hostname, port });
    console.log('\nMotion account demo at ' + origin + '/motion/');
    console.log('Demo teacher: ' + teacher);
    console.log('Demo password: ' + state.fixture.password);
    for (const { token } of Object.values(state.fixture.samples)) {
      if (token) console.log('Public example: ' + origin + '/motion/?task=' + encodeURIComponent(token));
    }
    console.log('Demo data: ' + dataDirectory);
    console.log('Press Ctrl+C to stop.');
    await stopping;
  } finally {
    try {
      await app?.close();
    } finally {
      try {
        await db?.close();
      } finally {
        try {
          await runtime?.close();
        } finally {
          try {
            await state?.close();
          } finally {
            await rm(buildDirectory, { recursive: true, force: true });
          }
        }
      }
    }
  }
}

let stop;
const stopping = new Promise(resolve => { stop = resolve; });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
try {
  await start(stopping);
} catch (error) {
  const message = error.code === 'EADDRINUSE'
    ? 'The demo port ' + port + ' is already in use. Stop the existing demo and try again.'
    : error.message;
  console.error('Motion demo: ' + message);
  process.exitCode = 1;
} finally {
  process.removeListener('SIGINT', stop);
  process.removeListener('SIGTERM', stop);
}
