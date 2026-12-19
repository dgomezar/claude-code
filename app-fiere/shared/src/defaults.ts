import type { ContactValues } from './types';

export function todayIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Valori iniziali di una nuova scheda: data di oggi e fiera attiva. */
export function newContactValues(opts: { campaignId?: string; today?: Date }): ContactValues {
  return {
    campaign: opts.campaignId ?? null,
    date: todayIso(opts.today),
    fairStatus: 'Da Gestire',
    productLines: [],
    oppMoretti: false,
    oppPartner: false,
    ticket: false,
    sendInfo: false,
    roadToSmartBaking: false,
  };
}
