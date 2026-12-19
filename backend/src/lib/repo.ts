import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { Contact, CrmConfig, CrmInfo, FairValidity } from '@app-fiere/shared';

/** Scheda salvata: in più l'ora dell'ultima modifica lato server, usata per la sincronizzazione. */
export type StoredContact = Contact & { serverUpdatedAt: string };

export interface Repo {
  getContact(id: string): Promise<StoredContact | undefined>;
  putContact(c: StoredContact): Promise<void>;
  listByOwner(email: string, since?: string): Promise<StoredContact[]>;
  listAll(): Promise<StoredContact[]>;
  setCrm(id: string, crm: CrmInfo): Promise<void>;
  getConfig(): Promise<CrmConfig | undefined>;
  putConfig(cfg: CrmConfig): Promise<void>;
  getFairs(): Promise<FairsDoc>;
  /** null = toglie le date. */
  putFair(id: string, v: FairValidity | null): Promise<void>;
}

export interface FairsDoc {
  fairs: Record<string, FairValidity>;
  updatedAt: string;
}

export class DynamoRepo implements Repo {
  private doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });

  constructor(private contactsTable: string, private metaTable: string) {}

  async getContact(id: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.contactsTable, Key: { id } }));
    return r.Item as StoredContact | undefined;
  }

  async putContact(c: StoredContact) {
    await this.doc.send(new PutCommand({ TableName: this.contactsTable, Item: c }));
  }

  async listByOwner(email: string, since?: string) {
    const out: StoredContact[] = [];
    let ExclusiveStartKey: Record<string, any> | undefined;
    do {
      const r = await this.doc.send(new QueryCommand({
        TableName: this.contactsTable,
        IndexName: 'byOwner',
        KeyConditionExpression: since ? 'ownerEmail = :o AND serverUpdatedAt > :s' : 'ownerEmail = :o',
        ExpressionAttributeValues: since ? { ':o': email, ':s': since } : { ':o': email },
        ExclusiveStartKey,
      }));
      out.push(...((r.Items ?? []) as StoredContact[]));
      ExclusiveStartKey = r.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return out;
  }

  async listAll() {
    const out: StoredContact[] = [];
    let ExclusiveStartKey: Record<string, any> | undefined;
    do {
      const r = await this.doc.send(new ScanCommand({ TableName: this.contactsTable, ExclusiveStartKey }));
      out.push(...((r.Items ?? []) as StoredContact[]));
      ExclusiveStartKey = r.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return out;
  }

  async setCrm(id: string, crm: CrmInfo) {
    await this.doc.send(new UpdateCommand({
      TableName: this.contactsTable,
      Key: { id },
      UpdateExpression: 'SET crm = :c, serverUpdatedAt = :t',
      ConditionExpression: 'attribute_exists(id)',
      ExpressionAttributeValues: { ':c': crm, ':t': new Date().toISOString() },
    }));
  }

  async getConfig() {
    const r = await this.doc.send(new GetCommand({ TableName: this.metaTable, Key: { pk: 'crmConfig' } }));
    return r.Item?.config as CrmConfig | undefined;
  }

  async putConfig(config: CrmConfig) {
    await this.doc.send(new PutCommand({ TableName: this.metaTable, Item: { pk: 'crmConfig', config } }));
  }

  async getFairs(): Promise<FairsDoc> {
    const r = await this.doc.send(new GetCommand({ TableName: this.metaTable, Key: { pk: 'fairs' } }));
    return { fairs: r.Item?.fairs ?? {}, updatedAt: r.Item?.updatedAt ?? '' };
  }

  async putFair(id: string, v: FairValidity | null) {
    const now = new Date().toISOString();
    // Un solo documento con tutte le fiere: si crea se manca, poi si aggiorna la singola voce.
    await this.doc.send(new UpdateCommand({
      TableName: this.metaTable,
      Key: { pk: 'fairs' },
      UpdateExpression: 'SET fairs = if_not_exists(fairs, :empty), updatedAt = :t',
      ExpressionAttributeValues: { ':empty': {}, ':t': now },
    }));
    await this.doc.send(new UpdateCommand({
      TableName: this.metaTable,
      Key: { pk: 'fairs' },
      UpdateExpression: v ? 'SET fairs.#id = :v' : 'REMOVE fairs.#id',
      ExpressionAttributeNames: { '#id': id },
      ExpressionAttributeValues: v ? { ':v': v } : undefined,
    }));
  }
}
