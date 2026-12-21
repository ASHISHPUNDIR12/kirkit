import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { openGoogleSignIn } from '../services/googleSignInFlow';
import { ui } from '../theme/theme';

export default function GoogleSignIn({ disabled = false }: { disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);

  async function start() {
    if (lock.current || disabled) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await openGoogleSignIn(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to start Google sign-in.'); }
    finally { setBusy(false); lock.current = false; }
  }

  return <View style={styles.container}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={() => void start()}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, (disabled || busy) && styles.disabled]}
    >
      {busy ? <ActivityIndicator size="small" color="#1F1F1F" />
        : <Image source={require('../../assets/google-g.png')} style={styles.googleLogo} resizeMode="contain" accessible={false} />}
      <Text style={styles.label}>{busy ? 'Opening Google…' : 'Continue with Google'}</Text>
    </Pressable>
    {error ? <Text accessibilityRole="alert" style={[ui.error, styles.error]}>{error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { width: '100%', alignSelf: 'center', maxWidth: 360 },
  button: {
    minHeight: 56, backgroundColor: '#FFFFFF', borderColor: '#747775', borderWidth: 1, borderRadius: 28,
    paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 12,
  },
  googleLogo: { width: 20, height: 20 },
  label: { color: '#1F1F1F', fontSize: 16, lineHeight: 22, fontWeight: '600' },
  pressed: { backgroundColor: '#F2F2F2' },
  disabled: { opacity: 0.65 },
  error: { marginTop: 14, textAlign: 'center' },
});
