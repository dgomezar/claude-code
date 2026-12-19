import type { SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { createCampaign } from './lib/campaigns';
import { loadCrmConfig } from './lib/crmConfig';
import { syncContact } from './lib/crmSync';
import { DynamoRepo } from './lib/repo';
import { getVtiger } from './secrets';

const repo = new DynamoRepo(process.env.CONTACTS_TABLE!, process.env.META_TABLE!);
const syncOpts = {
  importedBy: `AppFiere ${process.env.APP_VERSION ?? ''}`.trim(),
  riferimentoTemplate: process.env.RIFERIMENTO_TEMPLATE || undefined,
};

/**
 * Funzione che parla con Vtiger. Riceve:
 * - messaggi SQS con l'id della scheda da inviare;
 * - l'evento pianificato (ogni 30 min) o la richiesta admin per aggiornare liste, fiere e utenti.
 */
type Action = { action: 'refreshConfig' } | { action: 'createCampaign'; name: string; closingDate: string };

export async function handler(event: SQSEvent | Action): Promise<SQSBatchResponse | { ok: true } | { id: string; name: string }> {
  const vt = await getVtiger();
  if ('action' in event && event.action === 'createCampaign') {
    const created = await createCampaign(vt, { name: event.name, closingDate: event.closingDate, type: process.env.NEW_CAMPAIGN_TYPE || undefined });
    // Rilegge subito le liste, così la nuova fiera compare sui telefoni.
    await repo.putConfig(await loadCrmConfig(vt, { campaignWhere: process.env.CAMPAIGN_WHERE }));
    console.log(`Campagna creata in Vtiger: ${created.id} ${created.name}`);
    return created;
  }
  if ('action' in event) {
    const cfg = await loadCrmConfig(vt, { campaignWhere: process.env.CAMPAIGN_WHERE });
    await repo.putConfig(cfg);
    console.log(`Config CRM aggiornata: ${cfg.campaigns.length} fiere, ${cfg.assignees.length} utenti/gruppi`);
    return { ok: true };
  }
  const failures: { itemIdentifier: string }[] = [];
  for (const rec of event.Records) {
    try {
      const { id } = JSON.parse(rec.body);
      const r = await syncContact(repo, vt, id, syncOpts);
      console.log(`Scheda ${id}: ${r}`);
    } catch (e) {
      console.error('Invio a Vtiger fallito', rec.messageId, e);
      failures.push({ itemIdentifier: rec.messageId });
    }
  }
  return { batchItemFailures: failures };
}
