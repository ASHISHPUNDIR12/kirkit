import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import TextField from '../components/TextField';
import PrimaryButton from '../components/PrimaryButton';
import ScoringChoices from '../components/ScoringChoices';
import SquadPicker from '../components/SquadPicker';
import { colors, ui } from '../theme/theme';
import { useTeams } from '../hooks/useTeams';
import { createMatch } from '../services/api';
import type { MatchMetadata } from '../types/api';

const steps = ['Teams', 'Rules', 'Squads'];
const presets = (values: number[], unit: string) => values.map(value => ({ value: String(value), label: String(value), accessibilityLabel: `${value} ${unit}` }));

export default function CreateMatchScreen() {
  const { teams, error: rosterError } = useTeams();
  const [step, setStep] = useState(0);
  const [team1Id, setTeam1Id] = useState<string>();
  const [team2Id, setTeam2Id] = useState<string>();
  const [team1Name, setTeam1Name] = useState('');
  const [team2Name, setTeam2Name] = useState('');
  const [overs, setOvers] = useState('5');
  const [size, setSize] = useState('11');
  const [quota, setQuota] = useState('');
  const [freeHit, setFreeHit] = useState(true);
  const [advanced, setAdvanced] = useState(false);
  const [ground, setGround] = useState('');
  const [ballType, setBallType] = useState<NonNullable<MatchMetadata['ballType']>>('TENNIS');
  const [pitchType, setPitchType] = useState<NonNullable<MatchMetadata['pitchType']> | ''>('');
  const [matchFormat, setMatchFormat] = useState<NonNullable<MatchMetadata['matchFormat']>>('LIMITED_OVERS');
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [wagonWheelEnabled, setWagonWheelEnabled] = useState(false);
  const [squad1, setSquad1] = useState<string[]>([]);
  const [squad2, setSquad2] = useState<string[]>([]);
  const [emails1, setEmails1] = useState<Record<string, string | null>>({});
  const [emails2, setEmails2] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const sizeNumber = Number(size);

  function teamError() {
    if (!team1Name.trim() || !team2Name.trim()) return 'Enter both team names.';
    if (team1Name.trim().toLowerCase() === team2Name.trim().toLowerCase()) return 'Choose two different teams.';
    return '';
  }
  function scheduledAt() {
    if (!scheduledDate.trim() && !scheduledTime.trim()) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate) || !/^\d{2}:\d{2}$/.test(scheduledTime)) throw new Error('Enter match date as YYYY-MM-DD and time as HH:MM.');
    const [year, month, day] = scheduledDate.split('-').map(Number);
    const [hour, minute] = scheduledTime.split(':').map(Number);
    const date = new Date(year, month - 1, day, hour, minute);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) throw new Error('Enter a real match date and time.');
    return date.toISOString();
  }
  function rulesError() {
    try { scheduledAt(); } catch (error) { return error instanceof Error ? error.message : 'Invalid date'; }
    if (!/^\d+$/.test(overs) || Number(overs) < 1 || Number(overs) > 2147483647) return 'Enter a valid number of overs.';
    if (!Number.isInteger(sizeNumber) || sizeNumber < 2 || sizeNumber > 11) return 'Choose between 2 and 11 players per side.';
    if (quota.trim() && (!/^\d+$/.test(quota) || Number(quota) < 1 || Number(quota) > Number(overs))) return 'Bowler limit must be between 1 and the match over limit.';
    return '';
  }
  function next() {
    const issue = step === 0 ? teamError() : rulesError();
    if (issue) { setError(issue); return; }
    setError(''); setStep(step + 1);
  }
  function back() {
    setError('');
    if (step > 0) setStep(step - 1);
    else router.replace('/');
  }
  async function save(upcoming = false) {
    if (submitting.current) return;
    const issue = teamError() || rulesError();
    if (issue) { setError(issue); return; }
    if ((squad1.length && squad1.length !== sizeNumber) || (squad2.length && squad2.length !== sizeNumber)) {
      setError(`Select ${sizeNumber} players in each squad you enter, or clear that squad and add players while scoring.`); return;
    }
    submitting.current = true; setSaving(true); setError('');
    try {
      const match = await createMatch({ saveTeams: true, team1Name: team1Name.trim(), team2Name: team2Name.trim(), team1Id, team2Id, oversLimit: Number(overs),
        ground, ballType, pitchType: pitchType || null, matchFormat, scheduledAt: scheduledAt(), wagonWheelEnabled,
        playersPerSide: sizeNumber, bowlerOversLimit: quota.trim() ? Number(quota) : null, freeHitEnabled: freeHit, team1Squad: squad1, team2Squad: squad2, playerLinks: [
          ...squad1.filter(name => Object.hasOwn(emails1, name)).map(name => ({ side: 1 as const, name, email: emails1[name] })),
          ...squad2.filter(name => Object.hasOwn(emails2, name)).map(name => ({ side: 2 as const, name, email: emails2[name] })),
        ] });
      if (upcoming) router.replace({ pathname: '/matches/[matchId]', params: { matchId: match.id } });
      else router.replace({ pathname: '/setup-innings', params: { matchId: match.id, team1Name: match.team1Name, team2Name: match.team2Name } });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save match.'); }
    finally { submitting.current = false; setSaving(false); }
  }
  return <SafeAreaView style={ui.screen}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
        <Pressable accessibilityRole="button" onPress={back} disabled={saving} style={ui.back}><Text style={ui.backText}>← {step ? 'Back' : 'Match centre'}</Text></Pressable>
        <View style={styles.progress}>{steps.map((label, index) => <View key={label} style={styles.progressItem}><View style={[styles.progressBar, index <= step && { backgroundColor: colors.green }]} /><Text style={[styles.progressLabel, index === step && { color: colors.ink, fontWeight: '800' }]}>{label}</Text></View>)}</View>
        <Text style={ui.title}>{step === 0 ? 'Choose teams' : step === 1 ? 'Match rules' : 'Playing squads'}</Text>
        {step > 0 ? <Text style={ui.subtitle}>{team1Name} vs {team2Name}{step === 2 ? ` · ${overs} overs` : ''}</Text> : <Text style={ui.subtitle}>Pick saved teams or enter new names.</Text>}
        {step === 0 ? <View style={ui.card}>
          {rosterError ? <Text style={ui.error}>{rosterError} You can still enter team names.</Text> : null}
          <Text style={ui.fieldLabel}>Team 1</Text>
          <ScoringChoices choices={teams.filter(team => team.id !== team2Id).map(team => ({ value: team.id, label: team.name }))} value={team1Id} onSelect={id => { setTeam1Id(id); setTeam1Name(teams.find(t => t.id === id)!.name); setSquad1([]); setEmails1({}); }} />
          <TextField accessibilityLabel="Team 1 name" value={team1Name} onChangeText={value => {setTeam1Name(value); setTeam1Id(undefined); setSquad1([]); setEmails1({});}} maxLength={60} placeholder="Team name" />
          <Text style={ui.fieldLabel}>Team 2</Text>
          <ScoringChoices choices={teams.filter(team => team.id !== team1Id).map(team => ({ value: team.id, label: team.name }))} value={team2Id} onSelect={id => { setTeam2Id(id); setTeam2Name(teams.find(t => t.id === id)!.name); setSquad2([]); setEmails2({}); }} />
          <TextField accessibilityLabel="Team 2 name" value={team2Name} onChangeText={value => {setTeam2Name(value); setTeam2Id(undefined); setSquad2([]); setEmails2({});}} maxLength={60} placeholder="Team name" />
        </View> : step === 1 ? <View style={ui.card}>
          <Text style={ui.fieldLabel}>Match format</Text>
          <ScoringChoices choices={[{ value: 'LIMITED_OVERS', label: 'Limited overs' }, { value: 'BOX_CRICKET', label: 'Box cricket' }]} value={matchFormat} onSelect={setMatchFormat} />
          <Text style={ui.fieldLabel}>Ground</Text>
          <TextField accessibilityLabel="Ground" value={ground} onChangeText={setGround} placeholder="Add ground or locality" maxLength={120} />
          <Text style={ui.fieldLabel}>Ball type</Text>
          <ScoringChoices choices={[{ value: 'TENNIS', label: 'Tennis' }, { value: 'LEATHER', label: 'Leather' }, { value: 'RUBBER', label: 'Rubber' }, { value: 'OTHER', label: 'Other' }]} value={ballType} onSelect={setBallType} />
          <Text style={ui.fieldLabel}>Pitch</Text>
          <ScoringChoices choices={[{ value: '', label: 'Unspecified' }, { value: 'TURF', label: 'Turf' }, { value: 'MATTING', label: 'Matting' }, { value: 'CEMENT', label: 'Cement' }, { value: 'OTHER', label: 'Other' }]} value={pitchType} onSelect={setPitchType} />
          <Text style={ui.fieldLabel}>Schedule (optional)</Text>
          <TextField accessibilityLabel="Match date" value={scheduledDate} onChangeText={setScheduledDate} placeholder="YYYY-MM-DD" maxLength={10} keyboardType="numbers-and-punctuation" />
          <TextField accessibilityLabel="Match time" value={scheduledTime} onChangeText={setScheduledTime} placeholder="HH:MM (24-hour)" maxLength={5} keyboardType="numbers-and-punctuation" />
          <Text style={ui.fieldLabel}>Overs per innings</Text>
          <ScoringChoices choices={presets([3, 5, 6, 8, 10, 15, 20, 50], 'overs')} value={overs} onSelect={setOvers} compact />
          <TextField accessibilityLabel="Number of overs" value={overs} onChangeText={setOvers} keyboardType="number-pad" maxLength={10} placeholder="Custom overs" />
          <Text style={ui.fieldLabel}>Players per side</Text>
          <ScoringChoices choices={presets([2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'players')} value={size} onSelect={value => { setSize(value); setSquad1(old => old.slice(0, Number(value))); setSquad2(old => old.slice(0, Number(value))); }} compact />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: wagonWheelEnabled }} onPress={() => setWagonWheelEnabled(!wagonWheelEnabled)} style={[styles.rule, wagonWheelEnabled && styles.ruleSelected]}><Text style={styles.ruleText}>Track shot directions (wagon wheel)</Text><Text style={styles.ruleText}>{wagonWheelEnabled ? 'On' : 'Off'}</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => setAdvanced(!advanced)} style={styles.settings}><Text style={styles.settingsText}>Additional rules {advanced ? '−' : '+'}</Text></Pressable>
          {advanced ? <>
            <Text style={ui.fieldLabel}>Maximum overs per bowler</Text>
            <TextField accessibilityLabel="Maximum overs per bowler" value={quota} onChangeText={setQuota} keyboardType="number-pad" placeholder="Unlimited" />
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: freeHit }} onPress={() => setFreeHit(!freeHit)} style={[styles.rule, freeHit && styles.ruleSelected]}><Text style={styles.ruleText}>Free hit after no-ball</Text><Text style={styles.ruleText}>{freeHit ? '✓' : '○'}</Text></Pressable>
          </> : <Text style={styles.hint}>{freeHit ? 'Free hit enabled' : 'Free hit disabled'} · {quota ? quota + ' overs per bowler' : 'No bowling quota'}</Text>}
        </View> : <>
          <SquadPicker team={team1Name} available={teams.find(t => t.id === team1Id)?.players.map(p => p.name) ?? []} selected={squad1} size={sizeNumber} onChange={setSquad1} emails={emails1} knownEmails={Object.fromEntries((teams.find(t => t.id === team1Id)?.players ?? []).map(p => [p.name, p.email ?? null]))} onEmail={(name, email) => setEmails1(old => ({...old, [name]: email}))} />
          <SquadPicker team={team2Name} available={teams.find(t => t.id === team2Id)?.players.map(p => p.name) ?? []} selected={squad2} size={sizeNumber} onChange={setSquad2} emails={emails2} knownEmails={Object.fromEntries((teams.find(t => t.id === team2Id)?.players ?? []).map(p => [p.name, p.email ?? null]))} onEmail={(name, email) => setEmails2(old => ({...old, [name]: email}))} />
        </>}
        {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
        <PrimaryButton title={step === 2 ? 'Continue to toss' : 'Continue'} loading={saving} onPress={step === 2 ? () => void save() : next} />
        {step === 2 ? <PrimaryButton title="Save as upcoming match" variant="secondary" disabled={saving} onPress={() => void save(true)} /> : null}
        {step === 2 && !squad1.length && !squad2.length ? <Text style={styles.skip}>Squads are optional. You can enter player names during the match.</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6, marginBottom: 20 }, progressItem: { flex: 1, gap: 6 }, progressBar: { height: 4, borderRadius: 2, backgroundColor: colors.line },
  progressLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  settings: { minHeight: 44, justifyContent: 'center' }, settingsText: { color: colors.green, fontSize: 15, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 12, marginBottom: 6 },
  rule: { minHeight: 50, padding: 12, backgroundColor: colors.white, borderColor: colors.line, borderWidth: 1, borderRadius: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ruleSelected: { backgroundColor: colors.lime, borderColor: colors.green }, ruleText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  skip: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 12, textAlign: 'center' },
});
