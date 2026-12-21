import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Brand from '../components/Brand';
import GoogleSignIn from '../components/GoogleSignIn';
import { completeGoogleSignIn } from '../services/googleSignInFlow';
import { getSession } from '../services/session';
import { colors, ui } from '../theme/theme';

export default function AuthCallbackScreen() {
  const { proof, error } = useLocalSearchParams<{ proof?: string; error?: string }>();
  const [result, setResult] = useState<{ proof: string; error?: string; complete?: true } | null>(null);
  const validProof = typeof proof === 'string' && /^[a-f0-9]{64}$/.test(proof) ? proof : null;

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web') window.history.replaceState(window.history.state, '', window.location.pathname);
    if (error || !validProof) return;
    void completeGoogleSignIn(validProof)
      .then(() => { if (active) setResult({ proof: validProof, complete: true }); })
      .catch(failure => { if (active) setResult({ proof: validProof, error: failure instanceof Error ? failure.message : 'Unable to sign in. Please try again.' }); });
    return () => { active = false; };
  }, [validProof, error]);

  const current = result?.proof === validProof ? result : null;
  if (current?.complete || (!error && !validProof && getSession()?.token)) return <Redirect href="/" />;
  const message = error ? (error === 'cancelled' ? 'Sign-in was cancelled. Try again when you’re ready.'
    : error === 'email' ? 'Choose a verified Gmail or Google Workspace account.'
    : 'Google sign-in could not be completed. Please try again.')
    : (validProof ? current?.error ?? '' : 'Google sign-in expired. Please try again.');
  return <SafeAreaView style={styles.screen}>
    <View style={styles.content}>
      <Brand />
      <Text style={[ui.title, styles.title]}>{message ? 'Let’s try again.' : 'Opening your cricket profile.'}</Text>
      {message ? <>
        <Text accessibilityRole="alert" style={[ui.subtitle, styles.message]}>{message}</Text>
        <GoogleSignIn />
      </> : <ActivityIndicator size="large" color={colors.green} />}
    </View>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper, justifyContent: 'center' },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', padding: 26, gap: 22, alignItems: 'center' },
  title: { textAlign: 'center' },
  message: { textAlign: 'center' },
});
