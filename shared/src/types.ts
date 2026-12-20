import type { PrivacyNotice } from './privacy';
import type { Signature } from './signature';

export type FieldValue = string | string[] | boolean | null;
export type ContactValues = Record<string, FieldValue>;

/** draft = bozza (si può salvare incompleta) · ready = completa, pronta per l'export verso il CRM. */
export type ContactStatus = 'draft' | 'ready';

/** Stato rispetto all'export CSV: mai esportata, esportata, modificata dopo l'ultimo export. */
export type ExportState = 'new' | 'exported' | 'modified';

export interface Contact {
  /** UUID generato sul telefono. Va nel CSV come IdImportato: in Vtiger permette di riconoscere i doppioni. */
  id: string;
  values: ContactValues;
  status: ContactStatus;
  /** Nome della fiera, copiato per la visualizzazione offline, i report e il CSV. */
  campaignName?: string;
  ownerEmail: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
  /** Ultima volta che la scheda è finita in un CSV esportato dall'admin. */
  exportedAt?: string;
  /** Firma del cliente sull'informativa privacy (facoltativa). */
  signature?: Signature;
  /** Versione del testo privacy mostrato quando la scheda è stata salvata (data di modifica del testo). */
  privacyVersion?: string;
}

/** Fiera creata dall'admin nell'app. Nei giorni "dal – al" è la fiera attiva sui telefoni. */
export interface Campaign {
  id: string;
  name: string;
  /** AAAA-MM-GG, inclusi. */
  validFrom?: string;
  validTo?: string;
}

export interface FairValidity {
  validFrom: string;
  validTo: string;
}

/** Configurazione scaricata dal server e salvata in cache sul telefono. */
export interface AppConfig {
  campaigns: Campaign[];
  /** Testo privacy approvato; assente = l'app mostra il testo provvisorio con l'avviso rosso. */
  privacy?: PrivacyNotice;
  updatedAt: string;
}

export interface Me {
  email: string;
  name: string;
  isAdmin: boolean;
  /** Data dell'ultima modifica alle fiere: se cambia, il telefono riscarica la configurazione. */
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
  /** Solo schede complete: new / exported / modified. */
  byExport: Record<string, number>;
  byCampaign: CountBucket[];
  byOwner: CountBucket[];
  byCountry: CountBucket[];
  byProductLine: CountBucket[];
  byCategory: CountBucket[];
  byDay: CountBucket[];
  actions: Record<string, number>;
  marketingConsent: Record<string, number>;
}
