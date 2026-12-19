import { FIELDS, SECTIONS } from '@app-fiere/shared';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SignatureView } from '../../components/SignaturePad';
import { StatusBadges } from '../../components/StatusBadges';
import { Banner, Card } from '../../components/ui';
import { adminCache } from '../../lib/adminCache';
import { useData } from '../../lib/data';
import { formatDate, formatDateTime, optionLabel } from '../../lib/format';
import { colors, space } from '../../lib/theme';

/** Dettaglio in sola lettura di una scheda di qualsiasi commerciale. */
export default function AdminContact() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { config } = useData();
  const c = adminCache.get(id);
  if (!c) return <Banner text="404" tone="danger" />;

  return (
    <ScrollView contentContainerStyle={s.content}>
      <Card style={{ gap: space.sm }}>
        <StatusBadges contact={c} showExport />
        <Text style={s.meta}>{t('form.owner', { name: `${c.ownerName} (${c.ownerEmail})` })}</Text>
        <Text style={s.meta}>{t('form.lastEdit', { date: formatDateTime(c.updatedAt, lang) })}</Text>
        {c.exportedAt ? <Text style={s.meta}>{t('form.exportedOn', { date: formatDateTime(c.exportedAt, lang) })}</Text> : null}
      </Card>
      <View style={{ gap: space.sm }}>
        <Text style={s.section}>{t('form.signature')}</Text>
        <Card style={{ gap: space.sm }}>
          {c.signature ? (
            <>
              <SignatureView value={c.signature} />
              <Text style={s.meta}>{t('form.signedOn', { date: formatDateTime(c.signature.signedAt, lang) })}</Text>
            </>
          ) : <Text style={s.meta}>{t('form.notSigned')}</Text>}
        </Card>
      </View>
      {SECTIONS.map((section) => (
        <View key={section} style={{ gap: space.sm }}>
          <Text style={s.section}>{t(`form.sections.${section}`)}</Text>
          <Card style={{ gap: space.md }}>
            {FIELDS.filter((f) => f.section === section && !f.hidden).map((f) => {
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
  kv: { gap: 2 },
  k: { fontSize: 13, color: colors.muted },
  v: { fontSize: 16, color: colors.text },
});
