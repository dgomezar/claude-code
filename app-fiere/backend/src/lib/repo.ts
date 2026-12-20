import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Campaign, Contact, Goals, KnownUser, PrivacyNotice } from '@app-fiere/shared';

/** Scheda salvata: in più l'ora dell'ultima modifica lato server, usata per la sincronizzazione. */
export type StoredContact = Contact & { serverUpdatedAt: string };

export interface Repo {
  getContact(id: string): Promise<StoredContact | undefined>;
  putContact(c: StoredContact): Promise<void>;
  listByOwner(email: string, since?: string): Promise<StoredContact[]>;
  listAll(): Promise<StoredContact[]>;
  /** Segna le schede come esportate (e le fa risincronizzare sui telefoni). */
  markExported(ids: string[], at: string): Promise<void>;
  listFairs(): Promise<{ fairs: Campaign[]; updatedAt: string }>;
  putFair(c: Campaign): Promise<void>;
  deleteFair(id: string): Promise<void>;
  getPrivacy(): Promise<PrivacyNotice | undefined>;
  putPrivacy(p: PrivacyNotice): Promise<void>;
  getGoals(): Promise<Goals>;
  /** email = '*' per l'obiettivo generale; goal = null toglie l'obiettivo personalizzato. */
  putGoal(email: string, goal: number | null): Promise<void>;
  listUsers(): Promise<KnownUser[]>;
  getUser(email: string): Promise<KnownUser | undefined>;
  putUser(u: KnownUser): Promise<void>;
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

  async markExported(ids: string[], at: string) {
    for (const id of ids) {
      await this.doc.send(new UpdateCommand({
        TableName: this.contactsTable,
        Key: { id },
        UpdateExpression: 'SET exportedAt = :t, serverUpdatedAt = :t',
        ConditionExpression: 'attribute_exists(id)',
        ExpressionAttributeValues: { ':t': at },
      }));
    }
  }

  async listFairs() {
    const r = await this.doc.send(new QueryCommand({
      TableName: this.metaTable,
      KeyConditionExpression: 'pk = :p',
      ExpressionAttributeValues: { ':p': 'fair' },
    }));
    const items = r.Items ?? [];
    const updatedAt = items.reduce((m, i) => (i.updatedAt > m ? i.updatedAt : m), '');
    const marker = await this.doc.send(new GetCommand({ TableName: this.metaTable, Key: { pk: 'fairsChanged', sk: '-' } }));
    const changed = (marker.Item?.at as string | undefined) ?? '';
    return {
      fairs: items.map((i) => ({ id: i.sk, name: i.name, validFrom: i.validFrom, validTo: i.validTo })),
      updatedAt: changed > updatedAt ? changed : updatedAt,
    };
  }

  async putFair(c: Campaign) {
    await this.doc.send(new PutCommand({
      TableName: this.metaTable,
      Item: { pk: 'fair', sk: c.id, name: c.name, validFrom: c.validFrom, validTo: c.validTo, updatedAt: new Date().toISOString() },
    }));
  }

  async deleteFair(id: string) {
    await this.doc.send(new DeleteCommand({ TableName: this.metaTable, Key: { pk: 'fair', sk: id } }));
    // Così anche un'eliminazione cambia la data della configurazione e i telefoni la riscaricano.
    await this.doc.send(new PutCommand({ TableName: this.metaTable, Item: { pk: 'fairsChanged', sk: '-', at: new Date().toISOString() } }));
  }

  private async queryMeta(pk: string) {
    const items: Record<string, any>[] = [];
    let start: Record<string, any> | undefined;
    do {
      const r = await this.doc.send(new QueryCommand({
        TableName: this.metaTable, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': pk }, ExclusiveStartKey: start,
      }));
      items.push(...(r.Items ?? []));
      start = r.LastEvaluatedKey;
    } while (start);
    return items;
  }

  async getPrivacy(): Promise<PrivacyNotice | undefined> {
    const r = await this.doc.send(new GetCommand({ TableName: this.metaTable, Key: { pk: 'privacy', sk: '-' } }));
    return r.Item ? { title: r.Item.title, text: r.Item.text, updatedAt: r.Item.updatedAt } : undefined;
  }

  async putPrivacy(p: PrivacyNotice) {
    await this.doc.send(new PutCommand({ TableName: this.metaTable, Item: { pk: 'privacy', sk: '-', ...p } }));
  }

  async getGoals(): Promise<Goals> {
    const goals: Goals = { default: 0, byEmail: {} };
    for (const i of await this.queryMeta('goal')) {
      if (i.sk === '*') goals.default = i.goal;
      else goals.byEmail[i.sk] = i.goal;
    }
    return goals;
  }

  async putGoal(email: string, goal: number | null) {
    const Key = { pk: 'goal', sk: email };
    if (goal === null) await this.doc.send(new DeleteCommand({ TableName: this.metaTable, Key }));
    else await this.doc.send(new PutCommand({ TableName: this.metaTable, Item: { ...Key, goal } }));
  }

  async listUsers(): Promise<KnownUser[]> {
    return (await this.queryMeta('user')).map((i) => ({ email: i.sk, name: i.name, lastSeen: i.lastSeen }));
  }

  async getUser(email: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.metaTable, Key: { pk: 'user', sk: email } }));
    return r.Item ? { email: r.Item.sk, name: r.Item.name, lastSeen: r.Item.lastSeen } : undefined;
  }

  async putUser(u: KnownUser) {
    await this.doc.send(new PutCommand({ TableName: this.metaTable, Item: { pk: 'user', sk: u.email, name: u.name, lastSeen: u.lastSeen } }));
  }
}
