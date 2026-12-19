import type { Contact } from './types';

/** Scheda come è salvata sul telefono. */
export interface LocalContact extends Contact {
  /** Modificata sul telefono e non ancora inviata al server. */
  dirty?: boolean;
  /** Eliminata sul telefono, eliminazione da inviare al server. */
  pendingDelete?: boolean;
  /** Ultimo errore restituito dal server per questa scheda (es. "already_exported"). */
  syncError?: string;
  /** La scheda esiste sul server (altrimenti si può eliminare solo dal telefono). */
  onServer?: boolean;
}

/**
 * Unisce una scheda arrivata dal server con quella presente sul telefono.
 * Restituisce null se la scheda va tolta dal telefono.
 *
 * - `sentUpdatedAt`: se la scheda arriva come risposta a un invio, l'updatedAt della versione inviata.
 *   Se nel frattempo il commerciale l'ha modificata di nuovo, la modifica locale resta da inviare.
 * - La data di export (exportedAt) arriva sempre dal server: la decide l'admin quando esporta il CSV.
 */
export function mergeRemote(local: LocalContact | undefined, remote: Contact, sentUpdatedAt?: string): LocalContact | null {
  if (local?.dirty) {
    const editedMeanwhile = sentUpdatedAt === undefined || local.updatedAt !== sentUpdatedAt;
    if (editedMeanwhile && local.updatedAt >= remote.updatedAt && !remote.deleted) {
      return { ...local, exportedAt: remote.exportedAt, onServer: true };
    }
  }
  if (remote.deleted) return null;
  return { ...remote, dirty: false, pendingDelete: false, syncError: undefined, onServer: true };
}

export function newerFirst(a: Contact, b: Contact): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}
