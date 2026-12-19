import type { ContactValues } from './types';

export function todayIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Valori iniziali di una nuova scheda: data di oggi, fiera attiva, assegnata al commerciale. */
export function newContactValues(opts: { campaignId?: string; assigneeId?: string; today?: Date }): ContactValues {
  return {
    campaign: opts.campaignId ?? null,
    date: todayIso(opts.today),
    assignedTo: opts.assigneeId ?? null,
    fairStatus: 'Da Gestire',
    productLines: [],
    oppMoretti: false,
    oppPartner: false,
    ticket: false,
    sendInfo: false,
    roadToSmartBaking: false,
  };
}
