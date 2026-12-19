import {
  mergeRemote, newerFirst, type Contact, type CrmConfig, type LocalContact,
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
  activeCampaignId: string | null;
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
  config: CrmConfig | null;
  settings: Settings;
  sync: SyncState;
  pendingCount: number;
  getContact(id: string): LocalContact | undefined;
  saveContact(c: Contact): Promise<void>;
  /** false se la scheda è già nel CRM e non si può eliminare. */
  deleteContact(id: string): Promise<boolean>;
  syncNow(): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
}

interface Meta {
  lastServerTime?: string;
  lastSyncAt?: string;
}

const DataContext = createContext<DataState | null>(null);

const DEMO_CONFIG: CrmConfig = {
  picklists: {},
  campaigns: [
    { id: 'demo-1', name: 'Fiera demo 1', type: 'Fiera' },
    { id: 'demo-2', name: 'Fiera demo 2', type: 'Fiera' },
  ],
  assignees: [{ id: 'demo-user', name: 'Demo', kind: 'user' }],
  updatedAt: '',
};

const SYNC_INTERVAL_MS = 2 * 60_000;
const CONFIG_MAX_AGE_MS = 60 * 60_000;

export function DataProvider({ children }: { children: ReactNode }) {
  const { session, updateSession } = useAuth();
  const demo = !!session?.demo;
  const prefix = session ? `u:${session.email}:` : '';

  const [loaded, setLoaded] = useState(false);
  const [contacts, setContacts] = useState<LocalContact[]>([]);
  const [config, setConfig] = useState<CrmConfig | null>(null);
  const [settings, setSettings] = useState<Settings>({ language: null, activeCampaignId: null });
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
      if (cancelled) return;
      map.current = next;
      meta.current = rawMeta ? JSON.parse(rawMeta) : {};
      setConfig(demo ? DEMO_CONFIG : rawCfg ? JSON.parse(rawCfg) : null);
      if (rawSettings) {
        const s = JSON.parse(rawSettings) as Settings;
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
      // 1. Utente e liste dal CRM (al massimo una volta l'ora, o se mancano).
      const me = await api.me();
      await updateSession(me);
      const cfgRaw = await kv.get('crmConfig');
      const cfgAge = cfgRaw ? Date.now() - Date.parse(JSON.parse(cfgRaw).updatedAt || 0) : Infinity;
      if (!cfgRaw || cfgAge > CONFIG_MAX_AGE_MS) {
        const cfg = await api.config();
        if (cfg.updatedAt) {
          setConfig(cfg);
          await kv.set('crmConfig', JSON.stringify(cfg));
        }
      }

      // 2. Invio delle modifiche fatte sul telefono.
      for (const c of [...map.current.values()].filter((x) => x.dirty)) {
        try {
          if (c.pendingDelete) {
            await api.deleteContact(c.id);
            await removeLocal(c.id);
          } else {
            const r = await api.putContact(c);
            const merged = mergeRemote(map.current.get(c.id), r.contact, c.updatedAt);
            if (merged) await putLocal(merged);
            else await removeLocal(c.id);
          }
        } catch (e) {
          if (!(e instanceof ApiError)) throw e;
          if (c.pendingDelete && e.status === 404) await removeLocal(c.id);
          else if (c.pendingDelete && e.code === 'already_in_crm') await putLocal({ ...c, pendingDelete: false, dirty: false, syncError: e.code });
          else await putLocal({ ...map.current.get(c.id)!, syncError: e.code });
        }
      }

      // 3. Ricezione delle novità dal server (anche lo stato di invio a Vtiger).
      const page = await api.contacts(meta.current.lastServerTime);
      for (const remote of page.contacts) {
        const merged = mergeRemote(map.current.get(remote.id), remote);
        if (merged) await putLocal(merged);
        else await removeLocal(remote.id);
      }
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
    let next: LocalContact = { ...c, updatedAt: now, dirty: true, syncError: undefined };
    if (demo) {
      // In demo si simula l'invio a Vtiger delle schede complete.
      next = { ...next, dirty: false, crm: c.status === 'ready' ? { status: 'synced', recordId: 'demo', syncedAt: now } : { status: 'none' } };
    }
    await putLocal(next);
    publish();
    if (!demo) setTimeout(syncNow, 300);
  }, [demo, putLocal, publish, syncNow]);

  const deleteContact = useCallback(async (id: string) => {
    const c = map.current.get(id);
    if (!c) return true;
    if (c.crm?.recordId && !demo) return false;
    if (demo || !c.onServer) await removeLocal(id);
    else await putLocal({ ...c, pendingDelete: true, dirty: true, updatedAt: new Date().toISOString() });
    publish();
    if (!demo) setTimeout(syncNow, 300);
    return true;
  }, [demo, putLocal, removeLocal, publish, syncNow]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      kv.set('settings', JSON.stringify(next));
      if ('language' in patch) i18n.changeLanguage(next.language ?? deviceLanguage());
      return next;
    });
  }, []);

  const getContact = useCallback((id: string) => map.current.get(id), []);

  const pendingCount = contacts.filter((c) => c.dirty).length + [...map.current.values()].filter((c) => c.pendingDelete).length;

  const value = useMemo<DataState>(() => ({
    loaded, contacts, config, settings, sync, pendingCount,
    getContact, saveContact, deleteContact, syncNow, updateSettings,
  }), [loaded, contacts, config, settings, sync, pendingCount, getContact, saveContact, deleteContact, syncNow, updateSettings]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData fuori da DataProvider');
  return ctx;
}
