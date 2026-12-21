import { StyleSheet } from 'react-native';

export const colors = {
  paper: '#F3F6F4', white: '#FFFFFF', ink: '#12261F', muted: '#4C6057',
  line: '#D4E0D9', lime: '#C8F35D', limeBorder: '#9FCC2A', lavender: '#E5EAFB', coral: '#FDE5E1',
  error: '#992622', subtle: '#E9EFEB', green: '#1D5C42', forest: '#102E26',
  moss: '#1C4939', onForest: '#FFFFFF', forestMuted: '#CBE2D3', field: '#DCF0E2',
  liveBg: '#D1F2DE', liveBorder: '#8FD4AC', liveText: '#0E5233', liveDot: '#157A4E',
  warnBg: '#FFF3CC', warnBorder: '#E6C25A', warnText: '#6E4500',
};

export const hardShadow = { boxShadow: '0px 5px 16px rgba(18,38,31,0.08)' };
export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: 18, paddingBottom: 40, width: '100%', maxWidth: 560, alignSelf: 'center' },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 16, marginBottom: 14 },
  title: { color: colors.ink, fontSize: 32, lineHeight: 37, letterSpacing: -1.2, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 8, marginBottom: 20 },
  eyebrow: { color: colors.green, fontSize: 11, fontWeight: '800', letterSpacing: 1.35, marginBottom: 9 },
  fieldLabel: { color: colors.ink, fontWeight: '700', fontSize: 14, marginBottom: 8 },
  input: { color: colors.ink, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 12, minHeight: 54, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, marginBottom: 18 },
  error: { color: colors.error, fontSize: 14, lineHeight: 21, marginBottom: 14 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 10 },
  backText: { color: colors.green, fontWeight: '700', fontSize: 14 },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 16 },
});
