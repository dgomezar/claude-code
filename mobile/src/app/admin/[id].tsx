import { FIELDS, SECTIONS } from '@app-fiere/shared';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBadges } from '../../components/StatusBadges';
import { Banner, Button, Card } from '../../components/ui';
import { adminCache } from '../../lib/adminCache';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { notify } from '../../lib/confirm';
import { useData } from '../../lib/data';
import { formatDate, formatDateTime, optionLabel } from '../../lib/format';
import { colors, space } from '../../lib/theme';

/** Dettaglio in sola lettura di una scheda di qualsiasi commerciale, con reinvio a Vtiger. */
export default function AdminContact() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { session } = useAuth();
  const { config } = useData();
  const [busy, setBusy] = useState(false);
  const c = adminCache.get(id);
  if (!c) return <Banner text="404" tone="danger" />;

  async function resync() {
    setBusy(true);
    try {
      await api.admin.resync(c!.id);
      notify(t('admin.resyncDone'));
    } catch (e: any) {
      notify(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={s.content}>
      <Card style={{ gap: space.sm }}>
        <StatusBadges contact={c} />
        <Text style={s.meta}>{t('form.owner', { name: `${c.ownerName} (${c.ownerEmail})` })}</Text>
        <Text style={s.meta}>{t('form.lastEdit', { date: formatDateTime(c.updatedAt, lang) })}</Text>
        {c.crm?.recordId ? <Text style={s.meta}>{t('form.inCrm')}: {c.crm.recordId}</Text> : null}
        {c.crm?.error ? <Text style={s.err}>{t('form.crmError', { error: c.crm.error })}</Text> : null}
        {!session?.demo && (c.status === 'ready' || c.crm?.recordId) ? (
          <Button title={t('admin.resync')} variant="secondary" onPress={resync} loading={busy} />
        ) : null}
      </Card>
      {SECTIONS.map((section) => (
        <View key={section} style={{ gap: space.sm }}>
          <Text style={s.section}>{t(`form.sections.${section}`)}</Text>
          <Card style={{ gap: space.md }}>
            {FIELDS.filter((f) => f.section === section).map((f) => {
              const v = c.values[f.key];
              let text: string;
              if (f.type === 'checkbox') text = v === true ? '✓' : '—';
              else if (Array.isArray(v)) text = v.length ? v.map((x) => optionLabel(f, x, t, lang, config)).join(', ') : '—';
              else if (typeof v === 'string' && v) text = f.type === 'date' ? formatDate(v, lang)
                : f.type === 'campaign' ? (c.campaignName || optionLabel(f, v, t, lang, config)) : optionLabel(f, v, t, lang, config);
              else text = '—';
              return (
                <View key={f.key} style={s.kv}>
                  <Text style={s.k}>{t(`fields.${f.key}`)}</Text>
                  <Text style={s.v} selectable>{text}</Text>
                </View>
              );
            })}
          </Card>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { padding: space.lg, gap: space.md, paddingBottom: 60, maxWidth: 760, width: '100%', alignSelf: 'center' },
  section: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: space.xs },
  meta: { fontSize: 13, color: colors.muted },
  err: { fontSize: 13, color: colors.danger },
  kv: { gap: 2 },
  k: { fontSize: 13, color: colors.muted },
  v: { fontSize: 16, color: colors.text },
});
