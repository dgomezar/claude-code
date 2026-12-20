import type { AdminStats, AppConfig, Campaign, Contact, ContactsPage, FairValidity, Goals, Me, PrivacyNotice, Progress, UserRow } from '@app-fiere/shared';
import { env } from './env';
import { AuthExpiredError, getAccessToken } from './tokens';

export class ApiError extends Error {
  constructor(public status: number, public code: string, public details?: any) {
    super(`${status} ${code}`);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(env.apiUrl + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new AuthExpiredError('unauthorized');
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(res.status, err.error ?? 'http_error', err.details);
  }
  return (await res.json()) as T;
}

export interface AdminQuery { campaign?: string; owner?: string; status?: string; exportState?: string; q?: string }

function qs(q: Record<string, string | undefined>): string {
  const p = Object.entries(q).filter(([, v]) => v);
  return p.length ? '?' + p.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&') : '';
}

export const api = {
  me: () => request<Me>('GET', '/me'),
  config: () => request<AppConfig>('GET', '/config'),
  contacts: (since?: string) => request<ContactsPage>('GET', '/contacts' + qs({ since })),
  putContact: (c: Contact) => request<{ contact: Contact; applied: boolean }>('PUT', `/contacts/${c.id}`, {
    values: c.values, status: c.status, campaignName: c.campaignName, createdAt: c.createdAt, updatedAt: c.updatedAt, signature: c.signature, privacyVersion: c.privacyVersion,
  }),
  /** Obiettivo del giorno e conteggi degli altri commerciali (senza nomi). */
  progress: (day: string) => request<Progress>('GET', '/progress' + qs({ day })),
  admin: {
    users: (day: string, campaign?: string) => request<{ users: UserRow[]; goals: Goals }>('GET', '/admin/users' + qs({ day, campaign })),
    /** email = '*' per l'obiettivo generale; goal = null torna all'obiettivo generale. */
    setPrivacy: (body: Pick<PrivacyNotice, 'title' | 'text'>) => request<PrivacyNotice>('PUT', '/admin/privacy', body),
    setGoal: (email: string, goal: number | null) => request<Goals>('PUT', '/admin/goals', { email, goal }),
    contacts: (q: AdminQuery) => request<{ contacts: Contact[] }>('GET', '/admin/contacts' + qs({ ...q })),
    stats: (q: AdminQuery) => request<AdminStats>('GET', '/admin/stats' + qs({ ...q })),
    /** Genera il CSV e segna le schede incluse come esportate. */
    exportCsv: (body: { campaign?: string; scope: 'pending' | 'all' }) => request<{ csv: string; count: number }>('POST', '/admin/export', body),
    /** Il server invia il CSV all'email dell'admin loggato (presa dal token Microsoft). */
    emailCsv: (body: { campaign?: string; scope: 'pending' | 'all' }) =>
      request<{ count: number; sentTo: string }>('POST', '/admin/export', { ...body, delivery: 'email' }),
    createFair: (body: { name: string } & FairValidity) => request<Campaign>('POST', '/admin/fairs', body),
    updateFair: (id: string, body: { name: string } & FairValidity) => request<Campaign>('PUT', `/admin/fairs/${encodeURIComponent(id)}`, body),
    deleteFair: (id: string) => request<{ ok: true }>('DELETE', `/admin/fairs/${encodeURIComponent(id)}`),
  },
};
