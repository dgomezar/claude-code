export type FieldValue = string | string[] | boolean | null;
export type ContactValues = Record<string, FieldValue>;

/** draft = bozza (si può salvare incompleta) · ready = completa, da inviare al CRM. */
export type ContactStatus = 'draft' | 'ready';

/** Stato dell'invio a Vtiger, gestito dal backend. */
export type CrmStatus = 'none' | 'pending' | 'synced' | 'error';

export interface CrmInfo {
  status: CrmStatus;
  /** Id webservice del record Schedafiera in Vtiger (es. "54x1234"). */
  recordId?: string;
  error?: string;
  syncedAt?: string;
}

export interface Contact {
  /** UUID generato sul telefono. Va in Vtiger come IdImportato (cf_1542): evita doppioni. */
  id: string;
  values: ContactValues;
  status: ContactStatus;
  /** Nome della fiera, copiato per la visualizzazione offline e i report. */
  campaignName?: string;
  ownerEmail: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
  crm?: CrmInfo;
}

export interface Campaign {
  /** Id webservice Vtiger, es. "1x456". */
  id: string;
  name: string;
  type?: string;
  status?: string;
  closingDate?: string;
  /** Validità della fiera (AAAA-MM-GG, inclusi), impostata dall'admin: in quei giorni è la fiera attiva sui telefoni. */
  validFrom?: string;
  validTo?: string;
}

/** Date di validità di una fiera, salvate nel backend (non in Vtiger). */
export interface FairValidity {
  validFrom: string;
  validTo: string;
}

export interface Assignee {
  /** Id webservice Vtiger: utenti "19xN", gruppi "20xN". */
  id: string;
  name: string;
  kind: 'user' | 'group';
  email?: string;
}

/** Dati di configurazione scaricati dal CRM tramite il backend e salvati in cache sul telefono. */
export interface CrmConfig {
  /** Valori dei menu a tendina, per nome tecnico del campo Vtiger. */
  picklists: Record<string, string[]>;
  campaigns: Campaign[];
  assignees: Assignee[];
  updatedAt: string;
}

export interface Me {
  email: string;
  name: string;
  isAdmin: boolean;
  /** Id Vtiger dell'utente con la stessa email, se esiste. */
  crmUserId?: string;
  /** Data dell'ultima modifica a liste/fiere: se cambia, il telefono riscarica la configurazione. */
  configUpdatedAt?: string;
}

export interface ContactsPage {
  contacts: Contact[];
  /** Da passare come `since` alla richiesta successiva. */
  serverTime: string;
}

export interface CountBucket { key: string; count: number }

export interface AdminStats {
  total: number;
  byStatus: Record<string, number>;
  byCrmStatus: Record<string, number>;
  byCampaign: CountBucket[];
  byOwner: CountBucket[];
  byCountry: CountBucket[];
  byProductLine: CountBucket[];
  byCategory: CountBucket[];
  byDay: CountBucket[];
  actions: Record<string, number>;
  marketingConsent: Record<string, number>;
}
