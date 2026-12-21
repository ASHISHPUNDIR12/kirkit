import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import PrimaryButton from '../components/PrimaryButton';
import ScoringChoices from '../components/ScoringChoices';
import PlayerPicker from '../components/PlayerPicker';
import { colors, ui } from '../theme/theme';
import { useTeams } from '../hooks/useTeams';
import { getMatch, startMatch } from '../services/api';
import type { MatchDetails } from '../types/api';

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default function SetupInningsScreen() {
  const params = useLocalSearchParams<{matchId?: string | string[]; team1Name?: string | string[]; team2Name?: string | string[]}>();
  const matchId = firstParam(params.matchId);
  const team1Name = firstParam(params.team1Name);
  const team2Name = firstParam(params.team2Name);
  const [step, setStep] = useState<'toss' | 'players'>('toss');
  const [battingTeam, setBattingTeam] = useState(team1Name);
  const [tossWinner, setTossWinner] = useState('');
  const [tossDecision, setTossDecision] = useState<'BAT' | 'BOWL'>('BAT');
  const [striker, setStriker] = useState('');
  const [nonStriker, setNonStriker] = useState('');
  const [bowler, setBowler] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const { teams } = useTeams();
  const [match, setMatch] = useState<MatchDetails | null>(null);
  useEffect(() => {
    let active = true;
    getMatch(matchId).then(value => { if (active) setMatch(value); })
      .catch(failure => { if (active) setError(failure instanceof Error ? failure.message : 'Unable to load match.'); });
    return () => { active = false; };
  }, [matchId]);
  const battingFirst = battingTeam === team1Name;
  const battingSquad = battingFirst ? match?.team1Squad : match?.team2Squad;
  const bowlingSquad = battingFirst ? match?.team2Squad : match?.team1Squad;
  const battingId = battingFirst ? match?.team1Id : match?.team2Id;
  const bowlingId = battingFirst ? match?.team2Id : match?.team1Id;
  const batters = battingSquad ?? teams.find(team => team.id === battingId)?.players.map(player => player.name) ?? [];
  const bowlers = bowlingSquad ?? teams.find(team => team.id === bowlingId)?.players.map(player => player.name) ?? [];

  function changeBattingTeam(team: string) {
    if (team !== battingTeam) { setBattingTeam(team); setStriker(''); setNonStriker(''); setBowler(''); }
  }
  function chooseToss(winner: string, decision: 'BAT' | 'BOWL') {
    setTossWinner(winner); setTossDecision(decision);
    if (winner) changeBattingTeam(decision === 'BAT' ? winner : winner === team1Name ? team2Name : team1Name);
  }
  async function start() {
    if (submitting.current) return;
    if (!striker.trim() || !nonStriker.trim() || !bowler.trim()) { setError('Choose the striker, non-striker and opening bowler.'); return; }
    if (striker.trim().toLowerCase() === nonStriker.trim().toLowerCase()) { setError('Choose two different opening batters.'); return; }
    submitting.current = true; setSaving(true); setError('');
    try {
      const started = await startMatch(matchId, { battingFirstTeam: battingTeam, tossWinner: tossWinner || null,
        tossDecision: tossWinner ? tossDecision : null, strikerName: striker.trim(), nonStrikerName: nonStriker.trim(), bowlerName: bowler.trim() });
      router.replace({ pathname: '/innings/[inningsId]', params: { inningsId: started.innings[0].id } });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to start innings.'); }
    finally { submitting.current = false; setSaving(false); }
  }
  return <SafeAreaView style={ui.screen}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
        <Pressable accessibilityRole="button" onPress={() => { setError(''); if (step === 'players') setStep('toss'); else router.replace('/'); }} disabled={saving} style={ui.back}><Text style={ui.backText}>← {step === 'players' ? 'Toss' : 'Matches'}</Text></Pressable>
        <Text style={ui.title}>{step === 'toss' ? 'Toss' : 'Opening players'}</Text>
        <Text style={ui.subtitle}>{team1Name} vs {team2Name}{match ? ` · ${match.oversLimit} overs` : ''}</Text>
        {step === 'toss' ? <View style={ui.card}>
          <Text style={ui.fieldLabel}>Who won the toss?</Text>
          <ScoringChoices choices={[{value: team1Name, label: team1Name, accessibilityLabel: team1Name + ' won toss'}, {value: team2Name, label: team2Name, accessibilityLabel: team2Name + ' won toss'}, {value: '', label: 'No toss / skip'}]} value={tossWinner} onSelect={winner => chooseToss(winner, tossDecision)} />
          {tossWinner ? <><Text style={ui.fieldLabel}>{tossWinner} chose to</Text><ScoringChoices choices={[{value: 'BAT', label: 'Bat'}, {value: 'BOWL', label: 'Bowl'}]} value={tossDecision} onSelect={decision => chooseToss(tossWinner, decision)} /></> : <>
            <Text style={ui.fieldLabel}>Who bats first?</Text><ScoringChoices choices={[{value: team1Name, label: team1Name, accessibilityLabel: team1Name + ' bats first'}, {value: team2Name, label: team2Name, accessibilityLabel: team2Name + ' bats first'}]} value={battingTeam} onSelect={changeBattingTeam} />
          </>}
          <View style={styles.summary}><Text style={styles.summaryText}>{battingTeam} bats first</Text><Text style={styles.summarySub}>{battingFirst ? team2Name : team1Name} bowls</Text></View>
        </View> : <View style={ui.card}>
          <View style={styles.summary}><Text style={styles.summaryText}>{battingTeam} batting</Text></View>
          <PlayerPicker label="Striker" names={batters} value={striker} onChange={setStriker} allowCustom={!battingSquad?.length} unavailable={nonStriker ? [nonStriker] : []} disabled={saving} />
          <PlayerPicker label="Non-striker" names={batters} value={nonStriker} onChange={setNonStriker} allowCustom={!battingSquad?.length} unavailable={striker ? [striker] : []} disabled={saving} />
          <View style={ui.divider} />
          <PlayerPicker label="Opening bowler" names={bowlers} value={bowler} onChange={setBowler} allowCustom={!bowlingSquad?.length} disabled={saving} />
        </View>}
        {!match && !error ? <ActivityIndicator color={colors.green} /> : null}
        {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
        <PrimaryButton title={step === 'toss' ? 'Choose opening players' : 'Start scoring'} disabled={!match || (step === 'players' && (!striker.trim() || !nonStriker.trim() || !bowler.trim()))} loading={saving} onPress={step === 'toss' ? () => { setError(''); setStep('players'); } : () => void start()} />
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  summary: { backgroundColor: colors.lime, padding: 12, borderRadius: 7, marginBottom: 14, gap: 4 },
  summaryText: { color: colors.ink, fontWeight: '800', fontSize: 17 },
  summarySub: { color: colors.green, fontSize: 13 },
});
