import { MAX_PRIVACY_TEXT, PRIVACY_LANGS, type PrivacyLang } from '@app-fiere/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import i18n from '../i18n';
import { notify } from '../lib/confirm';
import { useData } from '../lib/data';
import { formatDateTime } from '../lib/format';
import { colors, radius, space } from '../lib/theme';
import { Banner, Button, Card, Segmented } from './ui';

const LANG_LABEL: Record<PrivacyLang, string> = { it: 'Italiano', en: 'English', es: 'Español' };

/** Pannello admin → Privacy: testo dell'informativa mostrato nella scheda, nelle tre lingue. */
export function PrivacyAdmin() {
  const { t } = useTranslation();
  const { config, setPrivacy } = useData();
  const current = config?.privacy;
  // Senza testo approvato si parte da quello provvisorio dell'app, così l'admin vede cosa sostituire.
  const initial = (field: 'title' | 'text') => Object.fromEntries(PRIVACY_LANGS.map((l) => [
    l,
    current ? current[field][l] : i18n.getFixedT(l)(field === 'title' ? 'form.privacyTitle' : 'form.privacyText'),
  ])) as Record<PrivacyLang, string>;
  const [lang, setLang] = useState<PrivacyLang>('it');
  const [title, setTitle] = useState(() => initial('title'));
  const [text, setText] = useState(() => initial('text'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const missing = PRIVACY_LANGS.find((l) => !text[l].trim());
    if (missing) {
      setLang(missing);
      return setError(t('admin.privacyMissing', { lang: LANG_LABEL[missing] }));
    }
    setBusy(true);
    setError(null);
    try {
      await setPrivacy({ title, text });
      notify(t('admin.privacySaved'));
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <Text style={s.hint}>{t('admin.privacyHint')}</Text>
      {current
        ? <Text style={s.meta}>{t('admin.privacyLastEdit', { date: formatDateTime(current.updatedAt, i18n.language) })}</Text>
        : <Banner text={t('admin.privacyNotSet')} tone="warning" />}
      <Segmented<PrivacyLang>
        value={lang}
        onChange={setLang}
        options={PRIVACY_LANGS.map((l) => ({ value: l, label: `${LANG_LABEL[l]}${text[l].trim() ? '' : ' ⚠︎'}` }))}
      />
      <Card style={{ gap: space.sm }}>
        <Text style={s.label}>{t('admin.privacyTitleLabel')}</Text>
        <TextInput
          style={s.input}
          value={title[lang]}
          onChangeText={(v) => setTitle((p) => ({ ...p, [lang]: v }))}
          maxLength={200}
          accessibilityLabel={`${t('admin.privacyTitleLabel')} (${LANG_LABEL[lang]})`}
        />
        <Text style={s.label}>{t('admin.privacyTextLabel')}</Text>
        <TextInput
          style={[s.input, s.textarea]}
          value={text[lang]}
          onChangeText={(v) => setText((p) => ({ ...p, [lang]: v }))}
          multiline
          maxLength={MAX_PRIVACY_TEXT}
          textAlignVertical="top"
          accessibilityLabel={`${t('admin.privacyTextLabel')} (${LANG_LABEL[lang]})`}
        />
        <Text style={s.meta}>{text[lang].length.toLocaleString()} / {MAX_PRIVACY_TEXT.toLocaleString()}</Text>
      </Card>
      {error ? <Banner text={error} tone="danger" /> : null}
      <Button title={t('admin.privacySave')} onPress={save} loading={busy} />
    </View>
  );
}

const s = StyleSheet.create({
  hint: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  meta: { fontSize: 13, color: colors.muted },
  label: { fontSize: 14, fontWeight: '600', color: colors.muted },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text, backgroundColor: colors.card, minHeight: 48 },
  textarea: { minHeight: 260, lineHeight: 22 },
});
