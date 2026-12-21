import PrimaryButton from "../../components/PrimaryButton";
import { colors, ui } from "../../theme/theme";
import ScorecardDetails from "../../components/ScorecardDetails";
import MatchAnalysis from "../../components/MatchAnalysis";
import MatchSummary from "../../components/MatchSummary";
import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMatch } from '../../services/api';
import type { MatchDetails } from '../../types/api';
import { exportScorecardPdf } from '../../export/pdf';

import { deliveryLabel } from '../../cricket/scorecard';

export default function MatchDetailsScreen() {
  const { matchId: rawMatchId } = useLocalSearchParams<{ matchId?: string | string[] }>();
  const matchId = Array.isArray(rawMatchId) ? rawMatchId[0] ?? '' : rawMatchId ?? '';
  const [match, setMatch] = useState<MatchDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [section, setSection] = useState<'Summary' | 'Scorecard' | 'Analysis' | 'Commentary'>('Scorecard');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const downloadScorecard = async () => {
    if (!match) return;
    setExporting(true);
    setExportError('');
    try {
      await exportScorecardPdf(match);
    } catch (exportFailure) {
      setExportError(exportFailure instanceof Error ? `Could not create or share the PDF. ${exportFailure.message}` : 'Could not create or share the PDF. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const loadMatch = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMatch(await getMatch(matchId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load this match.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    getMatch(matchId).then(result => { if (active) setMatch(result); })
      .catch(loadError => { if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load this match.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [matchId]));

  const currentInnings = match?.innings.find(innings => innings.inningsNumber === match.currentInnings);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace("/")} style={styles.back}><Text style={styles.backText}>← Back</Text></Pressable>
        <Text style={styles.label}>Match scorecard</Text>
        {loading && !match ? <ActivityIndicator color={colors.ink} accessibilityLabel="Loading match" style={styles.loader} /> : null}
        {error ? <View style={styles.card}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={loadMatch} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View> : null}
        {match ? (
          <>
            <View style={styles.matchHero}>
              <View style={styles.matchMeta}><Text style={styles.matchFormat}>{match.oversLimit} overs · {match.playersPerSide ?? 11} players</Text><Text style={styles.matchStatus}>{match.status === 'COMPLETED' ? 'Finished' : match.status === 'IN_PROGRESS' ? 'Live' : 'Upcoming'}</Text></View>
              {match.ground || match.ballType || match.pitchType || match.scheduledAt ? <Text style={styles.matchFormat}>{[match.ground, match.ballType?.toLowerCase(), match.pitchType?.toLowerCase(), match.matchFormat?.replaceAll('_', ' ').toLowerCase(), match.scheduledAt ? new Date(match.scheduledAt).toLocaleString() : null].filter(Boolean).join(' | ')}</Text> : null}
              {[match.team1Name,match.team2Name].map((team,index)=>{
                const score=match.innings.find(innings=>innings.battingTeamName===team);
                return <View key={index} style={styles.matchTeam}><View style={styles.matchAvatar}><Text style={styles.matchInitial}>{team.slice(0,2).toUpperCase()}</Text></View><Text style={styles.matchName}>{team}</Text>{score?<View style={{alignItems:'flex-end'}}><Text style={styles.matchTotal}>{score.runs}/{score.wickets}</Text><Text style={styles.matchFormat}>{score.completedOvers}.{score.ballsInCurrentOver} ov</Text></View>:<Text style={styles.matchFormat}>–</Text>}</View>;
              })}
              {match.result ? <Text style={styles.matchResult}>{match.result}</Text> : match.tossWinner ? <Text style={styles.matchFormat}>{match.tossWinner} won toss, chose to {match.tossDecision?.toLowerCase()}</Text> : null}
            </View>
            {[match.team1Squad, match.team2Squad].map((squad, index) => squad?.length ? <Text key={index} style={styles.squad}>{index ? match.team2Name : match.team1Name} squad: {squad.join(", ")}</Text> : null)}
            {currentInnings ? <PrimaryButton title={currentInnings.status==='IN_PROGRESS'?'Continue scoring':'Open scoreboard / undo'} onPress={()=>router.push({pathname:'/innings/[inningsId]',params:{inningsId:currentInnings.id}})} /> : null}
            <View style={styles.exportCard}>
              <Pressable accessibilityRole="button" accessibilityLabel="Share live score & link players" onPress={() => router.push({pathname:'/publish-match',params:{matchId:match.id}})} style={({pressed})=>[styles.exportAction,pressed&&{opacity:0.7}]}><Text style={styles.exportText}>Share & players</Text><Text style={styles.exportIcon}>↗</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Download scorecard PDF" accessibilityState={{busy:exporting,disabled:exporting}} disabled={exporting} onPress={downloadScorecard} style={({pressed})=>[styles.exportAction,pressed&&{opacity:0.7}]}><Text style={styles.exportText}>{exporting?'Preparing…':'PDF scorecard'}</Text><Text style={styles.exportIcon}>↓</Text></Pressable>
            </View>
            {exportError ? <Text accessibilityRole="alert" style={styles.error}>{exportError}</Text> : null}
            {match.innings.length === 0 ? <View style={styles.card}><Text style={styles.empty}>The teams are ready. Pick your opening players to get started.</Text><PrimaryButton title="Set up first innings" onPress={() => router.push({ pathname: '/setup-innings', params: { matchId: match.id, team1Name: match.team1Name, team2Name: match.team2Name } })} /></View> : null}
            {match.innings.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>{(['Summary', 'Scorecard', 'Commentary', 'Analysis'] as const).map(tab => <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: section === tab }} style={[styles.sectionTab, section === tab && { backgroundColor: colors.lime }]} onPress={() => setSection(tab)}><Text style={styles.tabText}>{tab}</Text></Pressable>)}</ScrollView> : null}
            {section === 'Summary' ? <MatchSummary match={match} /> : null}
            {section === 'Analysis' ? <MatchAnalysis match={match} /> : null}
            {(section === 'Scorecard' || section === 'Commentary') && match.innings.length > 1 ? <View style={styles.tabs}>{match.innings.map(innings => <Pressable key={innings.id} accessibilityRole="tab" accessibilityState={{ selected: (selectedInnings ?? match.currentInnings) === innings.inningsNumber }} onPress={() => { setSelectedInnings(innings.inningsNumber); setShowHistory(false); }} style={[styles.tab, (selectedInnings ?? match.currentInnings) === innings.inningsNumber && { backgroundColor: colors.lime }]}><Text style={styles.tabText}>Innings {innings.inningsNumber}</Text><Text style={styles.tabTeam}>{innings.battingTeamName}</Text></Pressable>)}</View> : null}
            {(section === 'Scorecard' || section === 'Commentary') && match.innings.filter(innings => innings.inningsNumber === (selectedInnings ?? match.currentInnings)).map(innings => (
              <View key={innings.id} style={styles.card}>
                <View style={styles.inningSummary}><View style={{flex:1}}><Text style={styles.inningsLabel}>INNINGS {innings.inningsNumber}</Text><Text style={styles.battingTeam}>{innings.battingTeamName}</Text><Text style={styles.overs}>{innings.completedOvers}.{innings.ballsInCurrentOver} overs · {innings.status === 'COMPLETED' ? 'Complete' : 'In progress'}</Text></View><Text style={styles.score}>{innings.runs}/{innings.wickets}</Text></View>
                <View style={styles.divider} />
                {innings.awardedPenaltyRuns ? <Text style={styles.overs}>{innings.awardedPenaltyRuns} penalty runs awarded while fielding.</Text> : null}
                {innings.endReason ? <Text style={styles.overs}>{innings.endReason.replaceAll('_', ' ').toLowerCase()}</Text> : null}
                {section === 'Scorecard' && innings.scorecard ? <ScorecardDetails card={innings.scorecard} /> : null}
                {section === 'Scorecard' && (() => {
                  const squad = innings.battingTeamName === match.team1Name ? match.team1Squad : match.team2Squad;
                  const absent = squad?.filter(name => !innings.players.some(p => p.playerType === 'BATSMAN' && p.playerName.toLowerCase() === name.toLowerCase()));
                  return absent?.length ? <Text style={styles.overs}>Yet to bat / did not bat: {absent.join(', ')}</Text> : null;
                })()}

                {section === 'Scorecard' && innings.ballEvents.length ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHistory }} onPress={() => setShowHistory(!showHistory)} style={styles.historyToggle}><Text style={styles.section}>Delivery history ({innings.ballEvents.length})</Text><Text style={styles.tabText}>{showHistory ? '−' : '+'}</Text></Pressable> : null}
                {section === 'Commentary' && !innings.ballEvents.length ? <Text style={styles.empty}>No deliveries recorded.</Text> : null}
                {(section === 'Commentary' || showHistory) && [...innings.ballEvents].sort((a, b) => section === 'Commentary' ? b.sequence - a.sequence : a.sequence - b.sequence).map(event => (
                  <View key={event.id} style={styles.eventRow}><Text style={styles.eventPosition}>{event.overNumber - 1}.{event.ballNumber}</Text><Text style={styles.eventBatter}>{section === 'Commentary' ? event.bowlerName + ' to ' + event.batsmanName : event.batsmanName}</Text><Text style={styles.eventResult}>{deliveryLabel(event)}</Text></View>
                ))}
              </View>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
 matchHero: { backgroundColor:colors.forest,borderRadius:20,padding:16,marginBottom:12,gap:12 },
 matchMeta: { flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8 },
 matchStatus: { color:colors.lime,fontWeight:'800',fontSize:12 },
 matchFormat: { color:colors.forestMuted,fontSize:12,lineHeight:18 },
 matchTeam: {flexDirection:'row',alignItems:'center',gap:10},
 matchAvatar: { width:34,height:34,borderRadius:11,backgroundColor:colors.moss,alignItems:'center',justifyContent:'center' },
 matchInitial: { color:colors.lime,fontWeight:'800',fontSize:12 },
 matchName: { color:colors.white,fontSize:17,fontWeight:'800',flex:1 },
 matchTotal: { color:colors.white,fontVariant:['tabular-nums'],fontSize:24,fontWeight:'900',letterSpacing:-0.7 },
 matchResult: { color:colors.lime,fontWeight:'800',fontSize:14,lineHeight:20,borderTopWidth:1,borderColor:colors.moss,paddingTop:10 },
 squad: {color:colors.muted,fontSize:12,lineHeight:18,marginBottom:8},

 screen: ui.screen, content: ui.content, back: ui.back, backText: ui.backText, label: ui.eyebrow, loader: { padding: 32 }, title: ui.title, exportCard: { marginTop: 8, marginBottom: 14, flexDirection:'row',gap:8 }, exportAction:{ flex:1,minHeight:52,paddingHorizontal:10,paddingVertical:9,borderWidth:1,borderColor:colors.line,borderRadius:12,backgroundColor:colors.white,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6 },exportText:{color:colors.ink,fontSize:13,fontWeight:'700',flex:1},exportIcon:{color:colors.green,fontSize:19,fontWeight:'700'},inningSummary:{flexDirection:'row',alignItems:'center',gap:10},
 versus: { ...ui.subtitle, marginTop: 8 }, card: ui.card, resultCard: { ...ui.card, backgroundColor: colors.lime }, result: { color: colors.ink, fontWeight: '800', fontSize: 21, lineHeight: 28 }, empty: { color: colors.muted, fontSize: 15, lineHeight: 23, marginBottom: 20 }, inningsLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 }, battingTeam: { color: colors.ink, fontSize: 24, fontWeight: '800', marginTop: 8 }, score: { color: colors.ink, fontSize: 30, letterSpacing: -1.5, fontWeight: '900', marginTop: 6, fontVariant: ['tabular-nums'] }, overs: { color: colors.muted, fontSize: 12, marginTop: 4 }, divider: ui.divider,
 section: { color: colors.ink, fontSize: 14, fontWeight: '800', flex: 1 }, eventRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 10 }, eventPosition: { color: colors.muted, width: 36, fontSize: 12 }, eventBatter: { color: colors.ink, flex: 1, fontSize: 13 }, eventResult: { color: colors.ink, fontWeight: '800', minWidth: 45, textAlign: 'right' }, error: ui.error, retry: ui.back, retryText: ui.backText,
 sectionTab: { minWidth: 88, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingVertical: 12, alignItems: 'center' }, tabs: { flexDirection: 'row', gap: 10, marginBottom: 18 }, tab: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 13, padding: 12, minHeight: 64 }, tabText: { color: colors.ink, fontSize: 14, fontWeight: '800' }, tabTeam: { color: colors.muted, fontSize: 11, marginTop: 4 }, historyToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, borderTopWidth: 1, borderColor: colors.ink, marginTop: 22 },
});
