import { Text, View, StyleSheet } from 'react-native';
import type { MatchDetails } from '../types/api';
import { shotZones } from '../types/api';
import { colors, ui } from '../theme/theme';
import { shotLabel } from './ShotDirectionPicker';

export default function WagonWheel({ innings, batter }: { innings: MatchDetails['innings'][number]; batter: string }) {
  const shots = innings.ballEvents.filter(event => event.delivery?.shotZone && (!batter || event.batsmanName === batter));
  const size = 230, center = size / 2;
  if (!shots.length) return <Text style={styles.caption}>No shot directions recorded for this selection.</Text>;
  return <>
    <View style={styles.field} accessible accessibilityLabel={shots.length + ' shots with recorded directions'}>
      <View style={styles.innerRing} /><View style={styles.pitch} />
      {shotZones.flatMap((zone, index) => {
        const entries = shots.filter(event => event.delivery?.shotZone === zone);
        return entries.map((event, shotIndex) => {
          const d = event.delivery!;
          const angle = (index + 0.5 + (shotIndex - (entries.length - 1) / 2) / Math.max(1, entries.length) * 0.75) * Math.PI / 4 - Math.PI / 2;
          const radius = d.boundary ? center - 8 : Math.min(center - 12, 38 + d.batRuns * 12);
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          const color = d.dismissal ? colors.error : d.boundary === 6 ? '#43559E' : d.boundary === 4 ? colors.green : '#718B3B';
          return <View key={event.id} style={{ position: 'absolute', width: radius, height: 2, left: center + x / 2 - radius / 2, top: center + y / 2 - 1, backgroundColor: color, transform: [{ rotate: angle + 'rad' }] }} />;
        });
      })}
    </View>
    <Text style={styles.caption}>Green: four | Blue: six | Olive: other runs | Red: dismissal</Text>
    {shotZones.map(zone => {
      const entries = shots.filter(event => event.delivery?.shotZone === zone);
      if (!entries.length) return null;
      return <View key={zone} style={styles.row}><Text style={styles.label}>{shotLabel(zone)}</Text><Text style={styles.caption}>{entries.length} shots | {entries.reduce((sum, event) => sum + event.delivery!.batRuns, 0)} runs</Text></View>;
    })}
  </>;
}
const styles = StyleSheet.create({
  field: { width: 230, height: 230, borderRadius: 115, backgroundColor: colors.field, borderWidth: 1, borderColor: colors.green, alignSelf: 'center', marginVertical: 14 },
  innerRing: { width: 142, height: 142, borderRadius: 71, position: 'absolute', left: 43, top: 43, borderWidth: 1, borderColor: '#A6C5AD' },
  pitch: { position: 'absolute', width: 11, height: 38, left: 109, top: 77, backgroundColor: '#E1C89C', borderRadius: 2 },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.line, paddingVertical: 10 },
  label: { ...ui.fieldLabel, textTransform: 'capitalize', marginBottom: 0 },
});
