import type { KV } from './storage.types';

function make(store: () => Storage | undefined): KV {
  return {
    get: async (k) => store()?.getItem(k) ?? null,
    set: async (k, v) => { store()?.setItem(k, v); },
    remove: async (k) => { store()?.removeItem(k); },
    keys: async () => {
      const s = store();
      return s ? Array.from({ length: s.length }, (_, i) => s.key(i)!).filter(Boolean) : [];
    },
  };
}

const local = () => (typeof window === 'undefined' ? undefined : window.localStorage);
const session = () => (typeof window === 'undefined' ? undefined : window.sessionStorage);

/** Sul web (pannello admin) le schede restano nel browser. */
export const kv = make(local);
/** Sul web il token dura quanto la scheda del browser. */
export const secure = make(session);
