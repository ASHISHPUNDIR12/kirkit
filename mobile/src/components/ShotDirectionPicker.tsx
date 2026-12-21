import { Pressable, StyleSheet, Text, View } from 'react-native';
import { shotZones, type ShotZone } from '../types/api';
import { colors } from '../theme/theme';

export const shotLabel = (zone: ShotZone) => zone.toLowerCase().replaceAll('_', ' ');

export default function ShotDirectionPicker({ value, onSelect, disabled = false }: { value?: ShotZone; onSelect: (zone: ShotZone) => void; disabled?: boolean }) {
  return <View style={styles.field}>
    <View style={styles.pitch} />
    {shotZones.map((zone, index) => {
      const angle = (index + 0.5) * Math.PI * 2 / shotZones.length;
      return <Pressable accessibilityRole="button" accessibilityLabel={shotLabel(zone)} accessibilityState={{ selected: value === zone, disabled }} disabled={disabled} onPress={() => onSelect(zone)} key={zone}
        style={[styles.zone, { left: 130 + 100 * Math.sin(angle) - 34, top: 130 - 100 * Math.cos(angle) - 24 }, value === zone && styles.selected]}>
        <Text style={styles.text}>{shotLabel(zone)}</Text>
      </Pressable>;
    })}
    <Text style={styles.batter}>BATTER</Text>
  </View>;
}
const styles = StyleSheet.create({
  field: { width: 260, height: 260, borderRadius: 130, backgroundColor: colors.field, borderWidth: 1, borderColor: colors.green, position: 'relative', alignSelf: 'center', marginVertical: 10 },
  pitch: { position: 'absolute', width: 16, height: 48, top: 94, left: 122, backgroundColor: '#E1C89C', borderRadius: 3 },
  batter: { position: 'absolute', top: 141, fontSize: 9, color: colors.ink, alignSelf: 'center', fontWeight: '800' },
  zone: { position: 'absolute', width: 68, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderRadius: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  selected: { backgroundColor: colors.lime, borderColor: colors.green },
  text: { color: colors.ink, fontSize: 11, fontWeight: '700', textTransform: 'capitalize', textAlign: 'center' },
});
