import { useTranslation } from 'react-i18next';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/data';
import { Banner } from './ui';

/** Avvisi in cima alla lista: offline, schede da inviare, sessione scaduta, errori. */
export function SyncBanner() {
  const { t } = useTranslation();
  const { session, signIn } = useAuth();
  const { sync, pendingCount, syncNow } = useData();
  if (session?.demo) return <Banner text={t('sync.demo')} tone="warning" />;
  if (sync.needsReauth) return <Banner text={t('sync.sessionExpired')} tone="danger" action={t('login.signIn')} onAction={signIn} />;
  if (!sync.online) return <Banner text={t('sync.offline')} tone="warning" />;
  if (sync.syncing) return <Banner text={t('sync.syncing')} tone="info" />;
  if (sync.error) return <Banner text={t('sync.failed', { error: sync.error })} tone="danger" action={t('common.retry')} onAction={syncNow} />;
  if (pendingCount > 0) return <Banner text={t('sync.pending', { count: pendingCount })} tone="info" action={t('sync.now')} onAction={syncNow} />;
  return null;
}
