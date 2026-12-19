import { parseGoal, todayIso, userRows, type Goals, type UserRow } from '@app-fiere/shared';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { notify } from '../lib/confirm';
import { useData } from '../lib/data';
import { formatDateTime } from '../lib/format';
import { colors, radius, space } from '../lib/theme';
import { Badge, Banner, Button, Card } from './ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Editing = { row?: UserRow } | null;

/** Pannello admin → Utenti: schede per commerciale (oggi e totale) e obiettivi giornalieri. */
export function UsersAdmin({ campaign }: { campaign?: string }) {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const { contacts, demoGoals, setGoal } = useData();
  const demo = !!session?.demo;
  const today = todayIso();
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [goals, setGoals] = useState<Goals | null>(null);
  const [defaultInput, setDefaultInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (demo) {
        setRows(userRows(contacts, [{ email: session!.email, name: session!.name }], demoGoals, today, campaign));
        setGoals(demoGoals);
      } else {
        const r = await api.admin.users(today, campaign);
        setRows(r.users);
        setGoals(r.goals);
      }
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  }, [demo, contacts, session, demoGoals, today, campaign]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (goals) setDefaultInput(String(goals.default)); }, [goals]);

  async function saveGoal(email: string, goal: number | null) {
    const g = await setGoal(email, goal);
    setGoals(g);
    if (demo) setRows(userRows(contacts, [{ email: session!.email, name: session!.name }], g, today, campaign));
    else await load();
    notify(t('admin.goalSaved'));
  }

  async function saveDefault() {
    const g = parseGoal(defaultInput);
    if (g === undefined) return notify(t('admin.goalInvalid'));
    try { await saveGoal('*', g); } catch (e: any) { notify(e?.message ?? String(e)); }
  }

  if (error) return <Banner text={error} tone="danger" action={t('common.retry')} onAction={load} />;
  if (!rows || !goals) return <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />;

  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: space.sm }}>
        <Text style={s.title}>{t('admin.goalDefault')}</Text>
        <View style={s.inline}>
          <TextInput
            style={[s.input, { width: 100 }]}
            value={defaultInput}
            onChangeText={setDefaultInput}
            keyboardType="number-pad"
            accessibilityLabel={t('admin.goalDefault')}
          />
          <Text style={s.meta}>{t('admin.perDay')}</Text>
          <Button title={t('common.save')} variant="secondary" onPress={saveDefault} style={{ marginLeft: 'auto' }} />
        </View>
        <Text style={s.meta}>{t('admin.goalDefaultHint')}</Text>
      </Card>

      {rows.map((r) => {
        const pct = r.goal > 0 ? Math.min(100, (r.today / r.goal) * 100) : 0;
        const reached = r.goal > 0 && r.today >= r.goal;
        return (
          <Pressable key={r.email} onPress={() => setEditing({ row: r })}>
            <Card style={{ gap: 6 }}>
              <View style={s.inline}>
                <View style={{ flex: 1 }}>
                  <Text style={s.name} numberOfLines={1}>{r.name}</Text>
                  {r.name !== r.email ? <Text style={s.meta} numberOfLines={1}>{r.email}</Text> : null}
                </View>
                <Text style={s.chevron}>›</Text>
              </View>
              <View style={s.inline}>
                <Text style={s.label}>{t('admin.today')}</Text>
                <Text style={[s.value, reached && { color: colors.success }]}>
                  {r.today}{r.goal > 0 ? ` / ${r.goal}` : ''}
                </Text>
                {r.customGoal ? <Badge label={t('admin.goalCustom')} tone="info" /> : null}
              </View>
              {r.goal > 0 ? (
                <View style={s.track}>
                  {pct > 0 ? <View style={[s.bar, { width: `${Math.max(3, pct)}%` }, reached && { backgroundColor: colors.success }]} /> : null}
                </View>
              ) : null}
              <Text style={s.meta}>
                {t('admin.totalAll')} {r.total} · {t('admin.complete')} {r.ready} · {r.lastSeen ? t('admin.lastSeen', { date: formatDateTime(r.lastSeen, i18n.language) }) : t('admin.neverSeen')}
              </Text>
            </Card>
          </Pressable>
        );
      })}

      <Button title={`＋ ${t('admin.goalOtherEmail')}`} variant="ghost" onPress={() => setEditing({})} />

      {editing ? (
        <GoalEditor
          row={editing.row}
          defaultGoal={goals.default}
          onClose={() => setEditing(null)}
          onSave={async (email, goal) => { await saveGoal(email, goal); setEditing(null); }}
        />
      ) : null}
    </View>
  );
}

function GoalEditor({ row, defaultGoal, onClose, onSave }: {
  row?: UserRow;
  defaultGoal: number;
  onClose: () => void;
  onSave: (email: string, goal: number | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(row?.email ?? '');
  const [value, setValue] = useState(row ? String(row.goal) : String(defaultGoal));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(goal: number | null) {
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return setError(t('admin.emailInvalid'));
    setBusy(true);
    try { await onSave(e, goal); } catch (err: any) { setError(err?.message ?? String(err)); } finally { setBusy(false); }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.modal} edges={['top', 'bottom']}>
        <View style={s.header}>
          <Text style={s.modalTitle} numberOfLines={2}>{row ? t('admin.goalFor', { name: row.name }) : t('admin.goalOtherEmail')}</Text>
          <Pressable onPress={onClose} hitSlop={10}><Text style={s.close}>{t('common.close')}</Text></Pressable>
        </View>
        <View style={{ padding: space.lg, gap: space.lg }}>
          {row ? <Text style={s.meta}>{row.email}</Text> : (
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder="nome@morettiforni.com"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              keyboardType="email-address"
              accessibilityLabel="Email"
            />
          )}
          <View style={s.inline}>
            <TextInput
              style={[s.input, { width: 120 }]}
              value={value}
              onChangeText={setValue}
              keyboardType="number-pad"
              accessibilityLabel={t('admin.goalDefault')}
            />
            <Text style={s.meta}>{t('admin.perDay')}</Text>
          </View>
          {error ? <Banner text={error} tone="danger" /> : null}
          <Button
            title={t('common.save')}
            loading={busy}
            onPress={() => {
              const g = parseGoal(value);
              if (g === undefined) return setError(t('admin.goalInvalid'));
              run(g);
            }}
          />
          {row?.customGoal ? (
            <Button title={t('admin.goalUseDefault', { count: defaultGoal })} variant="secondary" disabled={busy} onPress={() => run(null)} />
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text, minHeight: 48, backgroundColor: colors.card },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  label: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  value: { fontSize: 18, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  chevron: { fontSize: 22, color: colors.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: '#ECEEF2', overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.info },
  modal: { flex: 1, backgroundColor: colors.card },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.lg, gap: space.md },
  modalTitle: { fontSize: 18, fontWeight: '700', color: colors.text, flex: 1 },
  close: { fontSize: 16, fontWeight: '700', color: colors.primary },
});
