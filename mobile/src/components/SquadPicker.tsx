import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, ui } from '../theme/theme';
import TextField from './TextField';
import ScoringSheet from './ScoringSheet';
import PrimaryButton from './PrimaryButton';
import { normalizePlayerEmail } from '../../../backend/src/cricket-core/playerEmail';

export default function SquadPicker({ team, available, selected, size, onChange, emails = {}, knownEmails = {}, onEmail }: {
  team: string; available: string[]; selected: string[]; size: number; onChange: (names: string[]) => void;
  emails?: Record<string, string | null>; knownEmails?: Record<string, string | null>; onEmail?: (name: string, email: string | null) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const getEmail = (player: string) => Object.hasOwn(emails, player) ? emails[player] : knownEmails[player] ?? null;
  function editEmail(player: string) { setEditing(player); setEmail(getEmail(player) ?? ''); setError(''); }
  function saveEmail() {
    if (!editing) return;
    const normalized = email.trim() ? normalizePlayerEmail(email) : null;
    if (email.trim() && !normalized) { setError('Enter a valid email address.'); return; }
    if (normalized && [...new Set([...available, ...selected])].some(player => player.toLowerCase() !== editing.toLowerCase() && normalizePlayerEmail(getEmail(player) ?? '') === normalized)) {
      setError('This email already belongs to another player in the squad. Select that player instead.'); return;
    }
    onEmail?.(editing, normalized); setEditing(null); setError('');
  }
  function toggle(player: string) {
    const existing = selected.find(item => item.toLowerCase() === player.toLowerCase());
    if (existing) onChange(selected.filter(item => item !== existing));
    else if (selected.length < size) onChange([...selected, player]);
  }
  function add() {
    const next = name.trim();
    if (!next || selected.length >= size || selected.some(item => item.toLowerCase() === next.toLowerCase())) return;
    const player = available.find(item => item.toLowerCase() === next.toLowerCase()) ?? next;
    onChange([...selected, player]); setName('');
    if (onEmail && !getEmail(player)) editEmail(player);
  }
  const names = [...new Set([...available, ...selected])];
  return <View style={styles.card}>
    <View style={styles.header}><Text style={styles.team}>{team}</Text><Text style={styles.count}>{selected.length}/{size}</Text></View>
    {selected.length ? <Text style={styles.hint}>Selected in batting order</Text> : <Text style={styles.hint}>Select players now, or add them while scoring.</Text>}
    <View style={styles.choices}>{names.map(player => {
      const index = selected.indexOf(player);
      return <Pressable key={player} accessibilityRole="checkbox" accessibilityState={{ checked: index >= 0, disabled: index < 0 && selected.length >= size }} disabled={index < 0 && selected.length >= size} onPress={() => toggle(player)} style={[styles.choice, index >= 0 && styles.selected]}>
        <Text style={styles.choiceText}>{index >= 0 ? `${index + 1}. ` : ''}{player}{index >= 0 ? ' ×' : ''}</Text>
      </Pressable>;
    })}</View>
    <View style={styles.addRow}><View style={{ flex: 1 }}><TextField accessibilityLabel={`Add player to ${team}`} value={name} onChangeText={setName} placeholder="Player name" maxLength={60} editable={selected.length < size} onSubmitEditing={add} style={{ marginBottom: 0 }} /></View><Pressable accessibilityRole="button" disabled={!name.trim() || selected.length >= size} onPress={add} style={styles.add}><Text style={styles.addText}>Add</Text></Pressable></View>
    {onEmail && selected.length > 0 ? <>
      <Text style={[styles.hint, { marginTop: 12 }]}>Email-linked player identities</Text>
      {selected.map(player => <Pressable key={player} accessibilityRole="button" accessibilityLabel={`Link email for ${player}`} onPress={() => editEmail(player)} style={styles.emailRow}>
        <Text style={styles.choiceText}>{player}</Text><Text style={styles.emailText}>{getEmail(player) ? getEmail(player)! : 'Add email +'} </Text>
      </Pressable>)}
    </> : null}
    {editing ? <ScoringSheet title={`Player identity: ${editing}`} onClose={() => setEditing(null)} footer={<PrimaryButton title={email.trim() ? 'Save email address' : 'Continue without email'} onPress={saveEmail} />}>
      <Text style={styles.hint}>Use the player’s own email address so they can claim their cricket stats later.</Text>
      <TextField accessibilityLabel="Player email address" value={email} onChangeText={setEmail} keyboardType="email-address" placeholder="player@gmail.com" maxLength={254} />
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    </ScoringSheet> : null}
    {!!selected.length && <Pressable accessibilityRole="button" onPress={() => onChange([])} style={styles.clear}><Text style={styles.hint}>Clear squad / add during scoring</Text></Pressable>}
  </View>;
}
const styles = StyleSheet.create({
  card: { ...ui.card, padding: 14, borderRadius: 12 }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 },
  team: { color: colors.ink, fontSize: 17, fontWeight: '800', flex: 1 }, count: { color: colors.green, fontWeight: '800', fontSize: 14 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 12 },
  choice: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.white, minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  selected: { backgroundColor: colors.lime, borderColor: colors.green }, choiceText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' }, add: { backgroundColor: colors.subtle, minHeight: 50, paddingHorizontal: 18, borderRadius: 12, justifyContent: 'center' },
  addText: { color: colors.ink, fontWeight: '800' }, emailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.line, minHeight: 44, gap: 8 }, emailText: { color: colors.green, fontSize: 13, fontWeight: '700' }, clear: { minHeight: 44, justifyContent: 'center' },
});
