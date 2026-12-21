import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/theme';
export default function Brand() {
  return <View style={styles.row}><View style={styles.mark}><Text style={styles.k}>k.</Text></View><Text style={styles.name}>kirkit<Text style={styles.period}>.</Text></Text></View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  mark: { width: 40, height: 40, backgroundColor: colors.forest, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  k: { color: colors.lime, fontSize: 28, lineHeight: 32, fontWeight: '900', letterSpacing: -2 },
  name: { color: colors.ink, fontSize: 30, lineHeight: 36, letterSpacing: -1.8, fontWeight: '900' },
  period: { color: colors.green },
});
