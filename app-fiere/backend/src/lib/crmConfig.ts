import { FIELDS, VTIGER_MODULE, type Assignee, type Campaign, type CrmConfig } from '@app-fiere/shared';
import type { VtigerClient } from './vtigerClient';

const PICKLIST_TYPES = new Set(['picklist', 'multipicklist']);

/**
 * Scarica da Vtiger tutto ciò che serve al form: valori dei menu a tendina di Schedafiera,
 * fiere (Campaigns), utenti e gruppi per "Assegnato a".
 */
export async function loadCrmConfig(vt: VtigerClient, opts: { campaignWhere?: string }): Promise<CrmConfig> {
  const wanted = new Set(FIELDS.map((f) => f.vtiger));
  const desc = await vt.describe(VTIGER_MODULE);
  const picklists: Record<string, string[]> = {};
  for (const f of desc.fields ?? []) {
    if (!wanted.has(f.name) || !PICKLIST_TYPES.has(f.type?.name)) continue;
    picklists[f.name] = (f.type.picklistValues ?? []).map((p: any) => String(p.value))
      .filter((v: string) => v && v !== '????');
  }

  const where = opts.campaignWhere?.trim() ? ` WHERE ${opts.campaignWhere.trim()}` : '';
  const campaignRows = await vt.queryAll(
    `SELECT id, campaignname, campaigntype, campaignstatus, closingdate FROM Campaigns${where} ORDER BY closingdate DESC`, 500);
  const campaigns: Campaign[] = campaignRows.map((r) => ({
    id: r.id, name: r.campaignname, type: r.campaigntype || undefined, status: r.campaignstatus || undefined,
    closingDate: r.closingdate || undefined,
  }));

  const users = await vt.queryAll('SELECT id, first_name, last_name, email1, status FROM Users');
  const groups = await vt.queryAll('SELECT id, groupname FROM Groups');
  const assignees: Assignee[] = [
    ...users.filter((u) => !u.status || u.status === 'Active').map((u): Assignee => ({
      id: u.id, name: `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim(), kind: 'user',
      email: u.email1 ? String(u.email1).toLowerCase() : undefined,
    })),
    ...groups.map((g): Assignee => ({ id: g.id, name: g.groupname, kind: 'group' })),
  ].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'user' ? -1 : 1));

  return { picklists, campaigns, assignees, updatedAt: new Date().toISOString() };
}
