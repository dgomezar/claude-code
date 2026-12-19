import type { Me } from '@app-fiere/shared';
import { exchangeCodeAsync, makeRedirectUri, Prompt, useAuthRequest } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';
import { env, isConfigured } from './env';
import { kv } from './storage';
import { discovery, saveTokens, scopes } from './tokens';

// Sul web chiude il popup di login Microsoft e restituisce il risultato alla finestra principale.
WebBrowser.maybeCompleteAuthSession();

export interface Session extends Me {
  demo?: boolean;
}

interface AuthState {
  ready: boolean;
  session: Session | null;
  busy: boolean;
  error: string | null;
  signIn(): Promise<void>;
  signInDemo(): Promise<void>;
  signOut(): Promise<void>;
  /** Aggiorna i dati dell'utente (es. ruolo admin cambiato in Microsoft 365). */
  updateSession(me: Me): Promise<void>;
}

const SESSION_KEY = 'session';
const AuthContext = createContext<AuthState | null>(null);

export const redirectUri = makeRedirectUri({ scheme: 'appfiere', path: 'auth' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [request, , promptAsync] = useAuthRequest(
    { clientId: env.clientId, scopes, redirectUri, usePKCE: true, prompt: Prompt.SelectAccount },
    isConfigured ? discovery : null,
  );

  // La sessione è salvata sul telefono: l'app si apre anche senza rete (in fiera capita spesso).
  useEffect(() => {
    kv.get(SESSION_KEY).then((raw) => {
      if (raw) setSession(JSON.parse(raw));
      setReady(true);
    });
  }, []);

  const persist = useCallback(async (s: Session | null) => {
    setSession(s);
    if (s) await kv.set(SESSION_KEY, JSON.stringify(s));
    else await kv.remove(SESSION_KEY);
  }, []);

  const signIn = useCallback(async () => {
    if (!request) return;
    setBusy(true);
    setError(null);
    try {
      const res = await promptAsync();
      if (res.type !== 'success') {
        if (res.type === 'error') setError(res.error?.message ?? 'error');
        return;
      }
      const tokens = await exchangeCodeAsync(
        { clientId: env.clientId, code: res.params.code, redirectUri, scopes, extraParams: { code_verifier: request.codeVerifier ?? '' } },
        discovery,
      );
      await saveTokens({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: Date.now() + (tokens.expiresIn ?? 3600) * 1000,
      });
      const me = await api.me();
      await persist(me);
    } catch (e: any) {
      setError(e?.message ?? 'error');
    } finally {
      setBusy(false);
    }
  }, [request, promptAsync, persist]);

  const signInDemo = useCallback(async () => {
    await persist({ email: 'demo@demo.local', name: 'Demo', isAdmin: true, crmUserId: 'demo-user', demo: true });
  }, [persist]);

  const signOut = useCallback(async () => {
    await saveTokens(null);
    await persist(null);
  }, [persist]);

  const updateSession = useCallback(async (me: Me) => {
    if (!session || session.demo) return;
    if (me.isAdmin !== session.isAdmin || me.crmUserId !== session.crmUserId || me.name !== session.name) {
      await persist({ ...session, ...me });
    }
  }, [session, persist]);

  const value = useMemo<AuthState>(
    () => ({ ready, session, busy, error, signIn, signInDemo, signOut, updateSession }),
    [ready, session, busy, error, signIn, signInDemo, signOut, updateSession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fuori da AuthProvider');
  return ctx;
}
