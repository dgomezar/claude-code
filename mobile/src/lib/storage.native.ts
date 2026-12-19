import Storage from 'expo-sqlite/kv-store';
import * as SecureStore from 'expo-secure-store';
import type { KV } from './storage.types';

/** Dati delle schede: database SQLite locale del telefono. */
export const kv: KV = {
  get: (k) => Storage.getItemAsync(k),
  set: (k, v) => Storage.setItemAsync(k, v),
  remove: async (k) => { await Storage.removeItemAsync(k); },
  keys: () => Storage.getAllKeysAsync(),
};

/** Token di accesso: portachiavi del sistema (Keychain iOS / Keystore Android). */
export const secure: KV = {
  get: (k) => SecureStore.getItemAsync(k),
  set: (k, v) => SecureStore.setItemAsync(k, v),
  remove: (k) => SecureStore.deleteItemAsync(k),
  keys: async () => [],
};
