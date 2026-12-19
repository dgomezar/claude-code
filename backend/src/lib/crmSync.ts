import { toVtigerRecord, VTIGER_IMPORTED_ID, VTIGER_MODULE } from '@app-fiere/shared';
import type { Repo } from './repo';
import { VtigerError, type VtigerClient } from './vtigerClient';

export interface SyncOptions {
  importedBy: string;
  riferimentoTemplate?: string;
}

/**
 * Invia una scheda a Vtiger: "revise" se esiste già, altrimenti "create".
 * Prima di creare cerca un record con lo stesso IdImportato, così un nuovo tentativo dopo un errore
 * di rete non crea doppioni. Lancia l'errore dopo averlo registrato, perché SQS riprovi.
 */
export async function syncContact(repo: Repo, vt: VtigerClient, id: string, opts: SyncOptions): Promise<'created' | 'updated' | 'skipped'> {
  const c = await repo.getContact(id);
  if (!c || c.deleted) return 'skipped';
  if (c.status !== 'ready' && !c.crm?.recordId) return 'skipped';

  try {
    const rec = toVtigerRecord(c, opts);
    let recordId = c.crm?.recordId;
    if (!recordId && /^[0-9a-f-]{36}$/i.test(c.id)) {
      const found = await vt.query(`SELECT id FROM ${VTIGER_MODULE} WHERE ${VTIGER_IMPORTED_ID} = '${c.id}' LIMIT 1;`);
      recordId = found[0]?.id;
    }
    let result: 'created' | 'updated';
    if (recordId) {
      // In aggiornamento non si reinvia "Riferimento": resta quello assegnato alla creazione.
      const { riferimento: _r, ...rest } = rec;
      await vt.revise({ ...rest, id: recordId });
      result = 'updated';
    } else {
      const created = await vt.create(VTIGER_MODULE, rec);
      recordId = created.id as string;
      result = 'created';
    }
    await repo.setCrm(id, { status: 'synced', recordId, syncedAt: new Date().toISOString() });
    return result;
  } catch (e) {
    const msg = e instanceof VtigerError ? e.message : e instanceof Error ? e.message : String(e);
    await repo.setCrm(id, { ...c.crm, status: 'error', error: msg.slice(0, 500) });
    throw e;
  }
}
