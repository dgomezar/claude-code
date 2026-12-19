import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner, Button } from '../components/ui';
import { useAuth } from '../lib/auth';
import { isConfigured } from '../lib/env';
import { colors, space } from '../lib/theme';

export default function Login() {
  const { t } = useTranslation();
  const { signIn, signInDemo, busy, error } = useAuth();
  return (
    <SafeAreaView style={s.root}>
      <View style={s.center}>
        <View style={s.logo}><Text style={s.logoText}>MF</Text></View>
        <Text style={s.title}>{t('login.title')}</Text>
        <Text style={s.subtitle}>{t('login.subtitle')}</Text>
      </View>
      <View style={s.actions}>
        {error ? <Banner text={t('login.error')} tone="danger" /> : null}
        {isConfigured ? (
          <Button title={t('login.signIn')} onPress={signIn} loading={busy} />
        ) : (
          <>
            <Banner text={t('login.demoNote')} tone="warning" />
            <Button title={t('login.demo')} onPress={signInDemo} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: space.xl, justifyContent: 'space-between', maxWidth: 520, width: '100%', alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md },
  logo: { width: 84, height: 84, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#fff', fontSize: 32, fontWeight: '800' },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 16, color: colors.muted, textAlign: 'center', maxWidth: 360 },
  actions: { gap: space.md, paddingBottom: space.lg },
});
