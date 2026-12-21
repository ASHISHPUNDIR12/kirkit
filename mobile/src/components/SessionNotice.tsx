import { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { getSession, subscribeSession } from '../services/session';
import GoogleSignIn from './GoogleSignIn';
import { colors, ui } from '../theme/theme';

export default function SessionNotice() {
  const session = useSyncExternalStore(subscribeSession, getSession, () => null);
  if (!session) return null;
  if (session.token) return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 9 }}>
    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.green }} />
    <Text style={{ color: colors.green, fontWeight: '700', fontSize: 12 }}>Saved on device · Offline ready</Text>
  </View>;
  return <View style={[ui.card, { backgroundColor: colors.lavender }]}>
    <Text style={ui.fieldLabel}>Your matches are available offline.</Text>
    <Text style={{ color: colors.muted, lineHeight: 21, marginBottom: 16 }}>Your online session expired. Continue with the Google account linked to your scorebook to sync again.</Text>
    <GoogleSignIn />
  </View>;
}
