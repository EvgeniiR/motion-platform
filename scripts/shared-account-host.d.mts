import type { FastifyInstance } from 'fastify'
import type { MotionDatabase } from '../server/database'

export interface LocalLetter {
  readonly to: string
  readonly subject: string
  readonly text: string
}

interface LocalOAuthProvider {
  readonly name: string
  authorizationUrl(challenge: { state: string; codeChallenge: string; redirectUri: string }): string
  fetchProfile(exchange: { code: string; codeVerifier: string; redirectUri: string }): Promise<{
    providerUserId: string
    email: string
    emailVerified: boolean
  }>
}

export interface LocalMotionHost {
  origin: string
  db: MotionDatabase
  listen(): Promise<string>
  stop(): Promise<void>
}

export function resolveSharedPlatform(checkout?: string): string

export function prepareSharedMotion(hostRoot: string, options?: { authProviders: string }): Promise<{
  close(): Promise<void>
  createHost(options: {
    port: number
    dataDir?: string
    mailer: { send(letter: LocalLetter): Promise<void> }
    configure?: (app: FastifyInstance) => void
    oauthProviders?: { get(name: string): LocalOAuthProvider | null }
  }): Promise<LocalMotionHost>
}>
