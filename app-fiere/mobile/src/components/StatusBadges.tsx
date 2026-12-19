import type { Contact, LocalContact } from '@app-fiere/shared';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Badge, type Tone } from './ui';

const CRM_TONE: Record<string, Tone> = { none: 'neutral', pending: 'info', synced: 'success', error: 'danger' };

/** Bozza/Completa + stato dell'invio a Vtiger + "da sincronizzare". */
export function StatusBadges({ contact }: { contact: LocalContact | Contact }) {
  const { t } = useTranslation();
  const crm = contact.crm?.status ?? 'none';
  const local = contact as LocalContact;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      <Badge label={t(`status.${contact.status}`)} tone={contact.status === 'ready' ? 'success' : 'warning'} />
      {contact.status === 'ready' || crm !== 'none' ? <Badge label={t(`status.crm_${crm}`)} tone={CRM_TONE[crm]} /> : null}
      {local.dirty ? <Badge label={t('status.unsynced')} tone="info" /> : null}
    </View>
  );
}
