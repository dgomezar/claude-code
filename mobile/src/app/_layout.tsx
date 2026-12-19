import '../i18n';
import { router, Stack, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../lib/auth';
import { DataProvider } from '../lib/data';
import { colors } from '../lib/theme';

function RootStack() {
  const { ready, session } = useAuth();
  const { t } = useTranslation();
  const segments = useSegments();
  const signedIn = !!session;

  // Senza sessione si va al login; con sessione il login non serve più.
  useEffect(() => {
    if (!ready) return;
    const first = segments[0] as string | undefined;
    if (!signedIn && first !== 'login' && first !== 'auth') router.replace('/login');
    else if (signedIn && first === 'login') router.replace('/');
  }, [ready, signedIn, segments]);

  if (!ready) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>;
  }
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        contentStyle: { backgroundColor: colors.bg },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="index" options={{ title: t('nav.contacts') }} />
      <Stack.Screen name="contact/[id]" options={{ title: t('nav.editContact') }} />
      <Stack.Screen name="settings" options={{ title: t('nav.settings') }} />
      <Stack.Screen name="admin/index" options={{ title: t('admin.title') }} />
      <Stack.Screen name="admin/[id]" options={{ title: t('nav.editContact') }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="auth" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <DataProvider>
          <StatusBar style="dark" />
          <RootStack />
        </DataProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
