import {
  autoFair, goalFor, mergeRemote, newerFirst, todayIso, type AppConfig, type Goals, type PrivacyNotice, type Progress, type Campaign, type Contact, type FairValidity, type LocalContact,
} from '@app-fiere/shared';
import NetInfo from '@react-native-community/netinfo';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import i18n, { deviceLanguage, type Language } from '../i18n';
import { api, ApiError } from './api';
import { useAuth } from './auth';
import { kv } from './storage';
import { AuthExpiredError } from './tokens';

export interface Settings {
  /** null = lingua del telefono */
  language: Language | null;
  /** Fiera scelta a mano: vale solo per il giorno in cui è stata scelta, poi si torna alla scelta automatica. */
  manualFair: { id: string; day: string } | null;
}

export interface SyncState {
  online: boolean;
  syncing: boolean;
  lastSyncAt?: string;
  error?: string;
  needsReauth: boolean;
}

interface DataState {
  loaded: boolean;
  contacts: LocalContact[];
  config: AppConfig | null;
  settings: Settings;
  sync: SyncState;
  pendingCount: number;
  getContact(id: string): LocalContact | undefined;
  saveContact(c: Contact): Promise<void>;
  syncNow(): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  /** Fiera attiva: quella scelta a mano oggi, altrimenti quella in corso secondo le date. */
  activeFair: Campaign | undefined;
  activeFairAuto: boolean;
  /** null = torna alla scelta automatica. */
  chooseFair(id: string | null): Promise<void>;
  /** Solo admin: gestione delle fiere. */
  createFair(name: string, v: FairValidity): Promise<Campaign>;
  updateFair(id: string, name: string, v: FairValidity): Promise<void>;
  deleteFair(id: string): Promise<void>;
  /** Solo modalità demo: segna come esportate le schede finite nel CSV (online lo fa il server). */
  markExportedLocal(ids: string[]): Promise<void>;
  /** Obiettivo di oggi e schede degli altri (ultimo dato ricevuto dal server; in demo simulato). */
  progress: Progress | null;
  /** Solo modalità demo: obiettivi salvati sul dispositivo. */
  demoGoals: Goals;
  /** Solo admin: salva il testo privacy approvato nelle tre lingue. */
  setPrivacy(p: Pick<PrivacyNotice, 'title' | 'text'>): Promise<void>;
  /** Solo admin: imposta un obiettivo ('*' = generale; null = torna al generale). */
  setGoal(email: string, goal: number | null): Promise<Goals>;
}

interface Meta {
  lastServerTime?: string;
  lastSyncAt?: string;
}

const DataContext = createContext<DataState | null>(null);

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayIso(d);
}

/** Fiere di prova: la prima è in corso oggi, la seconda inizia tra un mese. */
function demoConfig(): AppConfig {
  return {
    campaigns: [
      { id: 'demo-1', name: 'Fiera demo 1', validFrom: addDays(-1), validTo: addDays(2) },
      { id: 'demo-2', name: 'Fiera demo 2', validFrom: addDays(30), validTo: addDays(33) },
    ],
    updatedAt: new Date().toISOString(),
  };
}

const SYNC_INTERVAL_MS = 2 * 60_000;

/** In demo: obiettivo generale di 10 schede e tre colleghi simulati per la classifica. */
const DEMO_GOALS: Goals = { default: 10, byEmail: {} };
const DEMO_OTHERS = [12, 7, 3];

