import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '../lib/theme';
import { Button } from './ui';

export interface PickerOption { value: string; label: string }

/** Lista a schermo intero con ricerca: per Nazione, Competitor, Categoria, Assegnato a… */
export function PickerModal({ visible, title, options, selected, multiple, searchable, onChange, onClose, toggle }: {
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
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return options;
    return options.filter((o) => o.label.toLowerCase().includes(s) || o.value.toLowerCase().includes(s));
  }, [q, options]);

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
            placeholder={t('common.search')}
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
            clearButtonMode="while-editing"
            placeholderTextColor={colors.muted}
          />
        ) : null}
        <FlatList
          data={filtered}
          keyExtractor={(o) => o.value}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const on = selected.includes(item.value);
            return (
              <Pressable onPress={() => pick(item.value)} style={({ pressed }) => [s.row, pressed && { backgroundColor: '#F0F1F4' }]}>
                <Text style={[s.rowText, on && s.rowTextOn]}>{item.label}</Text>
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
  check: { fontSize: 18, color: colors.primary, fontWeight: '700' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: space.lg },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  count: { fontSize: 15, color: colors.muted },
});
