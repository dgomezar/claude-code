import type { Contact } from '@app-fiere/shared';

/** Schede caricate nel pannello admin, per aprirne il dettaglio senza rifare la richiesta. */
export const adminCache = new Map<string, Contact>();
