import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { DeliveryMode } from './DeliveryEditor';
import { colors } from '../theme/theme';

type Props = {
  busy?: boolean; savingRuns: number | null; onRuns: (runs: number) => void; onEvent: (event: DeliveryMode) => void;
};
const events: { value: DeliveryMode; label: string }[] = [
  { value: 'WIDE', label: 'Wide' }, { value: 'NO_BALL', label: 'No ball' },
  { value: 'BYE', label: 'Bye' }, { value: 'LEG_BYE', label: 'Leg bye' },
  { value: 'WICKET', label: 'Wicket' }, { value: 'OTHER', label: 'Other' },
];
export default function InningsScoringControls({ busy = false, savingRuns, onRuns, onEvent }: Props) {
  const disabled = busy || savingRuns !== null;
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width >= 320 && height < 720 && fontScale <= 1.15;
  const wideEvents = fontScale > 1.25 || width < 350;
  return <View>
    <View style={[styles.row,compact&&styles.compactRow]}>{[0, 1, 2, 3, 4, 6].map(runs =>
      <Pressable key={runs} accessibilityRole="button" accessibilityLabel={runs === 0 ? 'Dot ball' : runs === 4 ? 'Boundary four' : runs === 6 ? 'Boundary six' : `${runs} runs`} accessibilityState={{ disabled, busy: savingRuns === runs }} disabled={disabled} onPress={() => onRuns(runs)}
        style={({ pressed }) => [styles.run, compact&&styles.compactRun, runs >= 4 && styles.boundary, pressed && styles.pressed, disabled && styles.disabled]}>
        <Text maxFontSizeMultiplier={1.35} style={[styles.number,compact&&styles.compactNumber]}>{savingRuns === runs ? '…' : runs}</Text>
      </Pressable>)}</View>
    <View style={styles.row}>{events.map(event =>
      <Pressable key={event.value} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={() => onEvent(event.value)}
        style={({ pressed }) => [styles.event, wideEvents && styles.wideEvent, event.value === 'WICKET' && styles.wicket, pressed && styles.pressed, disabled && styles.disabled]}>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.eventText,event.value==='WICKET' && styles.wicketText]}>{event.label}</Text>
      </Pressable>)}</View>
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 7 },
  compactRow: {flexWrap:"nowrap",gap:5},
  compactRun: {flexBasis:0,flexGrow:1,minWidth:44,minHeight:49},
  compactNumber: {fontSize:23},
  run: { flexBasis: '30%', flexGrow: 1, minWidth: 88, minHeight: 52, backgroundColor: colors.subtle, borderWidth: 1, borderColor: '#C5D3CB', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  boundary: { backgroundColor: colors.lime, borderColor: colors.limeBorder },
  number: { color: colors.ink, fontSize: 27, fontWeight: '800', fontVariant: ['tabular-nums'] },
  event: { flexBasis: '30%', flexGrow: 1, minWidth: 92, minHeight: 46, borderWidth: 1, borderColor: '#C5D3CB', borderRadius: 11, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  wideEvent: { flexBasis: '46%', minWidth: 120 },
  wicket: { backgroundColor: '#A62D2A', borderColor: '#8B2320' }, wicketText: { color: colors.white },
  eventText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.75, transform: [{scale:0.97}] }, disabled: { opacity: 0.5 },
});
