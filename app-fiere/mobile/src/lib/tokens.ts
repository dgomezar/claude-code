import { refreshAsync, type DiscoveryDocument } from 'expo-auth-session';
import { env } from './env';
import { secure } from './storage';

const TOKEN_KEY = 'appfiere.tokens';

export const discovery: DiscoveryDocument = {
  authorizationEndpoint: `https://login.microsoftonline.com/${env.tenantId}/oauth2/v2.0/authorize`,
  tokenEndpoint: `https://login.microsoftonline.com/${env.tenantId}/oauth2/v2.0/token`,
  endSessionEndpoint: `https://login.microsoftonline.com/${env.tenantId}/oauth2/v2.0/logout`,
};

/** Permessi chiesti a Microsoft: identità dell'utente + accesso all'API dell'app (esposta nella registrazione Entra). */
export const scopes = ['openid', 'profile', 'email', 'offline_access', `api://${env.clientId}/access_as_user`];

export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  /** Scadenza in millisecondi epoch. */
  expiresAt: number;
}

/** Errori che significano "bisogna rifare il login" (non semplici problemi di rete). */
export class AuthExpiredError extends Error {}

let memo: Tokens | null | undefined;
let refreshing: Promise<string> | null = null;

export async function saveTokens(t: Tokens | null) {
  memo = t;
  if (t) await secure.set(TOKEN_KEY, JSON.stringify(t));
  else await secure.remove(TOKEN_KEY);
}

async function loadTokens(): Promise<Tokens | null> {
  if (memo !== undefined) return memo;
  const raw = await secure.get(TOKEN_KEY);
  memo = raw ? (JSON.parse(raw) as Tokens) : null;
  return memo;
}

/** Restituisce un token valido, rinnovandolo con il refresh token se sta per scadere. */
export async function getAccessToken(): Promise<string> {
  const t = await loadTokens();
  if (!t) throw new AuthExpiredError('no_tokens');
  if (t.expiresAt - Date.now() > 2 * 60_000) return t.accessToken;
  if (!t.refreshToken) throw new AuthExpiredError('expired');
  refreshing ??= (async () => {
    try {
      const r = await refreshAsync({ clientId: env.clientId, refreshToken: t.refreshToken!, scopes }, discovery);
      const next: Tokens = {
        accessToken: r.accessToken,
        refreshToken: r.refreshToken ?? t.refreshToken,
        expiresAt: Date.now() + (r.expiresIn ?? 3600) * 1000,
      };
      await saveTokens(next);
      return next.accessToken;
    } catch (e: any) {
      // invalid_grant = refresh token revocato/scaduto (es. utente disattivato in Microsoft 365).
      if (String(e?.code ?? e?.message ?? '').includes('invalid_grant')) throw new AuthExpiredError('invalid_grant');
      throw e;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}
