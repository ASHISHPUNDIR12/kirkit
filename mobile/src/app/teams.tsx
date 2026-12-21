import TextField from "../components/TextField";
import { colors, ui } from "../theme/theme";
import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addTeamPlayer, createTeam, setTeamPlayerEmail } from '../services/api';
import { useTeams } from '../hooks/useTeams';
import PrimaryButton from '../components/PrimaryButton';
import ScoringSheet from '../components/ScoringSheet';
import { normalizePlayerEmail } from '../../../backend/src/cricket-core/playerEmail';
export default function TeamsScreen() {
  const { teams, error: loadError, refresh } = useTeams();
  const [name, setName] = useState('');
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});
  const [playerEmails, setPlayerEmails] = useState<Record<string, string>>({});
  const [emailEditor, setEmailEditor] = useState<{id:string; name:string} | null>(null);
  const [emailValue, setEmailValue] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [reuseTeam, setReuseTeam] = useState<string | null>(null);
  const [reuseQuery, setReuseQuery] = useState('');
  function selectPlayer(teamId: string, name: string, email: string) {
    const normalized = normalizePlayerEmail(email);
    const existing = normalized && teams.find(team => team.id === teamId)?.players.find(player => player.email === normalized);
    if (existing) { setError(existing.name + ' is already in this squad.'); return; }
    const saved = normalized && teams.flatMap(team => team.players).find(player => player.email === normalized);
    setPlayerNames(values => ({ ...values, [teamId]: saved ? saved.name : name }));
    setPlayerEmails(values => ({ ...values, [teamId]: normalized ?? email }));
    setError('');
  }
  async function save(teamId?: string) {
    if (lock.current) return;
    if (!(teamId ? playerNames[teamId] : name)?.trim()) { setError(teamId ? 'Enter a player name.' : 'Enter a team name.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      if (teamId) { await addTeamPlayer(teamId, playerNames[teamId] ?? '', playerEmails[teamId] ?? ''); setPlayerNames(value => ({ ...value, [teamId]: '' })); setPlayerEmails(value => ({ ...value, [teamId]: '' })); }
      else { await createTeam(name); setName(''); }
      await refresh();
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to save.'); }
    finally { lock.current = false; setBusy(false); }
  }
  async function saveEmail() {
    if (!emailEditor || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await setTeamPlayerEmail(emailEditor.id, emailValue); await refresh(); setEmailEditor(null); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save email address.'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <SafeAreaView style={ui.screen}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
    <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/')} accessibilityRole="button" style={ui.back}><Text style={ui.backText}>← Match centre</Text></Pressable>
    <Text style={ui.title}>Your teams</Text>
    <Text style={ui.subtitle}>Build your squad once. Bring them to every game.</Text>
    <View style={styles.summary}><Text style={styles.summaryNumber}>{teams.length.toString().padStart(2, '0')}</Text><Text style={styles.summaryLabel}>SAVED TEAMS</Text><View style={styles.summaryDivider} /><Text style={styles.summaryNumber}>{teams.reduce((count, team) => count + team.players.length, 0).toString().padStart(2, '0')}</Text><Text style={styles.summaryLabel}>PLAYERS</Text></View>
    {error || loadError ? <Text accessibilityRole="alert" style={ui.error}>{error || loadError}</Text> : null}
    <View style={styles.section}><Text style={styles.heading}>Your squads</Text><Pressable onPress={() => void refresh()} accessibilityRole="button" accessibilityLabel="Refresh teams and statistics" style={styles.refresh}><Text style={styles.refreshText}>↻</Text></Pressable></View>
    {teams.map(team => <View key={team.id} style={ui.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === team.id }} onPress={() => setExpanded(expanded === team.id ? null : team.id)} style={styles.teamHeader}><View style={styles.numberBox}><Text style={styles.number}>{team.name.slice(0,2).toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={styles.teamName}>{team.name}</Text><Text style={styles.meta}>{team.players.length} players · View squad & stats</Text></View><Text style={styles.expand}>{expanded === team.id ? '−' : '+'}</Text></Pressable>
      {expanded === team.id ? <>
      {team.stats ? <View style={styles.record}>
        <Text style={ui.fieldLabel}>Team record</Text>
        <View style={styles.statsRow}>{[
          [team.stats.played, 'PLAYED'], [team.stats.won, 'WON'], [team.stats.lost, 'LOST'], [team.stats.tied, 'TIED'], [team.stats.noResult, 'NR']
        ].map(([value, label]) => <View key={label} style={styles.stat}><Text style={styles.statNumber}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>)}</View>
        <Text style={styles.meta}>Win rate {team.stats.winPercentage === null ? 'N/A' : team.stats.winPercentage + '%'} | {team.stats.inProgress} active</Text>
        {team.stats.recentForm.length ? <View style={styles.form}><Text style={styles.meta}>Recent form</Text>{team.stats.recentForm.map((outcome, index) => <View key={index} style={[styles.formResult, { backgroundColor: outcome === 'W' ? colors.lime : outcome === 'L' ? colors.coral : colors.subtle }]}><Text style={styles.emailText}>{outcome}</Text></View>)}</View> : null}
      </View> : null}
      {team.players.some(player => player.stats.matches > 0) ? <View style={styles.record}>
        <Text style={ui.fieldLabel}>Team leaders</Text>
        {([['Runs', 'runs'], ['Wickets', 'wickets'], ['Catches', 'catches']] as const).map(([label, key]) => {
          const leader = [...team.players].sort((a, b) => (b.stats[key] ?? 0) - (a.stats[key] ?? 0))[0];
          return (leader.stats[key] ?? 0) > 0 ? <View key={key} style={styles.leader}><Text style={styles.meta}>{label}</Text><Text style={styles.name}>{leader.name} | {leader.stats[key]}</Text></View> : null;
        })}
      </View> : null}
      {team.players.map(player => <View key={player.id} style={styles.player}><Text style={styles.name}>{player.name}</Text><View style={styles.statsRow}>{[[player.stats.matches, 'MATCHES'], [player.stats.runs, 'RUNS'], [player.stats.wickets, 'WICKETS']].map(([value, label]) => <View key={label} style={styles.stat}><Text style={styles.statNumber}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>)}</View><Text style={styles.meta}>Strike rate {player.stats.strikeRate?.toFixed(1) ?? '—'} · Average {player.stats.average?.toFixed(1) ?? '—'} · Economy {player.stats.economy?.toFixed(1) ?? '—'}</Text><Text style={styles.meta}>Bowling average {player.stats.bowlingAverage?.toFixed(1) ?? '—'} · Bowling SR {player.stats.bowlingStrikeRate?.toFixed(1) ?? '—'}</Text><Text style={styles.meta}>{player.stats.catches ?? 0} catches · {player.stats.stumpings ?? 0} stumpings · {player.stats.runOuts ?? 0} run-outs</Text><Pressable accessibilityRole='button' onPress={() => { setEmailEditor({id: player.id, name: player.name}); setEmailValue(player.email ?? ''); setError(''); }} style={styles.emailLink}><Text style={styles.emailText}>{player.email ? 'Email ' + player.email + ' · Edit' : '+ Link player email'}</Text></Pressable></View>)}
      {!team.players.length ? <Text style={styles.empty}>A team needs its people. Add your first player below.</Text> : null}
      <Text style={[ui.fieldLabel, { marginTop: 18 }]}>Add a player</Text>
      {teams.some(other => other.id !== team.id && other.players.some(player => player.email && !team.players.some(member => member.email === player.email))) ?
        <Pressable accessibilityRole="button" style={styles.emailLink} disabled={busy} onPress={() => { setReuseTeam(team.id); setReuseQuery(''); }}><Text style={styles.emailText}>+ Reuse an existing player</Text></Pressable> : null}
      {(() => {
        const email = normalizePlayerEmail(playerEmails[team.id] ?? '');
        const saved = email && teams.flatMap(other => other.players).find(player => player.email === email);
        return saved && saved.name.toLowerCase() !== (playerNames[team.id] ?? '').trim().toLowerCase() ?
          <Pressable accessibilityRole="button" onPress={() => selectPlayer(team.id, saved.name, saved.email ?? '')} style={styles.emailLink}><Text style={styles.emailText}>Use existing player: {saved.name}</Text></Pressable> : null;
      })()}
      <TextField accessibilityLabel={`New player for ${team.name}`} placeholder="Player’s name" value={playerNames[team.id] ?? ''} onChangeText={value => setPlayerNames(names => ({ ...names, [team.id]: value }))} maxLength={60} editable={!busy} autoCapitalize="words" returnKeyType="done" onSubmitEditing={() => void save(team.id)} />
      <TextField accessibilityLabel={`Email address for new player on ${team.name}`} placeholder="Email address (optional)" value={playerEmails[team.id] ?? ''} onChangeText={value => setPlayerEmails(emails => ({ ...emails, [team.id]: value }))} keyboardType="email-address" maxLength={254} editable={!busy} />
      <PrimaryButton title="Add to squad" variant="secondary" loading={busy} onPress={() => void save(team.id)} />
      </> : null}
    </View>)}
    <View style={[ui.card, { backgroundColor: colors.lavender }]}><Text style={styles.heading}>Start a new squad.</Text><Text style={styles.empty}>Give your team a name. Add players next.</Text><Text style={ui.fieldLabel}>Team name</Text><TextField accessibilityLabel="New team name" placeholder="e.g. The Boundary Boys" value={name} onChangeText={setName} maxLength={60} editable={!busy} autoCapitalize="words" returnKeyType="done" onSubmitEditing={() => void save()} /><PrimaryButton title="Create team" loading={busy} onPress={() => void save()} /></View>
  </ScrollView>
    {reuseTeam ? <ScoringSheet title="Select an existing player" onClose={() => setReuseTeam(null)}>
      <TextField accessibilityLabel="Search saved players" value={reuseQuery} onChangeText={setReuseQuery} placeholder="Search name or email" />
      {(() => {
        const current = teams.find(team => team.id === reuseTeam);
        const players = new Map(teams.filter(team => team.id !== reuseTeam).flatMap(team => team.players).filter(player => player.email && !current?.players.some(member => member.email === player.email)).map(player => [player.email, player]));
        const query = reuseQuery.trim().toLowerCase();
        const results = [...players.values()].filter(player => player.name.toLowerCase().includes(query) || player.email?.includes(query));
        return results.length ? results.map(player => <Pressable key={player.id} accessibilityRole="button" style={styles.player} onPress={() => { selectPlayer(reuseTeam, player.name, player.email ?? ''); setReuseTeam(null); }}>
          <Text style={styles.name}>{player.name}</Text><Text style={styles.meta}>Email {player.email}</Text>
        </Pressable>) : <Text style={styles.meta}>No matching saved players.</Text>;
      })()}
    </ScoringSheet> : null}
    {emailEditor ? <ScoringSheet title={`Player email: ${emailEditor.name}`} onClose={() => { setEmailEditor(null); setError(''); }} busy={busy} footer={<PrimaryButton title="Save email" loading={busy} onPress={() => void saveEmail()} />}>
      <Text style={styles.meta}>Link the player’s own email to reuse it when creating matches.</Text>
      <TextField accessibilityLabel="Player email" value={emailValue} onChangeText={setEmailValue} placeholder="player@gmail.com" keyboardType="email-address" maxLength={254} editable={!busy} />
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    </ScoringSheet> : null}
  </KeyboardAvoidingView></SafeAreaView>;
}
const styles = StyleSheet.create({ record: { backgroundColor: colors.field, borderRadius: 12, padding: 12, marginTop: 14 }, form: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 10 }, formResult: { borderRadius: 6, padding: 6, minWidth: 26, alignItems: 'center' }, leader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }, summary: { ...ui.card, backgroundColor: colors.forest, borderColor:colors.forest, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: 16 }, summaryNumber: { fontSize: 28, fontWeight: '900', color: colors.lime }, summaryLabel: { fontSize: 9, letterSpacing: 1, color: colors.forestMuted, fontWeight: '700' }, summaryDivider: { width: 1, height: 24, backgroundColor: colors.moss, marginHorizontal: 4 }, section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, heading: { color: colors.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.6 }, refresh: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, refreshText: { fontSize: 26, color: colors.ink }, teamHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 12 }, numberBox: { backgroundColor: colors.field, borderRadius: 12, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, number: { fontSize: 16, fontWeight: '800', color: colors.ink }, teamName: { fontSize: 20, fontWeight: '800', color: colors.ink }, meta: { fontSize: 11, lineHeight: 18, color: colors.muted, marginTop: 4 }, expand: { color: colors.ink, fontSize: 26 }, player: { paddingVertical: 18, borderBottomWidth: 1, borderColor: colors.line }, name: { fontSize: 17, fontWeight: '800', color: colors.ink }, statsRow: { flexDirection: 'row', marginTop: 12, marginBottom: 8 }, stat: { flex: 1 }, statNumber: { color: colors.ink, fontWeight: '800', fontSize: 23, fontVariant: ['tabular-nums'] }, statLabel: { fontSize: 8, letterSpacing: 1, color: colors.muted, marginTop: 3 }, emailLink: { minHeight: 44, justifyContent: 'center' }, emailText: { color: colors.green, fontWeight: '700', fontSize: 13 }, empty: { color: colors.muted, fontSize: 14, lineHeight: 22, marginVertical: 16 } });
