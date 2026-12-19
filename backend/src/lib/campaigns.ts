import type { VtigerClient } from './vtigerClient';

export interface NewCampaign {
  name: string;
  /** Ultimo giorno della fiera: va in "Data chiusura prevista" della Campagna. */
  closingDate: string;
  /** Tipo campagna da usare se esiste nel CRM (es. "Fiera"). */
  type?: string;
}

/**
 * Crea la Campagna in Vtiger. Tipo e stato vengono impostati solo se il valore esiste
 * nei menu a tendina del vostro CRM, così la creazione non fallisce per un valore sconosciuto.
 */
export async function createCampaign(vt: VtigerClient, c: NewCampaign): Promise<{ id: string; name: string }> {
  await vt.ensureLogin();
  const desc = await vt.describe('Campaigns');
  const picklist = (name: string): string[] =>
    (desc.fields ?? []).find((f: any) => f.name === name)?.type?.picklistValues?.map((p: any) => String(p.value)) ?? [];
  const element: Record<string, string> = {
    campaignname: c.name,
    closingdate: c.closingDate,
    assigned_user_id: vt.userId ?? '',
  };
  if (c.type && picklist('campaigntype').includes(c.type)) element.campaigntype = c.type;
  if (picklist('campaignstatus').includes('Active')) element.campaignstatus = 'Active';
  const created = await vt.create('Campaigns', element);
  return { id: created.id, name: created.campaignname ?? c.name };
}
