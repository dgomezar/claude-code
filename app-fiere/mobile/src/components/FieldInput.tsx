import {
  getOptions, sortFairs, todayIso, toggleMulti, type ContactValues, type CrmConfig, type FieldDef, type FieldValue, type ValidationError,
} from '@app-fiere/shared';
import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Switch, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { fairLabel, optionLabel } from '../lib/format';
import { colors, radius, space } from '../lib/theme';
import { PickerModal, type PickerOption } from './PickerModal';
import { Chip } from './ui';

interface Props {
  field: FieldDef;
  values: ContactValues;
  config: CrmConfig | null;
  error?: ValidationError;
  onChange: (key: string, value: FieldValue) => void;
}

const KEYBOARD: Partial<Record<FieldDef['type'], KeyboardTypeOptions>> = {
  email: 'email-address', phone: 'phone-pad', number: 'number-pad',
};

/** Un campo del form, disegnato in base al tipo definito in shared/src/fields.ts. */
function FieldInputImpl({ field, values, config, error, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [open, setOpen] = useState(false);
  const value = values[field.key];
  const label = t(`fields.${field.key}`) + (field.required ? ' *' : '');

  const options: PickerOption[] = useMemo(() => {
    let raw: string[];
    if (field.type === 'campaign') {
      return sortFairs(config?.campaigns ?? []).map((c) => ({ value: c.id, label: fairLabel(c, lang) }));
    }
    if (field.type === 'assignee') raw = (config?.assignees ?? []).map((a) => a.id);
    else raw = getOptions(field, config, values);
    const opts = raw.map((v) => ({ value: v, label: optionLabel(field, v, t, lang, config) }));
    if (field.type === 'country') opts.sort((a, b) => a.label.localeCompare(b.label, lang));
    return opts;
    // values serve solo per Provincia (dipende dalla Nazione) e per tenere il valore già salvato
  }, [field, config, t, lang, field.type === 'state' ? values.country : value]);

  const errorText = error ? <Text style={s.error}>{t(`errors.${error}`)}</Text> : null;

  if (field.type === 'checkbox') {
    return (
      <Pressable style={s.switchRow} onPress={() => onChange(field.key, value !== true)} accessibilityRole="switch">
        <Text style={s.switchLabel}>{label}</Text>
        <Switch value={value === true} onValueChange={(v) => onChange(field.key, v)} trackColor={{ true: colors.primary, false: '#D5D8DE' }} thumbColor="#FFFFFF" {...({ activeThumbColor: '#FFFFFF' } as object)} />
      </Pressable>
    );
  }

  if (['text', 'email', 'phone', 'number', 'textarea', 'date'].includes(field.type)) {
    const multiline = field.type === 'textarea';
    return (
      <View style={s.field}>
        <Text style={s.label}>{label}</Text>
        <View style={s.inputRow}>
          <TextInput
            style={[s.input, multiline && s.textarea, error && s.inputError, { flex: 1 }]}
            value={typeof value === 'string' ? value : ''}
            onChangeText={(v) => onChange(field.key, v)}
            keyboardType={KEYBOARD[field.type] ?? 'default'}
            autoCapitalize={field.type === 'email' ? 'none' : field.key === 'company' ? 'characters' : multiline ? 'sentences' : 'words'}
            autoCorrect={multiline}
            autoComplete={field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : 'off'}
            multiline={multiline}
            placeholder={field.type === 'date' ? 'AAAA-MM-GG' : undefined}
            placeholderTextColor={colors.muted}
            textAlignVertical={multiline ? 'top' : 'center'}
          />
          {field.type === 'date' ? (
            <Pressable style={s.todayBtn} onPress={() => onChange(field.key, todayIso())}>
              <Text style={s.todayText}>⟳</Text>
            </Pressable>
          ) : null}
        </View>
        {errorText}
      </View>
    );
  }

  const multiple = field.type === 'multiselect';
  const selected = multiple ? (Array.isArray(value) ? value : []) : typeof value === 'string' && value ? [value] : [];
  const inline = !field.searchable && options.length <= (multiple ? 14 : 4) && field.type !== 'campaign' && field.type !== 'assignee';

  if (inline) {
    return (
      <View style={s.field}>
        <Text style={s.label}>{label}</Text>
        <View style={[s.chips, error && s.chipsError]}>
          {options.map((o) => (
            <Chip
              key={o.value}
              label={o.label}
              selected={selected.includes(o.value)}
              onPress={() => onChange(field.key, multiple
                ? toggleMulti(field.vtiger, selected, o.value)
                : selected[0] === o.value ? null : o.value)}
            />
          ))}
        </View>
        {errorText}
      </View>
    );
  }

  const summary = selected.length === 0
    ? t('common.select')
    : selected.map((v) => options.find((o) => o.value === v)?.label ?? optionLabel(field, v, t, lang, config)).join(', ');
  const disabled = field.type === 'state' && options.length === 0;

  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        style={[s.input, s.pickerBtn, error && s.inputError, disabled && { opacity: 0.5 }]}
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
      >
        <Text style={[s.pickerText, selected.length === 0 && { color: colors.muted }]} numberOfLines={3}>{summary}</Text>
        <Text style={s.chevron}>›</Text>
      </Pressable>
      {errorText}
      <PickerModal
        visible={open}
        title={t(`fields.${field.key}`)}
        options={options}
        selected={selected}
        multiple={multiple}
        searchable={field.searchable}
        toggle={(cur, v) => toggleMulti(field.vtiger, cur, v)}
        onChange={(vals) => onChange(field.key, multiple ? vals : vals[0] ?? null)}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

export const FieldInput = memo(FieldInputImpl);

const s = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', color: colors.muted },
  inputRow: { flexDirection: 'row', gap: space.sm },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card,
    paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: colors.text, minHeight: 48,
  },
  textarea: { minHeight: 96 },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chipsError: { borderLeftWidth: 3, borderLeftColor: colors.danger, paddingLeft: space.sm },
  pickerBtn: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pickerText: { flex: 1, fontSize: 16, color: colors.text },
  chevron: { fontSize: 22, color: colors.muted },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: space.md },
  switchLabel: { flex: 1, fontSize: 16, color: colors.text },
  todayBtn: { width: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  todayText: { fontSize: 20, color: colors.primary },
});
