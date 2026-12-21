import { StyleSheet, Text, View } from 'react-native';
import { calculateMatchRatings } from '../../../backend/src/cricket-core/matchRatings';
import type { MatchDetails } from '../types/api';
import { colors, ui } from '../theme/theme';

export default function MatchSummary({ match }: { match: MatchDetails }) {
  const rating = calculateMatchRatings(match);
  const awards = [
    ['Player of the match', rating.playerOfMatch],
    ['Best batter', rating.bestBatter],
    ['Best bowler', rating.bestBowler],
    ['Fighter of the match', rating.fighter],
  ] as const;
  return <>
    <View style={ui.card}>
      <Text style={styles.heading}>{match.status === 'COMPLETED' ? 'Match performances' : 'Current leaders'}</Text>
      {awards.map(([label, row]) => row ? <View key={label} style={styles.award}><Text style={styles.caption}>{label}</Text><Text style={styles.name}>{row.name}</Text><Text style={styles.caption}>{row.team} | {row.runs} runs | {row.wickets} wickets</Text></View> : null)}
      {!rating.rankings.length ? <Text style={ui.subtitle}>Player performances will appear after scoring.</Text> : null}
    </View>
    {rating.rankings.length ? <View style={ui.card}>
      <Text style={styles.heading}>Kirkit match ratings</Text>
      {rating.rankings.map((row, index) => <View style={styles.row} key={JSON.stringify([row.team, row.name])}>
        <Text style={styles.rank}>{index + 1}</Text><View style={{ flex: 1 }}><Text style={styles.name}>{row.name}</Text><Text style={styles.caption}>{row.team}</Text><Text style={styles.caption}>Bat {row.batting} | Bowl {row.bowling} | Field {row.fielding}</Text></View><Text style={styles.points}>{row.total}</Text>
      </View>)}
      <Text style={styles.caption}>Ratings use runs, scoring pace, wickets, economy, maidens and credited fielding. The top three performers are considered for player of the match, with priority to the winning team.</Text>
    </View> : null}
  </>;
}
const styles = StyleSheet.create({
  heading: { fontSize: 19, fontWeight: '800', color: colors.ink, marginBottom: 14 },
  award: { backgroundColor: colors.field, padding: 14, borderRadius: 12, marginBottom: 9 },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 19 },
  name: { color: colors.ink, fontWeight: '800', fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line },
  rank: { color: colors.green, fontSize: 16, fontWeight: '800', minWidth: 22 },
  points: { fontSize: 20, fontWeight: '800', color: colors.ink },
});
