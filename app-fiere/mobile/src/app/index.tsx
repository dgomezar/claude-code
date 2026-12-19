import type { LocalContact } from '@app-fiere/shared';
import { Link, router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GoalCard } from '../components/GoalCard';
import { StatusBadges } from '../components/StatusBadges';
import { SyncBanner } from '../components/SyncBanner';
import { Segmented } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/data';
import { fairLabel, formatDate } from '../lib/format';
import { colors, radius, space } from '../lib/theme';

type Filter = 'all' | 'draft' | 'ready';

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

export default function ContactList() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const { contacts, sync, syncNow, loaded, activeFair, activeFairAuto, progress } = useData();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [onlyFair, setOnlyFair] = useState(false);


  const data = useMemo(() => {
    const s = q.trim().toLowerCase();
    return contacts.filter((c) => {
      if (filter !== 'all' && c.status !== filter) return false;
      if (onlyFair && activeFair && c.values.campaign !== activeFair.id) return false;
      if (!s) return true;
      return ['company', 'firstName', 'lastName', 'email', 'city', 'phone'].some((k) => str(c.values[k]).toLowerCase().includes(s));
    });
  }, [contacts, q, filter, onlyFair, activeFair]);

  if (!session) return null;
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: space.lg }}>
              {session?.isAdmin ? (
                <Link href="/admin" asChild><Pressable hitSlop={10}><Text style={s.headerBtn}>{t('nav.admin')}</Text></Pressable></Link>
              ) : null}
              <Link href="/settings" asChild><Pressable hitSlop={10} accessibilityLabel={t('nav.settings')}><Text style={s.headerIcon}>⚙︎</Text></Pressable></Link>
            </View>
          ),
        }}
      />
      <SyncBanner />
      <View style={s.top}>
        <GoalCard contacts={contacts} progress={progress} />
        <Pressable style={s.fair} onPress={() => router.push('/settings')}>
          <Text style={s.fairLabel}>{t('settings.activeFair')}</Text>
          <Text style={s.fairName} numberOfLines={1}>{activeFair ? fairLabel(activeFair, i18n.language) : t('settings.noOpenFair')}</Text>
          {activeFair ? <Text style={s.fairMode}>{activeFairAuto ? t('settings.fairAutoActive') : t('settings.fairManual')}</Text> : null}
        </Pressable>
        <TextInput
          style={s.search}
          placeholder={t('list.search')}
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[{ value: 'all', label: t('list.all') }, { value: 'draft', label: t('list.drafts') }, { value: 'ready', label: t('list.ready') }]}
        />
        {activeFair ? (
          <Pressable onPress={() => setOnlyFair(!onlyFair)} style={s.toggle}>
            <Text style={s.toggleText}>{onlyFair ? '☑' : '☐'}  {t('list.onlyFair')}</Text>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={data}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.md, maxWidth: 900, width: '100%', alignSelf: 'center' }}
        refreshControl={session?.demo ? undefined : <RefreshControl refreshing={sync.syncing} onRefresh={syncNow} tintColor={colors.primary} />}
        renderItem={({ item }) => <Row c={item} lang={i18n.language} />}
        ListEmptyComponent={!loaded ? <ActivityIndicator color={colors.primary} /> : (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{t('list.empty')}</Text>
            <Text style={s.emptyText}>{t('list.emptyHint')}</Text>
          </View>
        )}
      />
      <Pressable
        style={[s.fab, { bottom: insets.bottom + space.xl }]}
        onPress={() => router.push('/contact/new')}
        accessibilityRole="button"
        accessibilityLabel={t('nav.newContact')}
      >
        <Text style={s.fabText}>＋</Text>
      </Pressable>
    </View>
  );
}

function Row({ c, lang }: { c: LocalContact; lang: string }) {
  const v = c.values;
  const name = [str(v.firstName), str(v.lastName)].filter(Boolean).join(' ');
  const company = str(v.company);
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && { opacity: 0.85 }]} onPress={() => router.push(`/contact/${c.id}`)}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.company} numberOfLines={1}>{company || name || '—'}</Text>
        {company && name ? <Text style={s.name} numberOfLines={1}>{name}</Text> : null}
        <Text style={s.meta} numberOfLines={1}>
          {[c.campaignName, formatDate(str(v.date), lang), str(v.city)].filter(Boolean).join(' · ')}
        </Text>
        <StatusBadges contact={c} />
      </View>
      <Text style={s.chevron}>›</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  headerBtn: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  headerIcon: { color: colors.primary, fontSize: 22 },
  top: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, maxWidth: 900, width: '100%', alignSelf: 'center' },
  fair: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.md },
  fairLabel: { fontSize: 12, color: colors.primaryDark, fontWeight: '600', textTransform: 'uppercase' },
  fairName: { fontSize: 16, color: colors.text, fontWeight: '700' },
  fairMode: { fontSize: 12, color: colors.muted },
  search: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text },
  toggle: { paddingVertical: 4 },
  toggleText: { fontSize: 14, color: colors.text },
  row: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  company: { fontSize: 17, fontWeight: '700', color: colors.text },
  name: { fontSize: 15, color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  chevron: { fontSize: 24, color: colors.muted },
  empty: { alignItems: 'center', padding: space.xl, gap: space.sm },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  emptyText: { fontSize: 15, color: colors.muted, textAlign: 'center' },
  fab: {
    position: 'absolute', right: space.xl, width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', elevation: 6,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
  },
  fabText: { color: '#fff', fontSize: 32, lineHeight: 36, fontWeight: '400' },
});
