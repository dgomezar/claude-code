import { isFairOpen, sortFairs, todayIso, validateValidity, type Campaign } from '@app-fiere/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { notify } from '../lib/confirm';
import { useData } from '../lib/data';
import { formatRange } from '../lib/format';
import { colors, radius, space } from '../lib/theme';
import { Badge, Banner, Button, Card, type Tone } from './ui';

type Editing = { mode: 'new' } | { mode: 'edit'; campaign: Campaign } | null;

/** Pannello admin → Fiere: nuova fiera (con Campagna in Vtiger) e periodo "dal – al" delle Campagne. */
export function FairsAdmin() {
  const { t, i18n } = useTranslation();
  const { config } = useData();
  const [editing, setEditing] = useState<Editing>(null);
  const today = todayIso();
  const fairs = sortFairs(config?.campaigns ?? [], today);

  const state = (c: Campaign): { label: string; tone: Tone } => {
    if (!c.validFrom || !c.validTo) return { label: t('fairs.noDates'), tone: 'neutral' };
    if (isFairOpen(c, today)) return { label: t('fairs.open'), tone: 'success' };
    if (c.validFrom > today) return { label: t('fairs.upcoming'), tone: 'info' };
    return { label: t('fairs.past'), tone: 'neutral' };
  };

  return (
    <View style={{ gap: space.md }}>
      <Button title={`＋ ${t('fairs.new')}`} onPress={() => setEditing({ mode: 'new' })} />
      {fairs.length === 0 ? <Text style={s.empty}>{t('fairs.empty')}</Text> : null}
      {fairs.map((c) => {
        const st = state(c);
        return (
          <Pressable key={c.id} onPress={() => setEditing({ mode: 'edit', campaign: c })}>
            <Card style={s.row}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.name}>{c.name}</Text>
                <Text style={s.meta}>{formatRange(c.validFrom, c.validTo, i18n.language) || '—'}</Text>
                <Badge label={st.label} tone={st.tone} />
              </View>
              <Text style={s.chevron}>›</Text>
            </Card>
          </Pressable>
        );
      })}
      {editing ? <FairEditor editing={editing} onClose={() => setEditing(null)} /> : null}
    </View>
  );
}

function FairEditor({ editing, onClose }: { editing: NonNullable<Editing>; onClose: () => void }) {
  const { t } = useTranslation();
  const { setFairValidity, createFair } = useData();
  const existing = editing.mode === 'edit' ? editing.campaign : undefined;
  const [name, setName] = useState('');
  const [from, setFrom] = useState(existing?.validFrom ?? todayIso());
  const [to, setTo] = useState(existing?.validTo ?? todayIso());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!existing && !name.trim()) return setError(t('fairs.errName'));
    const err = validateValidity(from.trim(), to.trim());
    if (err) return setError(err === 'range' ? t('fairs.errRange') : t('fairs.errDate'));
    setBusy(true);
    setError(null);
    try {
      if (existing) await setFairValidity(existing.id, { validFrom: from.trim(), validTo: to.trim() });
      else await createFair(name.trim(), { validFrom: from.trim(), validTo: to.trim() });
      notify(existing ? t('fairs.saved') : t('fairs.created'));
      onClose();
    } catch (e: any) {
      setError(e?.details ? `${e.message}: ${e.details}` : e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function clearDates() {
    if (!existing) return;
    setBusy(true);
    try {
      await setFairValidity(existing.id, null);
      onClose();
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.modal} edges={['top', 'bottom']}>
        <View style={s.header}>
          <Text style={s.title} numberOfLines={2}>{existing ? existing.name : t('fairs.new')}</Text>
          <Pressable onPress={onClose} hitSlop={10}><Text style={s.close}>{t('common.close')}</Text></Pressable>
        </View>
        <View style={{ padding: space.lg, gap: space.lg }}>
          <Text style={s.hint}>{existing ? t('fairs.editHint') : t('fairs.createHint')}</Text>
          {!existing ? (
            <Field label={t('fairs.name')} value={name} onChange={setName} placeholder="Host 2027" />
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}><Field label={t('fairs.from')} value={from} onChange={setFrom} placeholder="AAAA-MM-GG" /></View>
            <View style={{ flex: 1 }}><Field label={t('fairs.to')} value={to} onChange={setTo} placeholder="AAAA-MM-GG" /></View>
          </View>
          {error ? <Banner text={error} tone="danger" /> : null}
          <Button title={existing ? t('common.save') : t('fairs.new')} onPress={save} loading={busy} />
          {existing?.validFrom ? <Button title={t('fairs.removeDates')} variant="danger" onPress={clearDates} disabled={busy} /> : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={s.input}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        accessibilityLabel={label}
      />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.muted },
  chevron: { fontSize: 24, color: colors.muted },
  empty: { color: colors.muted, textAlign: 'center', padding: space.lg },
  modal: { flex: 1, backgroundColor: colors.card },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.lg, gap: space.md },
  title: { fontSize: 18, fontWeight: '700', color: colors.text, flex: 1 },
  close: { fontSize: 16, fontWeight: '700', color: colors.primary },
  hint: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  label: { fontSize: 14, fontWeight: '600', color: colors.muted },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: colors.text, minHeight: 48 },
});
