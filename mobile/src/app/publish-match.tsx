import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import PrimaryButton from '../components/PrimaryButton';
import ScoringSheet from '../components/ScoringSheet';
import TextField from '../components/TextField';
import { getPublication, publicMatchUrl, setMatchPlayerEmail, setPublicationVisibility, syncPendingPublications } from '../services/api';
import { colors, ui } from '../theme/theme';
import type { MatchParticipant, PublicationDetails } from '../types/publication';

export default function PublishMatchScreen() {
  const params = useLocalSearchParams<{ matchId?: string }>();
  const matchId = params.matchId ?? '';
  const [details, setDetails] = useState<PublicationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<MatchParticipant | null>(null);
  const [email, setEmail] = useState('');
  const [confirmation, setConfirmation] = useState<boolean | null>(null);
  const lock = useRef(false);

  const load = useCallback(async () => {
    try { setDetails(await getPublication(matchId)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load match publication.'); }
    finally { setLoading(false); }
  }, [matchId]);
  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => { if (!lock.current) void load(); }, 5000);
    return () => clearInterval(timer);
  }, [load]));

  async function sync() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await syncPendingPublications(true); setDetails(await getPublication(matchId)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to sync match.'); }
    finally { lock.current = false; setBusy(false); }
  }
  async function enable(isPublic: boolean) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      setDetails(await setPublicationVisibility(matchId, isPublic)); setConfirmation(null);
      await syncPendingPublications(true); setDetails(await getPublication(matchId));
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save sharing settings.'); }
    finally { lock.current = false; setBusy(false); }
  }
  async function saveLink() {
    if (!editing || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      setDetails(await setMatchPlayerEmail(matchId, editing.side, editing.name, email)); setEditing(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to link player.'); }
    finally { lock.current = false; setBusy(false); }
  }
  const publication = details?.publication;
  const pending = !!publication && (publication.lastSyncedRevision === null || publication.lastSyncedRevision < details!.revision);
  const link = publication?.isPublic && publication.lastSyncedPublic && publication.shareCode ? publicMatchUrl(publication.shareCode) : null;
  const linkedCount = details?.participants.filter(p => p.email).length ?? 0;

  async function share() {
    if (!link) return;
    setError('');
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(link);
        setError('Link copied.');
      } else await Share.share({ message: `${details!.team1Name} vs ${details!.team2Name} — Kirkit scorecard
${link}` });
    } catch { setError('Unable to share automatically. Select and copy the link below.'); }
  }
  return <SafeAreaView style={ui.screen}>
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace({ pathname: '/matches/[matchId]', params: { matchId } })} style={ui.back}><Text style={ui.backText}>← Match</Text></Pressable>
      <Text style={ui.title}>Share & sync</Text>
      {loading ? <ActivityIndicator color={colors.green} /> : details ? <>
        <Text style={ui.subtitle}>{details.team1Name} vs {details.team2Name}</Text>
        <View style={[ui.card, styles.statusCard]}>
          <Text style={styles.heading}>{!publication ? 'On this device' : publication.isPublic ? 'Public scorecard' : 'Private stats sync'}</Text>
          <Text style={styles.status}>{!publication ? 'Your scores are saved locally.' : pending ? 'Waiting to sync latest changes' : 'Synced'}</Text>
          {publication?.lastSyncedAt ? <Text style={styles.hint}>Last synced {new Date(publication.lastSyncedAt).toLocaleString()}</Text> : null}
          {publication?.lastError ? <Text style={ui.error}>{publication.lastError}</Text> : null}
          {publication && !publication.isPublic && publication.lastSyncedPublic ? <Text style={ui.error}>Your public link remains visible until the privacy change syncs.</Text> : null}
          {link ? <>
            <Text selectable style={styles.link}>{link}</Text>
            <PrimaryButton title={Platform.OS === 'web' ? 'Copy scorecard link' : 'Share scorecard link'} onPress={() => void share()} />
            <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(link)} style={styles.action}><Text style={ui.backText}>Open public scorecard ›</Text></Pressable>
          </> : null}
          {!publication ? <>
            <PrimaryButton title="Enable public sharing" disabled={busy} onPress={() => setConfirmation(true)} />
            <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => setConfirmation(false)}><Text style={ui.backText}>Sync player stats privately</Text></Pressable>
          </> : <>
            <PrimaryButton title={pending ? 'Sync now' : 'Refresh sync'} loading={busy} onPress={() => void sync()} variant="secondary" />
            <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => setConfirmation(!publication.isPublic)}><Text style={ui.backText}>{publication.isPublic ? 'Make scorecard private' : 'Enable public sharing'}</Text></Pressable>
          </>}
        </View>
        <Text style={styles.heading}>Player identities</Text>
        <Text style={styles.hint}>{linkedCount} of {details.participants.length} linked. Completed matches count toward each player&apos;s career stats once synced and linked to their verified Google email. Public sharing is optional.</Text>
        {([1,2] as const).map(side => <View key={side} style={ui.card}>
          <Text style={styles.heading}>{side === 1 ? details.team1Name : details.team2Name}</Text>
          {details.participants.filter(p => p.side === side).map(player => <Pressable key={player.name} accessibilityRole="button" accessibilityLabel={`Link email for ${player.name}`} onPress={() => { setEditing(player); setEmail(player.email ?? ''); setError(''); }} style={styles.player}>
            <View style={{ flex: 1 }}><Text style={styles.name}>{player.name}</Text><Text style={styles.hint}>{player.email ? 'Email ' + player.email : 'Unlinked · local player'}</Text></View><Text style={styles.linkAction}>{player.email ? 'Edit' : 'Add email'}</Text>
          </Pressable>)}
          {!details.participants.some(p => p.side === side) ? <Text style={styles.hint}>Players will appear once a squad or opening players are selected.</Text> : null}
        </View>)}
      </> : null}
      {error && !editing && confirmation === null ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    </ScrollView>
    {editing ? <ScoringSheet title={`Link ${editing.name}`} busy={busy} onClose={() => { setEditing(null); setError(''); }} footer={<PrimaryButton title={email.trim() ? 'Save identity' : 'Remove email link'} loading={busy} onPress={() => void saveLink()} />}>
      <Text style={styles.hint}>Use the player’s own email. It will be kept private and used to connect their match statistics.</Text>
      <TextField accessibilityLabel="Player email address" placeholder="player@gmail.com" value={email} onChangeText={setEmail} keyboardType="email-address" maxLength={254} editable={!busy} />
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    </ScoringSheet> : null}
    {confirmation !== null ? <ScoringSheet title={confirmation ? 'Enable public scorecard?' : publication ? 'Make scorecard private?' : 'Sync player stats?'} busy={busy} onClose={() => { setConfirmation(null); setError(''); }} footer={<PrimaryButton title={confirmation ? 'Enable sharing' : 'Confirm private sync'} loading={busy} onPress={() => void enable(confirmation)} />}>
      <Text style={styles.hint}>{confirmation ? 'Anyone with the link can view player names, scores and ball-by-ball updates. Email addresses stay private. Scores upload when you have internet.' : 'Match records and linked career statistics will sync to Kirkit. The public scorecard link will be disabled.'}</Text>
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    </ScoringSheet> : null}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  heading: { color: colors.ink, fontWeight: '800', fontSize: 19, marginBottom: 6 },
  statusCard: { backgroundColor: colors.lime }, status: { color: colors.ink, fontWeight: '700', fontSize: 15, marginBottom: 6 },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginBottom: 8 },
  action: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  link: { color: colors.green, fontWeight: '700', fontSize: 13, marginVertical: 12 },
  player: { minHeight: 59, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderColor: colors.line, paddingVertical: 8, gap: 8 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink }, linkAction: { color: colors.green, fontWeight: '700', fontSize: 13 },
});
