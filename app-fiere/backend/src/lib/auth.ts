/** Utente ricavato dal token Microsoft Entra ID, già verificato dall'autorizzatore JWT di API Gateway. */
export interface Caller {
  email: string;
  name: string;
  isAdmin: boolean;
}

export const ADMIN_ROLE = 'Admin';

/** API Gateway passa le liste dei claim come stringa "[a b]": le normalizza in array. */
export function parseListClaim(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== 'string' || !v) return [];
  const s = v.trim();
  if (s.startsWith('[') && s.endsWith(']')) return s.slice(1, -1).split(/[\s,]+/).filter(Boolean);
  return [s];
}

export function callerFromClaims(claims: Record<string, unknown> | undefined): Caller | undefined {
  if (!claims) return undefined;
  const email = String(claims.preferred_username ?? claims.upn ?? claims.email ?? '').toLowerCase();
  if (!email) return undefined;
  const roles = parseListClaim(claims.roles);
  return { email, name: String(claims.name ?? email), isAdmin: roles.includes(ADMIN_ROLE) };
}
