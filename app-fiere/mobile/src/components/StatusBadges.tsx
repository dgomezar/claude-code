import { exportState, type Contact, type LocalContact } from '@app-fiere/shared';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Badge, type Tone } from './ui';

const EXPORT_TONE: Record<string, Tone> = { exported: 'success', modified: 'warning' };

/** Bozza/Completa + "da sincronizzare"; per l'admin anche Esportata / Modificata dopo l'export. */
export function StatusBadges({ contact, showExport }: { contact: LocalContact | Contact; showExport?: boolean }) {
  const { t } = useTranslation();
  const local = contact as LocalContact;
  const exp = exportState(contact);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      <Badge label={t(`status.${contact.status}`)} tone={contact.status === 'ready' ? 'success' : 'warning'} />
      {showExport && exp !== 'new' ? <Badge label={t(`status.exp_${exp}`)} tone={EXPORT_TONE[exp]} /> : null}
      {local.dirty ? <Badge label={t('status.unsynced')} tone="info" /> : null}
    </View>
  );
}
