import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { MatchListItem } from '../types/api';
import { MatchStatusBadge, SyncStatusBadge } from './StatusBadge';
import { colors, ui } from '../theme/theme';

const initials = (name: string) => { const words=name.trim().split(/\s+/); return (words.length===1 ? words[0].slice(0,2) : words.slice(0,2).map(word=>word[0]).join('')).toUpperCase(); };

export default function MatchCard({ match }: { match: MatchListItem }) {
  const live = match.status === 'IN_PROGRESS';
  return <Pressable accessibilityRole="button" accessibilityLabel={`Open ${match.team1Name} versus ${match.team2Name}`}
    onPress={() => router.push({ pathname: '/matches/[matchId]', params: { matchId: match.id } })}
    style={({ pressed }) => [styles.card, live && styles.liveCard, pressed && { opacity: 0.82 }]}>
    <View style={styles.top}>
      <View style={styles.badges}>
        <MatchStatusBadge status={match.status} />
        {match.syncState ? <SyncStatusBadge state={match.syncState} /> : null}
      </View>
      <Text maxFontSizeMultiplier={1.3} style={styles.meta}>{match.oversLimit} ov</Text>
    </View>
    {[match.team1Name, match.team2Name].map((team, index) => {
      const score = match.scores.find(item=>item.battingTeamName===team);
      return <View key={index} style={styles.teamRow}>
        <View style={[styles.avatar,index===1 && styles.avatarAway]}><Text maxFontSizeMultiplier={1.2} style={styles.initial}>{initials(team)}</Text></View>
        <Text numberOfLines={2} style={styles.team}>{team}</Text>
        {score ? <View style={styles.scoreGroup}><Text maxFontSizeMultiplier={1.25} style={styles.score}>{score.runs}/{score.wickets}</Text><Text maxFontSizeMultiplier={1.25} style={styles.overs}>{score.completedOvers}.{score.ballsInCurrentOver} ov</Text></View> : <Text style={styles.overs}>–</Text>}
      </View>;
    })}
    <View style={styles.footer}><Text style={[styles.date,match.result && styles.result]}>{match.result || new Date(match.scheduledAt ?? match.createdAt).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</Text><Text maxFontSizeMultiplier={1.25} style={styles.action}>{live ? 'Scorecard' : 'View match'} <Text style={styles.arrow}>›</Text></Text></View>
  </Pressable>;
}
const styles = StyleSheet.create({
  card: { ...ui.card, padding: 14, marginBottom: 10 },
  liveCard: { borderColor: colors.liveBorder },
  top: { flexDirection:'row', alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:12,flexWrap:'wrap' },
  badges: { flexDirection:'row', alignItems:'center', gap:6, flexWrap:'wrap', flexShrink:1 },
  meta: { color:colors.muted,fontSize:12,fontWeight:'700' },
  teamRow: { flexDirection:'row',alignItems:'center',gap:12,marginBottom:11 },
  avatar: { width:38,height:38,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:colors.field,borderWidth:1,borderColor:'#C7E4D0' },
  avatarAway: { backgroundColor:colors.lavender,borderColor:'#C9D4F5' }, initial: { fontWeight:'800',fontSize:13,color:colors.ink },
  team: { fontSize:16,fontWeight:'700',color:colors.ink,flex:1,letterSpacing:-0.25 },
  scoreGroup: { alignItems:'flex-end',flexShrink:0 }, score: { fontSize:21,fontWeight:'800',fontVariant:['tabular-nums'],color:colors.ink,letterSpacing:-0.5 },
  overs: { fontSize:11,color:colors.muted,fontWeight:'600' },
  footer: { borderTopWidth:1,borderColor:colors.line,paddingTop:10,flexDirection:'row',alignItems:'center',gap:12 },
  date: { color:colors.muted,fontSize:12,lineHeight:18,flex:1 }, result: { color:colors.green,fontWeight:'700' },
  action: { color:colors.green,fontSize:12,fontWeight:'800',flexShrink:0 }, arrow: { fontSize:18 },
});
