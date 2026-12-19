import { isValidIsoDate } from './fairs';
import type { Contact } from './types';

/** Obiettivo giornaliero di schede: uno generale e, se serve, uno diverso per email. 0 = nessun obiettivo. */
export interface Goals {
  default: number;
  byEmail: Record<string, number>;
}

export const MAX_GOAL = 1000;

export function goalFor(goals: Goals | undefined, email: string): number {
  if (!goals) return 0;
  return goals.byEmail[email.toLowerCase()] ?? goals.default;
}

/** Un obiettivo valido: intero tra 0 e MAX_GOAL. */
export function parseGoal(v: unknown): number | undefined {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_GOAL ? n : undefined;
}

/** Le schede contano nel giorno indicato nel campo Data (lo stesso su telefono e server, senza problemi di fuso orario). */
export function countsByOwner(contacts: Contact[], day: string): Map<string, number> {
  const out = new Map<string, number>();
  if (!isValidIsoDate(day)) return out;
  for (const c of contacts) {
    if (c.deleted || c.values.date !== day) continue;
    out.set(c.ownerEmail, (out.get(c.ownerEmail) ?? 0) + 1);
  }
  return out;
}

/** Quello che il server manda al telefono: l'obiettivo e i conteggi degli altri, senza nomi. */
export interface Progress {
  day: string;
  goal: number;
  /** Schede di oggi dell'utente secondo il server (il telefono usa il proprio conteggio, che include quelle non ancora inviate). */
  mine: number;
  /** Schede di oggi degli altri commerciali che ne hanno almeno una. */
  others: number[];
}

export interface Ranking {
  position: number;
  participants: number;
  remaining: number;
  reached: boolean;
}

/** Posizione in classifica: 1 + quanti hanno più schede (a pari merito si condivide la posizione). */
export function rank(mine: number, others: number[], goal: number): Ranking {
  return {
    position: 1 + others.filter((n) => n > mine).length,
    participants: others.length + 1,
    remaining: Math.max(0, goal - mine),
    reached: goal > 0 && mine >= goal,
  };
}

/** Riga della tabella utenti nel pannello admin. */
export interface UserRow {
  email: string;
  name: string;
  /** Obiettivo valido per l'utente e se è personalizzato. */
  goal: number;
  customGoal: boolean;
  today: number;
  total: number;
  ready: number;
  lastSeen?: string;
}

export interface KnownUser {
  email: string;
  name: string;
  lastSeen?: string;
}

/** Tutti gli utenti noti (hanno fatto login, hanno schede o hanno un obiettivo), ordinati per schede di oggi. */
export function userRows(contacts: Contact[], users: KnownUser[], goals: Goals, day: string, campaign?: string): UserRow[] {
  const rows = new Map<string, UserRow>();
  const row = (email: string, name?: string) => {
    const key = email.toLowerCase();
    let r = rows.get(key);
    if (!r) {
      const custom = goals.byEmail[key];
      r = { email: key, name: name || key, goal: custom ?? goals.default, customGoal: custom !== undefined, today: 0, total: 0, ready: 0 };
      rows.set(key, r);
    } else if (name && r.name === key) r.name = name;
    return r;
  };
  for (const u of users) row(u.email, u.name).lastSeen = u.lastSeen;
  for (const email of Object.keys(goals.byEmail)) row(email);
  for (const c of contacts) {
    if (c.deleted) continue;
    const r = row(c.ownerEmail, c.ownerName);
    if (c.values.date === day) r.today++;
    if (campaign && c.values.campaign !== campaign) continue;
    r.total++;
    if (c.status === 'ready') r.ready++;
  }
  return [...rows.values()].sort((a, b) => b.today - a.today || b.total - a.total || a.name.localeCompare(b.name));
}
