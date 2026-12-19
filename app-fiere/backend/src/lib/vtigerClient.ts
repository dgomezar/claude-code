import { createHash } from 'node:crypto';

export interface VtigerCredentials {
  /** Indirizzo base, es. https://crm.morettiforni.com/vtigercrm */
  url: string;
  username: string;
  /** Access key dell'utente Vtiger (Preferenze utente), non la password. */
  accessKey: string;
}

export class VtigerError extends Error {
  constructor(public code: string, message: string) {
    super(`${code}: ${message}`);
  }
}

type Fetch = typeof fetch;

/** Client minimo per il webservice REST di Vtiger (webservice.php). */
export class VtigerClient {
  private session?: string;
  /** Id webservice dell'utente Vtiger usato dall'app (es. "19x12"). */
  userId?: string;

  constructor(private creds: VtigerCredentials, private fetchFn: Fetch = fetch, private timeoutMs = 15000) {}

  private get endpoint() {
    return `${this.creds.url.replace(/\/+$/, '')}/webservice.php`;
  }

  private async call(method: 'GET' | 'POST', params: Record<string, string>): Promise<any> {
    const body = new URLSearchParams(params).toString();
    const url = method === 'GET' ? `${this.endpoint}?${body}` : this.endpoint;
    const res = await this.fetchFn(url, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : undefined,
      body: method === 'POST' ? body : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new VtigerError('HTTP_' + res.status, `Risposta non valida da Vtiger: ${text.slice(0, 200)}`);
    }
    if (!json.success) throw new VtigerError(json.error?.code ?? 'UNKNOWN', json.error?.message ?? 'Errore Vtiger');
    return json.result;
  }

  async ensureLogin(): Promise<void> {
    if (!this.session) await this.login();
  }

  async login(): Promise<void> {
    const { token } = await this.call('GET', { operation: 'getchallenge', username: this.creds.username });
    const accessKey = createHash('md5').update(token + this.creds.accessKey).digest('hex');
    const result = await this.call('POST', { operation: 'login', username: this.creds.username, accessKey });
    this.session = result.sessionName;
    this.userId = result.userId;
  }

  /** Esegue una chiamata autenticata; se la sessione è scaduta rifà il login una volta. */
  private async authed(method: 'GET' | 'POST', params: Record<string, string>): Promise<any> {
    if (!this.session) await this.login();
    try {
      return await this.call(method, { ...params, sessionName: this.session! });
    } catch (e) {
      if (e instanceof VtigerError && /INVALID_SESSIONID|AUTH_REQUIRED|SESSION_EXPIRED/i.test(e.code)) {
        await this.login();
        return this.call(method, { ...params, sessionName: this.session! });
      }
      throw e;
    }
  }

  describe(elementType: string): Promise<any> {
    return this.authed('GET', { operation: 'describe', elementType });
  }

  query(q: string): Promise<any[]> {
    return this.authed('GET', { operation: 'query', query: q });
  }

  /** Vtiger restituisce al massimo 100 righe per query: scorre le pagine. `q` senza LIMIT e senza ";". */
  async queryAll(q: string, max = 2000): Promise<any[]> {
    const out: any[] = [];
    for (let offset = 0; offset < max; offset += 100) {
      const page = await this.query(`${q} LIMIT ${offset}, 100;`);
      out.push(...page);
      if (page.length < 100) break;
    }
    return out;
  }

  create(elementType: string, element: Record<string, string>): Promise<any> {
    return this.authed('POST', { operation: 'create', elementType, element: JSON.stringify(element) });
  }

  /** Aggiorna solo i campi passati (a differenza di "update" che richiede il record completo). */
  revise(element: Record<string, string> & { id: string }): Promise<any> {
    return this.authed('POST', { operation: 'revise', element: JSON.stringify(element) });
  }
}

/** Le stringhe nelle query Vtiger vanno tra apici singoli: si raddoppiano quelli interni. */
export function vtQuote(v: string): string {
  return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}
