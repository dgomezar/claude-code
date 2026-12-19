import {
  buildRiferimento, FIELDS, newContactValues, SECTIONS, stateAfterCountryChange, validateContact,
  type Contact, type ContactStatus, type Signature, type ContactValues, type FieldValue,
} from '@app-fiere/shared';
import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FieldInput } from '../../components/FieldInput';
import { SignaturePad } from '../../components/SignaturePad';
import { StatusBadges } from '../../components/StatusBadges';
import { Banner, Button, Card } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { confirm, notify } from '../../lib/confirm';
import { useData } from '../../lib/data';
import { formatDateTime } from '../../lib/format';
import { PRIVACY_TEXT_IS_PLACEHOLDER } from '../../lib/appConfig';
import { colors, space } from '../../lib/theme';

export default function ContactForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const { getContact, saveContact, deleteContact, config, loaded, activeFair } = useData();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const existing = isNew ? undefined : getContact(id);
  const contactId = useRef(isNew ? randomUUID() : id).current;
  const [values, setValues] = useState<ContactValues>(() => existing?.values ?? newContactValues({
    campaignId: activeFair?.id,
  }));
  const [signature, setSignature] = useState<Signature | undefined>(existing?.signature);
  const [drawing, setDrawing] = useState(false);
  const [changed, setChanged] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const leaving = useRef(false);

  const status: ContactStatus = existing?.status ?? 'draft';
  const readyErrors = useMemo(() => validateContact(values, 'ready'), [values]);
  const formatErrors = useMemo(() => validateContact(values, 'draft'), [values]);
  const errors = showErrors ? readyErrors : formatErrors;

  const onChange = useCallback((key: string, value: FieldValue) => {
    setChanged(true);
    setValues((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'country') next.state = stateAfterCountryChange(value, prev.state);
      return next;
    });
  }, []);

  // Avvisa prima di uscire con modifiche non salvate.
  useEffect(() => {
    return (navigation as any).addListener('beforeRemove', (e: any) => {
      if (!changed || leaving.current) return;
      e.preventDefault();
      confirm(t('form.discardTitle'), t('form.discardBody'), t('form.discard'), t('common.cancel'), true).then((ok) => {
        if (ok) {
          leaving.current = true;
          navigation.dispatch(e.data.action);
        }
      });
    });
  }, [navigation, changed, t]);

  async function save(nextStatus: ContactStatus) {
    if (Object.keys(formatErrors).length > 0) {
      setShowErrors(true);
      return;
    }
    if (nextStatus === 'ready' && Object.keys(readyErrors).length > 0) {
      setShowErrors(true);
      notify(t('form.missingTitle'), t('form.missing', { count: Object.keys(readyErrors).length }));
      return;
    }
    setSaving(true);
    const now = new Date().toISOString();
    const campaignId = typeof values.campaign === 'string' ? values.campaign : '';
    const contact: Contact = {
      ...(existing ?? {}),
      id: contactId,
      values,
      status: nextStatus,
      campaignName: config?.campaigns.find((c) => c.id === campaignId)?.name ?? existing?.campaignName,
      ownerEmail: existing?.ownerEmail ?? session!.email,
      ownerName: existing?.ownerName ?? session!.name,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      signature,
    };
    await saveContact(contact);
    setSaving(false);
    leaving.current = true;
    router.back();
  }

  async function remove() {
    const ok = await confirm(t('form.deleteTitle'), t('form.deleteBody'), t('common.delete'), t('common.cancel'), true);
    if (!ok) return;
    if (!(await deleteContact(contactId))) {
      notify(t('form.cannotDelete'));
      return;
    }
    leaving.current = true;
    router.back();
  }

  if (!isNew && loaded && !existing) {
    return <Banner text="404" tone="danger" />;
  }

  const missing = Object.keys(readyErrors).length;
  const campaignName = config?.campaigns.find((c) => c.id === values.campaign)?.name ?? existing?.campaignName;
  const reference = buildRiferimento({ id: contactId, values, campaignName });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: isNew ? t('nav.newContact') : t('nav.editContact') }} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" scrollEnabled={!drawing}>
        {existing ? (
          <Card style={{ gap: space.sm }}>
            <StatusBadges contact={existing} />
            <Text style={s.meta}>{t('form.owner', { name: existing.ownerName })} · {t('form.lastEdit', { date: formatDateTime(existing.updatedAt, i18n.language) })}</Text>
            {existing.exportedAt ? <Text style={s.meta}>{t('form.exportedOn', { date: formatDateTime(existing.exportedAt, i18n.language) })}</Text> : null}
          </Card>
        ) : null}

        {SECTIONS.map((section) => (
          <View key={section} style={{ gap: space.sm }}>
            <Text style={s.section}>{t(`form.sections.${section}`)}</Text>
            <Card style={{ gap: space.lg }}>
              {section === 'info' ? (
                <View style={s.privacy}>
                  <Text style={s.privacyTitle}>{t('form.privacyTitle')}</Text>
                  <Text style={s.privacyText}>{t('form.privacyText')}</Text>
                  {PRIVACY_TEXT_IS_PLACEHOLDER ? <Text style={s.placeholderAlert}>{t('form.privacyPlaceholder')}</Text> : null}
                </View>
              ) : null}
              {section === 'info' && (config?.campaigns.length ?? 0) === 0 ? <Banner text={t('form.noFairs')} tone="warning" /> : null}
              {FIELDS.filter((f) => f.section === section).map((f) => (
                <FieldInput key={f.key} field={f} values={values} config={config} error={errors[f.key]} onChange={onChange} />
              ))}
              {section === 'info' ? (
                <SignaturePad value={signature} onDrawing={setDrawing} onChange={(v) => { setChanged(true); setSignature(v); }} />
              ) : null}
            </Card>
          </View>
        ))}

        <Card style={{ gap: 4 }}>
          <Text style={s.refLabel}>{t('form.reference')}</Text>
          <Text style={s.refValue} selectable>{reference || '—'}</Text>
          <Text style={s.meta}>{t('form.referenceHint')}</Text>
        </Card>

        {existing && !existing.exportedAt ? <Button title={t('common.delete')} variant="danger" onPress={remove} /> : null}
      </ScrollView>

      <View style={[s.bar, { paddingBottom: insets.bottom + space.md }]}>
        {status === 'ready' ? (
          <Button title={t('form.update')} onPress={() => save('ready')} loading={saving} style={{ flex: 1 }} />
        ) : (
          <>
            {missing > 0 ? <Text style={s.missing}>{t('form.missing', { count: missing })}</Text> : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button title={t('form.saveDraft')} variant="secondary" onPress={() => save('draft')} disabled={saving} style={{ flex: 1 }} />
              <Button title={t('form.markReady')} onPress={() => save('ready')} loading={saving} style={{ flex: 1.4 }} />
            </View>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: 160, maxWidth: 760, width: '100%', alignSelf: 'center' },
  section: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: space.xs },
  meta: { fontSize: 13, color: colors.muted },
  err: { fontSize: 13, color: colors.danger },
  privacy: { backgroundColor: colors.infoSoft, borderRadius: 10, padding: space.md, gap: 4 },
  privacyTitle: { fontWeight: '700', color: colors.info },
  privacyText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  placeholderAlert: { marginTop: 6, backgroundColor: colors.danger, color: '#fff', fontWeight: '700', fontSize: 13, padding: 8, borderRadius: 6, overflow: 'hidden' },
  refLabel: { fontSize: 14, fontWeight: '600', color: colors.muted },
  refValue: { fontSize: 16, color: colors.text, backgroundColor: '#F0F1F4', borderRadius: 10, padding: 12 },
  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.card, paddingTop: space.md,
    paddingHorizontal: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: space.sm,
  },
  missing: { fontSize: 13, color: colors.warning, textAlign: 'center' },
});
