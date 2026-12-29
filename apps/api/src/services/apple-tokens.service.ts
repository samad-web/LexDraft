import { db } from '../db/client';
import { env } from '../env';
import { logger } from '../logger';
import { exchangeAppleCode, revokeAppleToken, siwaEnabled, type RevokeOutcome } from '../lib/apple-siwa';
import { decryptField, encryptField } from '../lib/field-crypto';

// The Apple refresh token kept per user (users.apple_refresh_token, migration
// 0157) so account deletion can revoke it (App Store 5.1.1(v); lib/apple-siwa.ts).
// Stored encrypted (field-crypto v1:) when FIELD_ENCRYPTION_KEY is set.
// Everything here is best-effort: it never throws and never blocks a sign-in
// or a deletion.

const seal = (token: string): string => (env.fieldEncryptionKey ? encryptField(token) : token);

export const appleTokens = {
  /** After a successful Apple sign-in / link: swap the app's authorization
   *  code for a refresh token and keep it. No-op without a code or a key. */
  async remember(userId: string, authorizationCode: string | null | undefined, appleSub: string): Promise<boolean> {
    if (!authorizationCode || !siwaEnabled()) return false;
    const sql = db();
    if (!sql) return false;
    try {
      const refresh = await exchangeAppleCode(authorizationCode, appleSub);
      if (!refresh) return false;
      await sql`update users set apple_refresh_token = ${seal(refresh)} where id = ${userId}::uuid and apple_sub = ${appleSub}`;
      return true;
    } catch (err) {
      logger.warn({ err }, 'apple-tokens: could not keep the Apple refresh token');
      return false;
    }
  },

  /** Account deletion: revoke the user's Apple token at Apple and forget it.
   *  A token Apple already treats as dead is forgotten too; a failed call
   *  keeps it so the purge job can try again. */
  async revokeForUser(userId: string): Promise<RevokeOutcome | 'none'> {
    const sql = db();
    if (!sql) return 'none';
    try {
      const [row] = await sql<{ apple_refresh_token: string | null }[]>`
        select apple_refresh_token from users where id = ${userId}::uuid
      `;
      const stored = row?.apple_refresh_token ?? null;
      if (!stored) return 'none';
      const token = decryptField(stored);
      if (!token) return 'none';
      const outcome = await revokeAppleToken(token);
      if (outcome === 'revoked' || outcome === 'already_invalid') {
        await sql`update users set apple_refresh_token = null where id = ${userId}::uuid`;
      }
      logger.info({ userId, outcome }, 'apple-tokens: revoke on account deletion');
      return outcome;
    } catch (err) {
      logger.warn({ err, userId }, 'apple-tokens: revoke on account deletion failed');
      return 'failed';
    }
  },
};
