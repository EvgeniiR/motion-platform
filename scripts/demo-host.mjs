import { openDemoState } from './demo-state.mjs';
import { prepareSharedMotion } from './shared-account-host.mjs';

const [, , hostRoot, dataDirectory] = process.argv;
const port = 4180;
const teacher = 'teacher@motion.example.test';

function responseCookie(response, key) {
  return [response.headers['set-cookie']].flat()
    .find(value => value?.startsWith(key + '='))
    ?.split(';')[0];
}

function expectStatus(response, status, action) {
  if (response.statusCode !== status) throw new Error(action + ' returned ' + response.statusCode + '.');
}

async function registerTeacher(app, letters, headers, cookieName, password, origin) {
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
  let local;
  let state;
  let host;
  try {
    local = await prepareSharedMotion(hostRoot);
    state = await openDemoState(dataDirectory);
    const { runtime, findByEmail, session } = local;
    const letters = [];
    const mailer = {
      async send(letter) {
        if (letter.to === teacher) letters.push(letter);
      },
    };
    host = await local.createHost({ port, dataDir: state.dataDir, mailer });
    const { app, db, origin, hostAddress } = host;
    const headers = { host: hostAddress, origin };
    const existingTeacher = await findByEmail(db, teacher);
    const needsSamples = app.hasRoute({ method: 'POST', url: '/motion/api/publications' })
      && Object.values(state.fixture.samples).some(sample => !sample.token);
    let seedCookie;
    if (!existingTeacher?.emailVerified) {
      seedCookie = await registerTeacher(app, letters, headers, session.SESSION_COOKIE, state.fixture.password, origin);
    } else if (needsSamples) {
      seedCookie = await loginTeacher(app, headers, session.SESSION_COOKIE, state.fixture.password);
    }
    // The demo can receive the seed confirmation. Its public listener has no mailbox delivery.
    app.mailer = null;
    letters.length = 0;
    if (seedCookie) {
      const seedHeaders = { ...headers, cookie: seedCookie };
      if (needsSamples) await seedPublicTasks(app, runtime, seedHeaders, state);
      const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: seedHeaders });
      expectStatus(logout, 204, 'Signing out the initial fixture session');
    }

    await host.listen();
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
      await host?.stop();
    } finally {
      try {
        await local?.close();
      } finally {
        await state?.close();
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
