import { createHash, randomBytes } from 'node:crypto'
import { expect, test as base, type BrowserContext } from '@playwright/test'
import {
  prepareSharedMotion,
  resolveSharedPlatform,
  type LocalLetter,
  type LocalMotionHost,
} from '../../scripts/shared-account-host.mjs'

export const oauthTeacher = 'provider-teacher@motion.example.test'

function e2ePort(): number {
  const port = Number(process.env.MOTION_ACCOUNT_JOURNEY_PORT ?? 4286)
  if (!Number.isInteger(port) || port < 1024 || port > 65_535 || port === 4180) {
    throw new Error('Set MOTION_ACCOUNT_JOURNEY_PORT to an unused local test port other than 4180.')
  }
  return port
}

const fakeConsentPath = '/__test-oauth-consent'
type ConsentResult = { code: 'approved' | 'refused' } | { error: 'access_denied' }

type MailAction = 'confirm' | 'reset'
type LocalHostFixture = Pick<LocalMotionHost, 'origin'> & {
  takeLink(mailbox: string, pathname: string, action: MailAction, subject: RegExp): URL
  expireLink(link: URL, action: MailAction): Promise<void>
  configureConsent(result: ConsentResult): void
  keepRequestsLocal(context: BrowserContext): Promise<void>
}
type SharedMotion = Awaited<ReturnType<typeof prepareSharedMotion>>

export const test = base.extend<{
  motionHost: LocalHostFixture
  fakeGoogle: boolean
}, { sharedMotion: SharedMotion }>({
  fakeGoogle: [false, { option: true }],

  sharedMotion: [async ({}, use) => {
    const local = await prepareSharedMotion(resolveSharedPlatform(process.env.MOTION_SHARED_PLATFORM), {
      authProviders: 'google',
    })
    try {
      await use(local)
    } finally {
      await local.close()
    }
  }, { scope: 'worker', timeout: 90_000 }],

  motionHost: async ({ sharedMotion, fakeGoogle, context }, use) => {
    const letters: LocalLetter[] = []
    const port = e2ePort()
    let consentResult: ConsentResult = { code: 'approved' }
    const host = await sharedMotion.createHost({
      port,
      mailer: {
        async send(letter) {
          if (letter.to.endsWith('.test')) letters.push(letter)
        },
      },
      configure(app) {
        if (!fakeGoogle) return
        app.get<{ Querystring: { state?: string; redirect_uri?: string } }>(fakeConsentPath, (request, reply) => {
          const { state, redirect_uri: redirectUri } = request.query
          const origin = 'http://127.0.0.1:' + port
          const callback = new URL('/api/auth/google/callback', origin)
          if (!state || redirectUri !== callback.href) return reply.code(400).send()
          callback.search = new URLSearchParams({ state, ...consentResult }).toString()
          return reply.redirect(callback.href, 302)
        })
      },
      oauthProviders: {
        get(name) {
          if (!fakeGoogle || name !== 'google') return null
          return {
            name,
            authorizationUrl({ state, codeChallenge, redirectUri }) {
              const params = new URLSearchParams({ state, code_challenge: codeChallenge, redirect_uri: redirectUri })
              const consent = new URL(fakeConsentPath, redirectUri)
              consent.search = params.toString()
              return consent.href
            },
            async fetchProfile({ code, codeVerifier }) {
              if (code !== 'approved' || !codeVerifier) throw new Error('The test provider refused the exchange.')
              return { providerUserId: 'local-motion-teacher', email: oauthTeacher, emailVerified: true }
            },
          }
        },
      },
    })

    async function keepRequestsLocal(browserContext: BrowserContext) {
      await browserContext.route(url => url.origin !== host.origin, route => route.abort())
    }

    try {
      await host.listen()
      const features = await fetch(host.origin + '/api/auth/capabilities')
      if (!features.ok || !(await features.json()).emailReturnSubjects?.includes('motion')) {
        throw new Error('Use a 3d-platform checkout with the Motion email-return capability.')
      }
      await keepRequestsLocal(context)
      await use({
        origin: host.origin,
        takeLink(mailbox, pathname, action, subject) {
          const index = letters.findIndex(letter => letter.to === mailbox)
          if (index < 0) throw new Error('The local mailer did not receive the expected letter.')
          const [letter] = letters.splice(index, 1)
          expect(letter.subject).toMatch(subject)
          const link = letter.text.split(/\s+/).find(word => word.startsWith(host.origin + '/'))
          if (!link) throw new Error('The captured letter has no same-origin link.')
          const url = new URL(link)
          expect(url.pathname).toBe(pathname)
          expect(/^[\w-]{43}$/.test(new URLSearchParams(url.hash.slice(1)).get(action) ?? '')).toBe(true)
          return url
        },
        async expireLink(link, action) {
          const token = new URLSearchParams(link.hash.slice(1)).get(action)
          if (!token) throw new Error('The captured link has no email token.')
          const hash = createHash('sha256').update(token).digest()
          // Age only this issued token and let the shared route enforce its real expiry rule.
          const result = await host.db.query(
            `update email_tokens set expires_at = now() - interval '1 second' where token_hash = $1`, [hash],
          )
          expect(result.rowCount).toBe(1)
        },
        configureConsent(result) { consentResult = result },
        keepRequestsLocal,
      })
    } finally {
      letters.length = 0
      try {
        await context.close()
      } finally {
        await host.stop()
      }
    }
  },
})

export function makeTestPassword() {
  return 'Motion-' + randomBytes(16).toString('base64url')
}
