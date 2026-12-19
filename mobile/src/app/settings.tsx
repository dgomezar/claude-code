import Constants from 'expo-constants';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PickerModal } from '../components/PickerModal';
import { Badge, Button, Card } from '../components/ui';
import { LANGUAGE_NAMES, LANGUAGES, type Language } from '../i18n';
import { useAuth } from '../lib/auth';
import { confirm } from '../lib/confirm';
import { useData } from '../lib/data';
import { formatDate, formatDateTime } from '../lib/format';
import { colors, space } from '../lib/theme';

export default function Settings() {
  const { t, i18n } = useTranslation();
  const { session, signOut } = useAuth();
  const { config, settings, updateSettings, sync, syncNow, pendingCount } = useData();
  const [fairOpen, setFairOpen] = useState(false);
  const lang = i18n.language;
  const activeFair = config?.campaigns.find((c) => c.id === settings.activeCampaignId);

  async function onSignOut() {
    const msg = pendingCount > 0 ? t('settings.signOutUnsynced', { count: pendingCount }) : '';
    if (await confirm(t('settings.signOutTitle'), msg, t('settings.signOut'), t('common.cancel'), true)) await signOut();
  }

  return (
    <ScrollView contentContainerStyle={s.content}>
      <Text style={s.section}>{t('settings.activeFair')}</Text>
      <Card style={{ gap: space.sm }}>
        <Pressable onPress={() => setFairOpen(true)} style={s.rowBtn}>
          <Text style={s.value} numberOfLines={2}>{activeFair?.name ?? t('settings.noActiveFair')}</Text>
          <Text style={s.chevron}>›</Text>
        </Pressable>
        <Text style={s.hint}>{t('settings.activeFairHint')}</Text>
      </Card>

      <Text style={s.section}>{t('settings.language')}</Text>
      <Card style={{ gap: 0, paddingVertical: space.sm }}>
        {([null, ...LANGUAGES] as (Language | null)[]).map((l) => (
          <Pressable key={l ?? 'auto'} style={s.option} onPress={() => updateSettings({ language: l })}>
            <Text style={s.value}>{l ? LANGUAGE_NAMES[l] : t('settings.languageAuto')}</Text>
            {settings.language === l ? <Text style={s.check}>✓</Text> : null}
          </Pressable>
        ))}
      </Card>

      <Text style={s.section}>{t('settings.account')}</Text>
      <Card style={{ gap: space.sm }}>
        <Text style={s.value}>{session?.name}</Text>
        <Text style={s.hint}>{session?.email}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {session?.isAdmin ? <Badge label="Admin" tone="info" /> : null}
          {session?.demo ? <Badge label={t('settings.demoMode')} tone="warning" /> : null}
        </View>
        {!session?.demo ? (
          <>
            <Text style={s.hint}>
              {sync.lastSyncAt ? t('sync.last', { time: formatDateTime(sync.lastSyncAt, lang) }) : ''}
            </Text>
            <Text style={s.hint}>
              {config?.updatedAt ? t('settings.crmData', { date: formatDate(config.updatedAt.slice(0, 10), lang) }) : t('settings.crmDataNever')}
            </Text>
            <Button title={t('sync.now')} variant="secondary" onPress={syncNow} loading={sync.syncing} />
          </>
        ) : null}
        <Button title={t('settings.signOut')} variant="danger" onPress={onSignOut} />
      </Card>

      <Text style={s.version}>{t('settings.version', { version: Constants.expoConfig?.version ?? '' })}</Text>

      <PickerModal
        visible={fairOpen}
        title={t('settings.activeFair')}
        searchable
        options={(config?.campaigns ?? []).map((c) => ({ value: c.id, label: c.closingDate ? `${c.name} (${formatDate(c.closingDate, lang)})` : c.name }))}
        selected={settings.activeCampaignId ? [settings.activeCampaignId] : []}
        onChange={(v) => updateSettings({ activeCampaignId: v[0] ?? null })}
        onClose={() => setFairOpen(false)}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { padding: space.lg, gap: space.sm, paddingBottom: 60, maxWidth: 640, width: '100%', alignSelf: 'center' },
  section: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: space.md, marginLeft: space.xs },
  rowBtn: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 },
  value: { flex: 1, fontSize: 16, color: colors.text, fontWeight: '500' },
  hint: { fontSize: 13, color: colors.muted },
  chevron: { fontSize: 24, color: colors.muted },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  check: { fontSize: 18, color: colors.primary, fontWeight: '700' },
  version: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: space.lg },
});
