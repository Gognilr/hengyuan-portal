import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { candidateTTL } from './config-contract'

export { candidateTTL }

// The opaque id contains the regeneration instructions, not a site/page snapshot.
// No candidate or prompt goes in the request log; only the application hash does.
export type Ticket = {
  actor: string
  // Older sealed ids have no revision and are refused at adoption.
  activeRevision?: number
  issued: number
  base: number
  path: string
  digest: string
  intent:
    | { mode: 'create' | 'reference'; target: Record<string, unknown>; sourceKey: string | null;
        sample: boolean; choice: number }
    | { mode: 'revise' | 'translate'; siteId: string; pageId: string; siteRevision: number;
        undoRequestId: string | null }
}

const derive = (secret: string) => createHmac('sha256', secret)
  .update('portal/assist/v1/ticket').digest()

export function issueTicket(secret: string, ticket: Ticket) {
  if (!secret) throw new Error('Missing candidate signing secret')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', derive(secret), iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(ticket), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')
}

export function openTicket(secret: string, token: unknown, actor: string, now: number): Ticket | 'expired' | 'invalid' {
  if (!secret || !actor || typeof token !== 'string' || token.length < 40 || token.length > 8192 ||
      !/^[a-zA-Z0-9_-]+$/.test(token)) return 'invalid'
  const raw = Buffer.from(token, 'base64url')
  if (raw.toString('base64url') !== token) return 'invalid'
  try {
    const cipher = createDecipheriv('aes-256-gcm', derive(secret), raw.subarray(0, 12))
    cipher.setAuthTag(raw.subarray(12, 28))
    const value: Ticket = JSON.parse(Buffer.concat([
      cipher.update(raw.subarray(28)), cipher.final(),
    ]).toString('utf8'))
    if (value.actor !== actor) return 'invalid'
    if (!Number.isSafeInteger(now) || !Number.isSafeInteger(value.issued) ||
        now < value.issued || now - value.issued >= candidateTTL) return 'expired'
    return value
  } catch {
    return 'invalid'
  }
}
