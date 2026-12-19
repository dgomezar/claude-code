/**
 * Configurazione dell'app (file mobile/.env, variabili EXPO_PUBLIC_*).
 * Se l'indirizzo dell'API non è impostato l'app parte in modalità demo: tutto resta sul telefono.
 */
export const env = {
  apiUrl: (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, ''),
  tenantId: process.env.EXPO_PUBLIC_ENTRA_TENANT_ID ?? '',
  clientId: process.env.EXPO_PUBLIC_ENTRA_CLIENT_ID ?? '',
};

export const isConfigured = !!(env.apiUrl && env.tenantId && env.clientId);
