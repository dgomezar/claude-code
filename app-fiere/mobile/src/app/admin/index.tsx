import { computeStats, contactsToCsv, FIELD_BY_KEY, needsExport, todayIso, type AdminStats, type Contact, type CountBucket } from '@app-fiere/shared';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { FairsAdmin } from '../../components/FairsAdmin';
import { PrivacyAdmin } from '../../components/PrivacyAdmin';
import { UsersAdmin } from '../../components/UsersAdmin';
import { PickerModal } from '../../components/PickerModal';
import { StatusBadges } from '../../components/StatusBadges';
import { Banner, Button, Card, Segmented } from '../../components/ui';
import { adminCache } from '../../lib/adminCache';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { confirm, notify } from '../../lib/confirm';
import { useData } from '../../lib/data';
import { countryLabel, formatDate, optionLabel } from '../../lib/format';
import { saveCsv } from '../../lib/saveCsv';
import { colors, radius, space } from '../../lib/theme';

type Tab = 'summary' | 'contacts' | 'users' | 'fairs' | 'privacy';
type Delivery = 'download' | 'email';

export default function Admin() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { session } = useAuth();
  const { contacts: localContacts, config, markExportedLocal } = useData();
  const demo = !!session?.demo;

  const [tab, setTab] = useState<Tab>('summary');
  const [campaign, setCampaign] = useState<string | undefined>();
  const [fairOpen, setFairOpen] = useState(false);
  const [q, setQ] = useState('');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [delivery, setDelivery] = useState<Delivery>('download');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let list: Contact[];
      if (demo) {
        list = localContacts.filter((c) => !campaign || c.values.campaign === campaign);
        setStats(computeStats(list));
      } else {
        const [st, cs] = await Promise.all([api.admin.stats({ campaign }), api.admin.contacts({ campaign })]);
        setStats(st);
        list = cs.contacts;
      }
      list.forEach((c) => adminCache.set(c.id, c));
      setContacts(list);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [demo, campaign, localContacts]);

  useEffect(() => { load(); }, [load]);

  const pendingCount = (stats?.byExport.new ?? 0) + (stats?.byExport.modified ?? 0);

  /** Scarica il CSV per Vtiger; le schede incluse vengono segnate come "Esportata". */
  async function exportCsv(scope: 'pending' | 'all') {
    if (delivery === 'email' && demo) return notify(t('admin.emailDemo'));
    if (scope === 'pending' && pendingCount === 0) return notify(t('admin.exportNone'));
    if (scope === 'all' && !(await confirm(t('admin.exportAllTitle'), t('admin.exportAllBody'), t('admin.export'), t('common.cancel')))) return;
    setExporting(true);
    try {
      if (delivery === 'email') {
        const r = await api.admin.emailCsv({ campaign, scope });
        notify(r.count === 0 ? t('admin.exportNone') : t('admin.emailSent', { count: r.count, email: r.sentTo }));
        load();
        return;
      }
      let csv: string;
      let count: number;
      if (demo) {
        const rows = contacts.filter((c) => c.status === 'ready' && !c.deleted && (scope === 'all' || needsExport(c)));
        csv = contactsToCsv(rows, { campaigns: config?.campaigns, importedBy: 'AppFiere demo' });
        count = rows.length;
        await markExportedLocal(rows.map((c) => c.id));
      } else {
        ({ csv, count } = await api.admin.exportCsv({ campaign, scope }));
      }
      if (count === 0) return notify(t('admin.exportNone'));
      await saveCsv(csv, `schede-fiera-${todayIso()}.csv`);
      notify(t('admin.exportDone', { count }));
      if (!demo) load();
    } catch (e: any) {
      notify(e?.code === 'email_not_configured' ? t('admin.emailNotConfigured') : e?.message ?? String(e));
    } finally {
      setExporting(false);
    }
  }

  const fairName = campaign ? config?.campaigns.find((c) => c.id === campaign)?.name ?? campaign : t('admin.allFairs');

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return contacts;
    return contacts.filter((c) => ['company', 'firstName', 'lastName', 'email', 'city'].some((k) => {
      const v = c.values[k];
      return typeof v === 'string' && v.toLowerCase().includes(s);
    }) || c.ownerName.toLowerCase().includes(s));
  }, [contacts, q]);

  if (!session?.isAdmin) return <Banner text={t('admin.notAdmin')} tone="danger" />;

  const header = (
    <View style={{ gap: space.md }}>
      {!config?.privacy && tab !== 'privacy' ? <Banner text={t('admin.privacyPlaceholder')} tone="danger" action={t('admin.privacyEdit')} onAction={() => setTab('privacy')} /> : null}
      {demo ? <Banner text={t('admin.demoNote')} tone="warning" /> : null}
      <View style={s.toolbar}>
        <Pressable style={s.filter} onPress={() => setFairOpen(true)}>
          <Text style={s.filterText} numberOfLines={1}>{fairName}</Text>
          <Text style={s.chevron}>▾</Text>
        </Pressable>
      </View>
      <Segmented<Delivery>
        value={delivery}
        onChange={setDelivery}
        options={[{ value: 'download', label: t('admin.deliveryDownload') }, { value: 'email', label: t('admin.deliveryEmail') }]}
      />
      {delivery === 'email' ? <Text style={s.meta}>{t('admin.emailHint', { email: session?.email ?? '' })}</Text> : null}
      <View style={s.toolbar}>
        <Button title={t('admin.exportPending', { count: pendingCount })} onPress={() => exportCsv('pending')} loading={exporting} style={{ flexGrow: 1 }} />
        <Button title={t('admin.exportAll')} variant="secondary" onPress={() => exportCsv('all')} disabled={exporting} style={{ flexGrow: 1 }} />
      </View>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'summary', label: t('admin.summary') }, { value: 'contacts', label: t('admin.contacts') }, { value: 'users', label: t('admin.users') }, { value: 'fairs', label: t('admin.fairs') }, { value: 'privacy', label: t('admin.privacyTab') }]} />
      {error ? <Banner text={error} tone="danger" action={t('common.retry')} onAction={load} /> : null}
    </View>
  );

  const fairPicker = (
    <PickerModal
      visible={fairOpen}
      title={t('settings.activeFair')}
      searchable
      options={[{ value: '__all', label: t('admin.allFairs') }, ...(config?.campaigns ?? []).map((c) => ({ value: c.id, label: c.name }))]}
      selected={[campaign ?? '__all']}
      onChange={(v) => setCampaign(!v[0] || v[0] === '__all' ? undefined : v[0])}
      onClose={() => setFairOpen(false)}
    />
  );

  if (tab === 'users') {
    return (
      <ScrollView contentContainerStyle={s.content}>
        {header}
        <UsersAdmin campaign={campaign} />
        {fairPicker}
      </ScrollView>
    );
  }

  if (tab === 'privacy') {
    return (
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {header}
        <PrivacyAdmin />
      </ScrollView>
    );
  }

  if (tab === 'fairs') {
    return (
      <ScrollView contentContainerStyle={s.content}>
        {header}
        <FairsAdmin />
      </ScrollView>
    );
  }

  if (tab === 'contacts') {
    return (
      <View style={{ flex: 1 }}>
        <FlatList
          data={filtered}
          keyExtractor={(c) => c.id}
          contentContainerStyle={s.content}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary} />}
          ListHeaderComponent={
            <View style={{ gap: space.md, marginBottom: space.md }}>
              {header}
              <TextInput style={s.search} placeholder={t('list.search')} placeholderTextColor={colors.muted} value={q} onChangeText={setQ} />
            </View>
          }
          ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
          ListEmptyComponent={loading ? <ActivityIndicator color={colors.primary} /> : <Text style={s.empty}>{t('admin.noData')}</Text>}
          renderItem={({ item: c }) => (
            <Pressable style={s.row} onPress={() => router.push(`/admin/${c.id}`)}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.company} numberOfLines={1}>{(c.values.company as string) || `${c.values.firstName ?? ''} ${c.values.lastName ?? ''}`}</Text>
                <Text style={s.meta} numberOfLines={1}>
                  {[c.ownerName, c.campaignName, formatDate(c.values.date as string, lang), typeof c.values.country === 'string' ? countryLabel(c.values.country, lang) : '']
                    .filter(Boolean).join(' · ')}
                </Text>
                <StatusBadges contact={c} showExport />
              </View>
              <Text style={s.chevron}>›</Text>
            </Pressable>
          )}
        />
        {fairPicker}
      </View>
    );
  }

  const st = stats;
  const label = (key: string) => (k: string) => k === '—' ? k : optionLabel(FIELD_BY_KEY[key], k, t, lang, config);

  return (
    <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary} />}>
      {header}
      {!st ? <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} /> : (
        <>
          <View style={s.tiles}>
            <Tile label={t('admin.total')} value={st.total} />
            <Tile label={t('admin.complete')} value={st.byStatus.ready ?? 0} />
            <Tile label={t('admin.drafts')} value={st.byStatus.draft ?? 0} />
            <Tile label={t('admin.exportedCount')} value={(st.byExport.exported ?? 0) + (st.byExport.modified ?? 0)} />
          </View>
          <View style={s.grid}>
            {!campaign ? <Bars title={t('admin.byCampaign')} data={st.byCampaign} /> : null}
            <Bars title={t('admin.byOwner')} data={st.byOwner} />
            <Bars title={t('admin.byProductLine')} data={st.byProductLine} format={label('productLines')} />
            <Bars
              title={t('admin.actions')}
              data={Object.entries(st.actions).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)}
              format={(k) => t(`fields.${k}`)}
              max={st.total}
            />
            <Bars title={t('admin.byCountry')} data={st.byCountry} format={(k) => (k === '—' ? k : countryLabel(k, lang))} limit={10} />
            <Bars title={t('admin.byCategory')} data={st.byCategory} format={label('category')} limit={10} />
            <Bars
              title={t('admin.consent')}
              data={Object.entries(st.marketingConsent).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)}
              format={label('marketingConsent')}
              max={st.total}
            />
            <Bars title={t('admin.byDay')} data={st.byDay} format={(k) => formatDate(k, lang)} sortByKey />
          </View>
        </>
      )}
      {fairPicker}
    </ScrollView>
  );
}

