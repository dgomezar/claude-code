import type { Contact, ExportState } from './types';

/** La scheda è già nel CSV esportato? E se sì, è stata modificata dopo? */
export function exportState(c: Pick<Contact, 'exportedAt' | 'updatedAt'>): ExportState {
  if (!c.exportedAt) return 'new';
  return c.updatedAt > c.exportedAt ? 'modified' : 'exported';
}

/** Schede da mettere nel prossimo CSV: complete e mai esportate o modificate dopo l'ultimo export. */
export function needsExport(c: Contact): boolean {
  return !c.deleted && c.status === 'ready' && exportState(c) !== 'exported';
}
