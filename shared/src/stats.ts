import { exportState } from './export';
import type { AdminStats, Contact, CountBucket } from './types';

const ACTION_KEYS = ['oppMoretti', 'oppPartner', 'ticket', 'sendInfo', 'roadToSmartBaking'];

function inc(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}
function sorted(map: Map<string, number>): CountBucket[] {
  return [...map].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/** Totali per il pannello admin. Le schede eliminate non vengono contate. */
export function computeStats(contacts: Contact[]): AdminStats {
  const live = contacts.filter((c) => !c.deleted);
  const byStatus: Record<string, number> = {};
  const byExport: Record<string, number> = { new: 0, exported: 0, modified: 0 };
  const actions: Record<string, number> = Object.fromEntries(ACTION_KEYS.map((k) => [k, 0]));
  const marketingConsent: Record<string, number> = {};
  const campaign = new Map<string, number>();
  const owner = new Map<string, number>();
  const country = new Map<string, number>();
  const product = new Map<string, number>();
  const category = new Map<string, number>();
  const day = new Map<string, number>();

  for (const c of live) {
    byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
    if (c.status === 'ready') byExport[exportState(c)]++;
    inc(campaign, c.campaignName || '—');
    inc(owner, c.ownerName || c.ownerEmail);
    const v = c.values;
    inc(country, typeof v.country === 'string' && v.country ? v.country : '—');
    inc(category, typeof v.category === 'string' && v.category ? v.category : '—');
    for (const p of Array.isArray(v.productLines) ? v.productLines : []) inc(product, p);
    inc(day, typeof v.date === 'string' && v.date ? v.date : c.createdAt.slice(0, 10));
    for (const k of ACTION_KEYS) if (v[k] === true) actions[k]++;
    const mc = typeof v.marketingConsent === 'string' && v.marketingConsent ? v.marketingConsent : '—';
    marketingConsent[mc] = (marketingConsent[mc] ?? 0) + 1;
  }

  return {
    total: live.length,
    byStatus,
    byExport,
    byCampaign: sorted(campaign),
    byOwner: sorted(owner),
    byCountry: sorted(country),
    byProductLine: sorted(product),
    byCategory: sorted(category),
    byDay: [...day].map(([key, count]) => ({ key, count })).sort((a, b) => a.key.localeCompare(b.key)),
    actions,
    marketingConsent,
  };
}