function Tile({ label, value, alert }: { label: string; value: number; alert?: boolean }) {
  return (
    <Card style={s.tile}>
      <Text style={s.tileLabel}>{label}</Text>
      <Text style={[s.tileValue, alert && { color: colors.danger }]}>{alert ? '⚠︎ ' : ''}{value.toLocaleString()}</Text>
    </Card>
  );
}

/** Barre orizzontali (una sola serie): etichetta, barra proporzionale, valore scritto accanto. */
function Bars({ title, data, format = (k) => k, limit = 12, max, sortByKey }: {
  title: string; data: CountBucket[]; format?: (k: string) => string; limit?: number; max?: number; sortByKey?: boolean;
}) {
  const { t } = useTranslation();
  const rows = sortByKey ? data.slice(-limit) : data.slice(0, limit);
  const rest = data.length - rows.length;
  const top = max || Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card style={s.chart}>
      <Text style={s.chartTitle}>{title}</Text>
      {rows.length === 0 ? <Text style={s.empty}>{t('admin.noData')}</Text> : rows.map((r) => (
        <View key={r.key} style={s.barRow} accessible accessibilityLabel={`${format(r.key)}: ${r.count}`}>
          <Text style={s.barLabel} numberOfLines={1}>{format(r.key)}</Text>
          <View style={s.barTrack}>
            {r.count > 0 ? <View style={[s.bar, { width: `${Math.max(2, (r.count / top) * 100)}%` }]} /> : null}
          </View>
          <Text style={s.barValue}>{r.count}</Text>
        </View>
      ))}
      {rest > 0 ? <Text style={s.more}>+{rest}</Text> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  content: { padding: space.lg, gap: space.md, paddingBottom: 60, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  filter: { flexGrow: 1, flexBasis: 220, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, minHeight: 48 },
  filterText: { flex: 1, fontSize: 16, color: colors.text, fontWeight: '600' },
  chevron: { fontSize: 18, color: colors.muted },
  search: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { flexGrow: 1, flexBasis: 150, gap: 4 },
  tileLabel: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  tileValue: { fontSize: 30, fontWeight: '800', color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  chart: { flexGrow: 1, flexBasis: 320, gap: space.sm },
  chartTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 4 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 24 },
  barLabel: { width: '45%', fontSize: 13, color: colors.text },
  barTrack: { flex: 1, height: 12, justifyContent: 'center' },
  bar: { height: 12, backgroundColor: colors.info, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  barValue: { width: 40, textAlign: 'right', fontSize: 13, color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
  more: { fontSize: 12, color: colors.muted },
  empty: { color: colors.muted, textAlign: 'center', padding: space.lg },
  row: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  company: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
});
