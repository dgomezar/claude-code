import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { VtigerClient, type VtigerCredentials } from './lib/vtigerClient';

let cached: { client: VtigerClient; at: number } | undefined;

/** Credenziali Vtiger da Secrets Manager, tenute in memoria per 10 minuti (così una rotazione si applica presto). */
export async function getVtiger(): Promise<VtigerClient> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.client;
  const sm = new SecretsManagerClient({});
  const r = await sm.send(new GetSecretValueCommand({ SecretId: process.env.VTIGER_SECRET_ARN! }));
  const creds = JSON.parse(r.SecretString ?? '{}') as VtigerCredentials;
  if (!creds.url || !creds.username || !creds.accessKey || creds.accessKey === 'DA-COMPILARE') {
    throw new Error('Credenziali Vtiger mancanti: compilare il secret in AWS Secrets Manager');
  }
  cached = { client: new VtigerClient(creds), at: Date.now() };
  return cached.client;
}