export function DataProvider({ children }: { children: ReactNode }) {
  const { session, updateSession } = useAuth();
  const demo = !!session?.demo;
  const prefix = session ? `u:${session.email}:` : '';

  const [loaded, setLoaded] = useState(false);
  const [contacts, setContacts] = useState<LocalContact[]>([]);
  const [progressCache, setProgressCache] = useState<Progress | null>(null);
  const [demoGoals, setDemoGoals] = useState<Goals>(DEMO_GOALS);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [settings, setSettings] = useState<Settings>({ language: null, manualFair: null });
  const [today, setToday] = useState(todayIso());
  const [sync, setSync] = useState<SyncState>({ online: true, syncing: false, needsReauth: false });

  const map = useRef(new Map<string, LocalContact>());
  const syncing = useRef(false);
  const meta = useRef<Meta>({});

  const publish = useCallback(() => {
    setContacts([...map.current.values()].filter((c) => !c.pendingDelete).sort(newerFirst));
  }, []);

  const putLocal = useCallback(async (c: LocalContact) => {
    map.current.set(c.id, c);
    await kv.set(prefix + 'c:' + c.id, JSON.stringify(c));
  }, [prefix]);

  const removeLocal = useCallback(async (id: string) => {
    map.current.delete(id);
    await kv.remove(prefix + 'c:' + id);
  }, [prefix]);

  const saveMeta = useCallback(async (patch: Meta) => {
    meta.current = { ...meta.current, ...patch };
    await kv.set(prefix + 'meta', JSON.stringify(meta.current));
  }, [prefix]);

  // ---------- Caricamento dal telefono ----------
  useEffect(() => {
    if (!session) {
      map.current = new Map();
      setContacts([]);
      setLoaded(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const keys = (await kv.keys()).filter((k) => k.startsWith(prefix + 'c:'));
      const next = new Map<string, LocalContact>();
      for (const k of keys) {
        const raw = await kv.get(k);
        if (raw) {
          const c = JSON.parse(raw) as LocalContact;
          next.set(c.id, c);
        }
      }
      const rawMeta = await kv.get(prefix + 'meta');
      const rawCfg = await kv.get('crmConfig');
      const rawSettings = await kv.get('settings');
      const rawProgress = await kv.get(prefix + 'progress');
      const rawGoals = demo ? await kv.get('demoGoals') : null;
      if (cancelled) return;
      map.current = next;
      meta.current = rawMeta ? JSON.parse(rawMeta) : {};
      const rawDemo = demo ? await kv.get('demoConfig') : null;
      setProgressCache(rawProgress ? JSON.parse(rawProgress) : null);
      setDemoGoals(rawGoals ? JSON.parse(rawGoals) : DEMO_GOALS);
      setConfig(demo ? (rawDemo ? JSON.parse(rawDemo) : demoConfig()) : rawCfg ? JSON.parse(rawCfg) : null);
      if (rawSettings) {
        const s = { language: null, manualFair: null, ...JSON.parse(rawSettings) } as Settings;
        setSettings(s);
        i18n.changeLanguage(s.language ?? deviceLanguage());
      }
      setSync((s) => ({ ...s, lastSyncAt: meta.current.lastSyncAt }));
      publish();
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [session?.email, demo, prefix, publish]);

  // ---------- Sincronizzazione ----------
  const syncNow = useCallback(async () => {
    if (!session || demo || syncing.current) return;
    syncing.current = true;
    setSync((s) => ({ ...s, syncing: true, error: undefined }));
    try {
      // 1. Utente; liste e fiere si riscaricano solo se sono cambiate sul server.
      const me = await api.me();
      await updateSession(me);
      const cfgRaw = await kv.get('crmConfig');
      const cachedAt = cfgRaw ? (JSON.parse(cfgRaw) as AppConfig).updatedAt : '';
      if (!cfgRaw || !me.configUpdatedAt || me.configUpdatedAt !== cachedAt) {
        const cfg = await api.config();
        setConfig(cfg);
        await kv.set('crmConfig', JSON.stringify(cfg));
      }

      // 2. Invio delle modifiche fatte sul telefono.
      for (const c of [...map.current.values()].filter((x) => x.dirty)) {
        try {
          const r = await api.putContact(c);
          const merged = mergeRemote(map.current.get(c.id), r.contact, c.updatedAt);
          if (merged) await putLocal(merged);
          else await removeLocal(c.id);
        } catch (e) {
          if (!(e instanceof ApiError)) throw e;
          await putLocal({ ...map.current.get(c.id)!, syncError: e.code });
        }
      }

      // 3. Ricezione delle novità dal server (anche lo stato di export CSV).
      const page = await api.contacts(meta.current.lastServerTime);
      for (const remote of page.contacts) {
        const merged = mergeRemote(map.current.get(remote.id), remote);
        if (merged) await putLocal(merged);
        else await removeLocal(remote.id);
      }
      // 4. Obiettivo e classifica di oggi (se non arriva, resta l'ultimo dato).
      try {
        const pr = await api.progress(todayIso());
        setProgressCache(pr);
        await kv.set(prefix + 'progress', JSON.stringify(pr));
      } catch { /* non blocca la sincronizzazione */ }
      const now = new Date().toISOString();
      await saveMeta({ lastServerTime: page.serverTime, lastSyncAt: now });
      setSync((s) => ({ ...s, syncing: false, lastSyncAt: now, needsReauth: false }));
    } catch (e: any) {
      if (e instanceof AuthExpiredError) setSync((s) => ({ ...s, syncing: false, needsReauth: true }));
      else setSync((s) => ({ ...s, syncing: false, error: e?.message ?? String(e) }));
    } finally {
      syncing.current = false;
      publish();
    }
  }, [session, demo, updateSession, putLocal, removeLocal, saveMeta, publish]);

  // Sincronizza all'avvio, quando torna la rete, quando l'app torna in primo piano e ogni 2 minuti.
  useEffect(() => {
    if (!loaded || demo) return;
    syncNow();
    const unsubNet = NetInfo.addEventListener((s) => {
      const online = s.isConnected !== false && s.isInternetReachable !== false;
      setSync((prev) => {
        if (online && !prev.online) setTimeout(syncNow, 500);
        return prev.online === online ? prev : { ...prev, online };
      });
    });
    const sub = AppState.addEventListener('change', (st) => st === 'active' && syncNow());
    const timer = setInterval(syncNow, SYNC_INTERVAL_MS);
    return () => { unsubNet(); sub.remove(); clearInterval(timer); };
  }, [loaded, demo, syncNow]);

  // ---------- Modifiche ----------
  const saveContact = useCallback(async (c: Contact) => {
    const now = new Date().toISOString();
    const next: LocalContact = { ...c, updatedAt: now, dirty: !demo, syncError: undefined };
    await putLocal(next);
    publish();
    if (!demo) setTimeout(syncNow, 300);
  }, [demo, putLocal, publish, syncNow]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      kv.set('settings', JSON.stringify(next));
      if ('language' in patch) i18n.changeLanguage(next.language ?? deviceLanguage());
      return next;
    });
  }, []);

  const getContact = useCallback((id: string) => map.current.get(id), []);

  // Il giorno cambia anche con l'app aperta (es. a mezzanotte, o il mattino dopo): ricalcola la fiera attiva.
  useEffect(() => {
    const timer = setInterval(() => setToday(todayIso()), 60_000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setToday(todayIso()));
    return () => { clearInterval(timer); sub.remove(); };
  }, []);

  const campaigns = config?.campaigns ?? [];
  const manual = settings.manualFair?.day === today ? campaigns.find((c) => c.id === settings.manualFair!.id) : undefined;
  const activeFair = manual ?? autoFair(campaigns, today);
  const activeFairAuto = !manual;

  const chooseFair = useCallback(async (id: string | null) => {
    await updateSettings({ manualFair: id ? { id, day: todayIso() } : null });
  }, [updateSettings]);

  const saveDemoConfig = useCallback(async (cfg: AppConfig) => {
    setConfig(cfg);
    await kv.set('demoConfig', JSON.stringify(cfg));
  }, []);

  const refreshConfig = useCallback(async () => {
    const cfg = await api.config();
    setConfig(cfg);
    await kv.set('crmConfig', JSON.stringify(cfg));
  }, []);

  const createFair = useCallback(async (name: string, v: FairValidity) => {
    if (demo) {
      if (config?.campaigns.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new ApiError(409, 'duplicate_name');
      const c: Campaign = { id: `demo-${Date.now()}`, name, ...v };
      await saveDemoConfig({ campaigns: [...(config?.campaigns ?? []), c], updatedAt: new Date().toISOString() });
      return c;
    }
    const c = await api.admin.createFair({ name, ...v });
    await refreshConfig();
    return c;
  }, [demo, config, saveDemoConfig, refreshConfig]);

  const setPrivacy = useCallback(async (p: Pick<PrivacyNotice, 'title' | 'text'>) => {
    if (demo) {
      const at = new Date().toISOString();
      await saveDemoConfig({ ...(config ?? demoConfig()), privacy: { ...p, updatedAt: at }, updatedAt: at });
      return;
    }
    await api.admin.setPrivacy(p);
    await refreshConfig();
  }, [demo, config, saveDemoConfig, refreshConfig]);

  const updateFair = useCallback(async (id: string, name: string, v: FairValidity) => {
    if (demo) {
      await saveDemoConfig({
        campaigns: (config?.campaigns ?? []).map((c) => (c.id === id ? { ...c, name, ...v } : c)),
        updatedAt: new Date().toISOString(),
      });
      return;
    }
    await api.admin.updateFair(id, { name, ...v });
    await refreshConfig();
  }, [demo, config, saveDemoConfig, refreshConfig]);

  const deleteFair = useCallback(async (id: string) => {
    if (demo) {
      if ([...map.current.values()].some((c) => c.values.campaign === id)) throw new ApiError(409, 'fair_in_use');
      await saveDemoConfig({ campaigns: (config?.campaigns ?? []).filter((c) => c.id !== id), updatedAt: new Date().toISOString() });
      return;
    }
    await api.admin.deleteFair(id);
    await refreshConfig();
  }, [demo, config, saveDemoConfig, refreshConfig]);

  const markExportedLocal = useCallback(async (ids: string[]) => {
    const at = new Date().toISOString();
    for (const id of ids) {
      const c = map.current.get(id);
      if (c) await putLocal({ ...c, exportedAt: at });
    }
    publish();
  }, [putLocal, publish]);

  const setGoal = useCallback(async (email: string, goal: number | null) => {
    if (demo) {
      const next: Goals = { default: demoGoals.default, byEmail: { ...demoGoals.byEmail } };
      if (email === '*') next.default = goal ?? 0;
      else if (goal === null) delete next.byEmail[email.toLowerCase()];
      else next.byEmail[email.toLowerCase()] = goal;
      setDemoGoals(next);
      await kv.set('demoGoals', JSON.stringify(next));
      return next;
    }
    const goals = await api.admin.setGoal(email, goal);
    setTimeout(syncNow, 300);
    return goals;
  }, [demo, demoGoals, syncNow]);

  const progress = useMemo<Progress | null>(() => {
    if (!session) return null;
    const day = todayIso();
    if (demo) return { day, goal: goalFor(demoGoals, session.email), mine: 0, others: DEMO_OTHERS };
    if (!progressCache) return null;
    // Dati di un altro giorno: vale ancora l'obiettivo, non la classifica.
    return progressCache.day === day ? progressCache : { ...progressCache, day, mine: 0, others: [] };
  }, [session, demo, demoGoals, progressCache]);

  const pendingCount = contacts.filter((c) => c.dirty).length + [...map.current.values()].filter((c) => c.pendingDelete).length;

  const value = useMemo<DataState>(() => ({
    loaded, contacts, config, settings, sync, pendingCount,
    getContact, saveContact, syncNow, updateSettings,
    activeFair, activeFairAuto, chooseFair, createFair, updateFair, deleteFair, markExportedLocal, progress, demoGoals, setGoal, setPrivacy,
  }), [loaded, contacts, config, settings, sync, pendingCount, getContact, saveContact, syncNow, updateSettings,
    activeFair, activeFairAuto, chooseFair, createFair, updateFair, deleteFair, markExportedLocal, progress, demoGoals, setGoal, setPrivacy]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData fuori da DataProvider');
  return ctx;
}
