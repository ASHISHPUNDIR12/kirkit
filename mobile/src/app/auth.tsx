import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Brand from '../components/Brand';
import GoogleSignIn from '../components/GoogleSignIn';
import { colors } from '../theme/theme';

export default function AuthScreen() {
  const { height } = useWindowDimensions();
  const heroHeight = Math.max(250, Math.min(440, height * 0.46));

  return <SafeAreaView style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.brand}><Brand /></View>
      <View style={[styles.hero, { minHeight: heroHeight }]}>
        <Image source={require('../../assets/cricket-hero.jpg')} style={styles.heroImage} resizeMode="cover" accessible={false}/>
        <View style={styles.shade} />
        <View style={styles.heroCopy}>
          <Text style={styles.title}>Your game.{'\n'}Your record.</Text>
          <View style={styles.accent}/>
        </View>
      </View>
      <View style={styles.signIn}>
        <Text style={styles.heading}>Welcome to Kirkit.</Text>
        <Text style={styles.subtitle}>Create your cricket profile and keep every performance together.</Text>
        <GoogleSignIn />
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 32 },
  brand: { paddingBottom: 22 },
  hero: { position: 'relative', overflow: 'hidden', borderRadius: 28, backgroundColor: colors.forest, justifyContent: 'flex-end' },
  heroImage: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5, 27, 18, 0.30)' },
  heroCopy: { padding: 22, width: '95%', maxWidth: 360, alignItems: 'flex-start' },
  title: { color: colors.white, fontSize: 40, lineHeight: 45, fontWeight: '900', letterSpacing: -1.8 },
  accent: { height: 5, width: 44, borderRadius: 3, marginTop: 17, backgroundColor: colors.lime },
  signIn: { flex: 1, justifyContent: 'center', paddingVertical: 30 },
  heading: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.9, textAlign: 'center' },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: 10, marginBottom: 25, textAlign: 'center', alignSelf: 'center', maxWidth: 300 },
});
