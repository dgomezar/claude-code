import { Redirect } from 'expo-router';

/** Pagina di ritorno del login Microsoft (redirect URI). Il codice viene letto da expo-auth-session. */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
