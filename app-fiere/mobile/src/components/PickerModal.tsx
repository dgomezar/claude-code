import { normalizeCustomValue } from '@app-fiere/shared';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '../lib/theme';
import { Button } from './ui';

export interface PickerOption { value: string; label: string }

type Row = { kind: 'header'; key: string; label: string } | { kind: 'option'; key: string; option: PickerOption } | { kind: 'add'; key: string; value: string };

/** Lista a schermo intero con ricerca: per Nazione, Competitor, Categoria… */
export function PickerModal({ visible, title, options, selected, multiple, searchable, onChange, onClose, toggle, featured, allowCustom }: {
  visible: boolean;
  title: string;
  options: PickerOption[];
  selected: string[];
  multiple?: boolean;
  searchable?: boolean;
  onChange: (values: string[]) => void;
  onClose: () => void;
  /** Regola di selezione multipla (valori esclusivi). */
  toggle?: (current: string[], value: string) => string[];
  /** Valori più usati, in cima alla lista quando non si sta cercando. */
  featured?: string[];
  /** Mostra "Aggiungi …" per un nome che non è nell'elenco. */
  allowCustom?: boolean;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const rows = useMemo<Row[]>(() => {
    const s = q.trim().toLowerCase();
    const opt = (o: PickerOption, prefix = ''): Row => ({ kind: 'option', key: prefix + o.value, option: o });
    if (s) {
      const found = options.filter((o) => o.label.toLowerCase().includes(s) || o.value.toLowerCase().includes(s));
      const custom = allowCustom ? normalizeCustomValue(q) : '';
      const exists = options.some((o) => o.value.toUpperCase() === custom || o.label.toUpperCase() === custom);
      return [...(custom && !exists ? [{ kind: 'add', key: '__add', value: custom } as Row] : []), ...found.map((o) => opt(o))];
    }
    const top = (featured ?? []).map((v) => options.find((o) => o.value === v)).filter((o): o is PickerOption => !!o);
    if (top.length === 0) return options.map((o) => opt(o));
    return [
      { kind: 'header', key: '__h1', label: t('common.frequent') },
      ...top.map((o) => opt(o, 'top:')),
      { kind: 'header', key: '__h2', label: t('common.allValues') },
      ...options.map((o) => opt(o)),
    ];
  }, [q, options, featured, allowCustom, t]);

  const pick = (v: string) => {
    if (!multiple) {
      onChange(selected[0] === v ? [] : [v]);
      setQ('');
      onClose();
      return;
    }
    onChange(toggle ? toggle(selected, v) : selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <View style={s.header}>
          <Text style={s.title} numberOfLines={2}>{title}</Text>
          <Pressable onPress={() => { setQ(''); onClose(); }} hitSlop={10}><Text style={s.done}>{multiple ? t('common.done') : t('common.close')}</Text></Pressable>
        </View>
        {searchable || options.length > 12 ? (
          <TextInput
            style={s.search}
            placeholder={allowCustom ? t('common.searchOrAdd') : t('common.search')}
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
            clearButtonMode="while-editing"
            placeholderTextColor={colors.muted}
          />
        ) : null}
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item: r }) => {
            if (r.kind === 'header') return <Text style={s.header2}>{r.label}</Text>;
            if (r.kind === 'add') {
              return (
                <Pressable onPress={() => { pick(r.value); setQ(''); }} style={({ pressed }) => [s.row, pressed && { backgroundColor: '#F0F1F4' }]}>
                  <Text style={[s.rowText, s.add]}>＋ {t('common.addCustom', { value: r.value })}</Text>
                </Pressable>
              );
            }
            const on = selected.includes(r.option.value);
            return (
              <Pressable onPress={() => pick(r.option.value)} style={({ pressed }) => [s.row, pressed && { backgroundColor: '#F0F1F4' }]}>
                <Text style={[s.rowText, on && s.rowTextOn]}>{r.option.label}</Text>
                {on ? <Text style={s.check}>✓</Text> : null}
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <View style={s.sep} />}
        />
        {multiple && selected.length > 0 ? (
          <View style={s.footer}>
            <Text style={s.count}>{t('common.selectedCount', { count: selected.length })}</Text>
            <Button title={t('common.clear')} variant="ghost" onPress={() => onChange([])} />
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.card },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.lg, gap: space.md },
  title: { fontSize: 18, fontWeight: '700', color: colors.text, flex: 1 },
  done: { fontSize: 16, fontWeight: '700', color: colors.primary },
  search: { marginHorizontal: space.lg, marginBottom: space.sm, backgroundColor: '#F0F1F4', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 14, minHeight: 48 },
  rowText: { flex: 1, fontSize: 16, color: colors.text },
  rowTextOn: { fontWeight: '700', color: colors.primaryDark },
  header2: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  add: { color: colors.primary, fontWeight: '700' },
  check: { fontSize: 18, color: colors.primary, fontWeight: '700' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: space.lg },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  count: { fontSize: 15, color: colors.muted },
});
