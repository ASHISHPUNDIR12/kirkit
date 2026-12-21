import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import PrimaryButton from '../components/PrimaryButton';
import TextField from '../components/TextField';
import GoogleSignIn from '../components/GoogleSignIn';
import ScoringChoices from '../components/ScoringChoices';
import { fetchMyProfile, getCachedProfile, publicMatchUrl, fetchApprovals, requestProfileApproval, reviewProfileApproval, cancelProfileApproval, syncPendingPublications, type ApprovalState } from '../services/api';
import { colors, ui } from '../theme/theme';
import type { CareerStats, MyProfile } from '../types/publication';

function StatGrid({ title, stats }: { title: string; stats: [string, string | number | null][] }) {
  return <View style={ui.card}>
    <Text style={styles.heading}>{title}</Text>
    <View style={styles.grid}>{stats.map(([label, value]) => <View key={label} style={styles.metric}>
      <Text style={styles.value}>{value ?? '—'}</Text><Text style={styles.label}>{label}</Text>
    </View>)}</View>
  </View>;
}
const overs = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
function Career({ stats, matches }: { stats: CareerStats; matches: MyProfile['matches'] }) {
  return <>
    <View style={[ui.card, styles.hero]}><View style={styles.grid}>
      {([['Matches', stats.matches], ['Runs', stats.runs], ['Wickets', stats.wickets]] as const).map(([label, value]) => <View style={styles.metric} key={label}><Text style={styles.heroValue}>{value}</Text><Text style={styles.heroLabel}>{label}</Text></View>)}
    </View></View>
    {matches.length > 1 ? <RecentForm matches={matches.slice(0,6).reverse()} /> : null}
    <StatGrid title="Batting" stats={[
      ['Innings', stats.battingInnings], ['Highest', stats.battingInnings ? `${stats.highest}${stats.highestNotOut ? '*' : ''}` : null], ['Average', stats.battingAverage], ['Strike rate', stats.battingStrikeRate], ['Balls faced', stats.ballsFaced], ['Not outs', stats.notOuts], ['4s', stats.fours], ['6s', stats.sixes], ['50s', stats.fifties], ['100s', stats.hundreds], ['Ducks', stats.ducks],
    ]} />
    <StatGrid title="Bowling" stats={[
      ['Innings', stats.bowlingInnings], ['Overs', overs(stats.ballsBowled)], ['Runs conceded', stats.runsConceded], ['Maidens', stats.maidens], ['Best figures', stats.bestBowling ? `${stats.bestBowling.wickets}/${stats.bestBowling.runs}` : null], ['Economy', stats.economy], ['Average', stats.bowlingAverage], ['Strike rate', stats.bowlingStrikeRate],
    ]} />
    <StatGrid title="Fielding" stats={ [['Catches', stats.catches], ['Stumpings', stats.stumpings], ['Run-outs', stats.runOuts]] } />
  </>;
}
function RecentForm({matches}: {matches: MyProfile['matches']}) {
  const max = Math.max(1,...matches.map(match=>match.metrics.runs));
  return <View style={ui.card}><Text style={styles.heading}>Recent batting form</Text><View style={styles.chart}>
    {matches.map((match,index)=><View key={match.id} style={styles.chartColumn} accessible accessibilityLabel={match.metrics.runs + ' runs on ' + new Date(match.date).toLocaleDateString()}><Text style={styles.chartValue}>{match.metrics.runs}</Text><View style={[styles.chartBar,{height:Math.max(4,Math.round(match.metrics.runs/max*75))},index===matches.length-1 && {backgroundColor:colors.green}]} /><Text style={styles.chartDate}>{new Date(match.date).toLocaleDateString(undefined,{day:'numeric',month:'short'})}</Text></View>)}
  </View></View>;
}
export default function MyProfileScreen() {
  const [data, setData] = useState<MyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [scorecardReference, setScorecardReference] = useState('');
  const [approvals,setApprovals]=useState<ApprovalState|null>(null);
  const [filter, setFilter] = useState('all');
  const lock = useRef(false);

  const refresh = useCallback(async (retryImmediately = false) => {
    setError('');
    try {
      const cached = await getCachedProfile();
      if (cached) setData(cached);
      try { await syncPendingPublications(retryImmediately); const [profile,review]=await Promise.all([fetchMyProfile(),fetchApprovals()]);setData(profile);setApprovals(review);setStale(false); }
      catch (failure) { setStale(!!cached); if (!cached) setError(failure instanceof Error ? failure.message : 'Unable to load your profile.'); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load profile.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  async function act(action:()=>Promise<unknown>) {
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try {await action();await refresh();}
    catch(e){setError(e instanceof Error?e.message:'Unable to process approval.');}
    finally{lock.current=false;setBusy(false);}
  }
  const groups = data?.breakdowns ?? [];
  const selected = groups.find(group => group.category + ':' + group.value === filter);
  const visibleMatches = (data?.matches ?? []).filter(match => {
    if (!selected) return true;
    return selected.value === String(selected.category === 'ball' ? match.ballType : selected.category === 'overs' ? match.oversLimit : match.matchFormat);
  });
  const label = (category: string, value: string) => category === 'overs' ? value + ' overs' : value.toLowerCase().replaceAll('_', ' ');
  return <SafeAreaView style={ui.screen}>
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={ui.back}><Text style={ui.backText}>← Match centre</Text></Pressable>
      <Text style={ui.title}>My cricket</Text>
      {loading ? <ActivityIndicator color={colors.green} /> : data?.profile ? <>
        <View style={styles.profileRow}><View style={styles.avatar}><Text style={styles.avatarText}>{data.profile.displayName.slice(0,2).toUpperCase()}</Text></View><View style={{flex:1}}><Text style={styles.profileName}>{data.profile.displayName}</Text><Text style={styles.verified}>{approvals?.emailVerified?'Email verified':'Player profile linked'}</Text></View></View>
        {stale ? <View style={styles.notice}><Text style={styles.hint}>Offline · Showing the last saved career statistics.</Text></View> : null}
        <Pressable accessibilityRole="button" onPress={() => { setLoading(true); void refresh(true); }} style={styles.refresh}><Text style={ui.backText}>↻ Refresh career stats</Text></Pressable>
        {groups.length ? <View style={ui.card}>
          <Text style={styles.heading}>Filter career statistics</Text>
          <ScoringChoices choices={[{ value: 'all', label: 'All matches' }, ...[...groups].sort((a,b) => a.category.localeCompare(b.category) || a.value.localeCompare(b.value)).map(group => ({ value: group.category + ':' + group.value, label: label(group.category, group.value) }))]} value={selected ? filter : 'all'} onSelect={setFilter} />
        </View> : null}
        {data.stats ? <Career stats={selected?.stats ?? data.stats} matches={visibleMatches} /> : null}
        <Text style={styles.heading}>Recent completed matches</Text>
        {visibleMatches.map(match => <View key={match.id} style={ui.card}>
          <Text style={styles.name}>{match.team1Name} vs {match.team2Name}</Text>
          <Text style={styles.hint}>{new Date(match.date).toLocaleDateString()} · {match.result ?? 'Completed'}</Text>
          <Text style={styles.name}>{match.metrics.runs} {match.metrics.runs===1?'run':'runs'} · {match.metrics.wickets} {match.metrics.wickets===1?'wicket':'wickets'} · {match.metrics.catches} {match.metrics.catches===1?'catch':'catches'}</Text>
          {match.shareCode ? <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(publicMatchUrl(match.shareCode!))} style={styles.refresh}><Text style={ui.backText}>View scorecard ›</Text></Pressable> : null}
        </View>)}
        {!visibleMatches.length ? <Text style={ui.subtitle}>{selected ? 'No recent matches in this selection.' : 'Your linked performances will appear here after scorers sync completed matches.'}</Text> : null}
      </> : <Text style={ui.subtitle}>Verify your email to see career stats for matches linked to your account.</Text>}
      {approvals?.emailVerified && !data?.profile?.approvedAt ? <>
        <Text style={styles.heading}>Link older match records</Text>
        <Text style={ui.subtitle}>New matches linked to your email appear automatically after syncing. For earlier records, enter a scorecard link and ask its scorers to approve your profile.</Text>
        <View style={ui.card}>
          <Text style={ui.fieldLabel}>Name on the scorecard</Text>
          <TextField accessibilityLabel="Name on the scorecard" value={name} onChangeText={setName} placeholder="Your cricket name" maxLength={60} editable={!busy} />
          <Text style={ui.fieldLabel}>Scorecard link or reference</Text>
          <TextField accessibilityLabel="Scorecard link or reference" value={scorecardReference} onChangeText={setScorecardReference} placeholder="Paste a Kirkit scorecard link" autoCapitalize="none" maxLength={256} editable={!busy} />
          {approvals?.own?.status==='PENDING' ? <>
            <Text style={styles.hint}>Approval pending: {approvals.own.approved} of {approvals.own.required} scorebook owners have approved.</Text>
            <PrimaryButton title="Cancel request" loading={busy} variant="secondary" onPress={()=>void act(cancelProfileApproval)}/>
          </> : <>
            {approvals?.own ? <Text style={styles.hint}>Previous request: {approvals.own.status.toLowerCase()}.</Text> : null}
            <PrimaryButton title="Request profile approval" loading={busy} disabled={!name.trim() || !scorecardReference.trim()} onPress={()=>void act(()=>requestProfileApproval(scorecardReference.trim().match(/(?:^|\/)([A-Za-z0-9_-]{24})(?:\/?(?:[?#].*)?)$/)?.[1] ?? scorecardReference.trim(),name))}/>
          </>}
          <Text style={styles.hint}>The existing scorebook owners must confirm who you are before historical records are linked.</Text>
        </View>
      </> : null}
      {approvals && !approvals.googleLinked ? <GoogleSignIn disabled={busy}/> : null}
      <Pressable accessibilityRole="button" onPress={()=>void refresh()} style={styles.refresh}><Text style={ui.backText}>Refresh profile and approvals</Text></Pressable>
      {approvals?.inbox.length ? <View style={ui.card}>
        <Text style={styles.heading}>Player approval requests</Text>
        {approvals.inbox.map(item=><View key={item.id} style={styles.notice}>
          <Text style={styles.name}>{item.displayName}</Text>
          <Text style={styles.hint}>{item.email}</Text>
          <Text style={styles.hint}>Approve only if you know this player from the matches you scored.</Text>
          <PrimaryButton title="Approve player" loading={busy} onPress={()=>void act(()=>reviewProfileApproval(item.id,true))}/>
          <PrimaryButton title="Reject request" loading={busy} variant="secondary" onPress={()=>void act(()=>reviewProfileApproval(item.id,false))}/>
        </View>)}
      </View>:null}
      {error ? <Text accessibilityRole="alert"  style={ui.error}>{error}</Text> : null}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  heading: { fontSize: 19, fontWeight: '800', marginBottom: 12, color: colors.ink },
  hero: { backgroundColor: colors.forest, borderColor:colors.forest },
  heroLabel: { color: colors.forestMuted,fontSize:12,fontWeight:'600' },
  profileRow: { flexDirection:'row',alignItems:'center',gap:12,marginTop:12,marginBottom:16 },
  avatar: {width:56,height:56,borderRadius:18,backgroundColor:colors.field,alignItems:'center',justifyContent:'center'},
  avatarText: {color:colors.green,fontSize:22,fontWeight:'800'},profileName:{color:colors.ink,fontSize:23,fontWeight:'800'},verified:{color:colors.green,fontSize:12,fontWeight:'700',marginTop:4},
  chart: {flexDirection:'row',alignItems:'flex-end',gap:8,paddingTop:8},
  chartColumn: {flex:1,alignItems:'center',gap:5},chartValue:{color:colors.ink,fontSize:12,fontWeight:'700'},
  chartBar:{borderTopLeftRadius:7,borderTopRightRadius:7,width:'70%',backgroundColor:colors.lime},
  chartDate:{color:colors.muted,fontSize:10},
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { flexBasis: '28%', flexGrow: 1, paddingVertical: 8 },
  heroValue: { fontSize: 30, fontWeight: '900', fontVariant: ['tabular-nums'], color: colors.lime },
  value: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'], color: colors.ink },
  label: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  hint: { fontSize: 13, color: colors.muted, lineHeight: 19, marginTop: 7 },
  name: { fontSize: 16, fontWeight: '700', color: colors.ink },
  notice: { padding: 12, backgroundColor: colors.lavender, borderRadius: 7 },
  refresh: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
