import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Delivery, DismissalType, ShotZone } from '../types/api';
import { colors, ui } from '../theme/theme';
import ScoringSheet from './ScoringSheet';
import ScoringChoices from './ScoringChoices';
import TextField from './TextField';
import PrimaryButton from './PrimaryButton';
import ShotDirectionPicker from './ShotDirectionPicker';

export type DeliveryMode = 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE' | 'WICKET' | 'OTHER';
type Kind = 'Bat runs' | 'Wide' | 'No ball' | 'Bye' | 'Leg bye' | 'Penalty to batting side' | 'Penalty to fielding side' | 'Dead ball' | 'No delivery';
const ordinaryKinds: Kind[] = ['Bat runs', 'Wide', 'No ball', 'Bye', 'Leg bye'];
const allKinds: Kind[] = [...ordinaryKinds, 'Dead ball', 'Penalty to batting side', 'Penalty to fielding side', 'No delivery'];
const commonDismissals: { value: DismissalType; label: string }[] = [
  { value: 'BOWLED', label: 'Bowled' }, { value: 'CAUGHT', label: 'Caught' }, { value: 'RUN_OUT', label: 'Run out' },
  { value: 'LBW', label: 'LBW' }, { value: 'STUMPED', label: 'Stumped' }, { value: 'CAUGHT_AND_BOWLED', label: 'Caught & bowled' },
];
const rareDismissals: { value: DismissalType; label: string }[] = [
  { value: 'HIT_WICKET', label: 'Hit wicket' }, { value: 'RETIRED_HURT', label: 'Retired hurt' },
  { value: 'RETIRED_OUT', label: 'Retired out' }, { value: 'OBSTRUCTING_FIELD', label: 'Obstructing field' },
  { value: 'HIT_BALL_TWICE', label: 'Hit ball twice' },
];
const modeKinds: Partial<Record<DeliveryMode, Kind>> = { WIDE: 'Wide', NO_BALL: 'No ball', BYE: 'Bye', LEG_BYE: 'Leg bye' };
const modeTitles: Record<DeliveryMode, string> = { WIDE: 'Wide ball', NO_BALL: 'No ball', BYE: 'Byes', LEG_BYE: 'Leg byes', WICKET: 'Wicket / retirement', OTHER: 'Other scoring event' };
type Props = { initial: DeliveryMode; initialData?: Delivery; saveLabel?: string; disabled: boolean; striker: string; partner: string; bowlers: string[]; serverError?: string; freeHit?: boolean; trackShots?: boolean; onCancel: () => void; onSave: (delivery: Delivery) => Promise<boolean> };

function kindFor(mode: DeliveryMode, data?: Delivery): Kind {
  if (!data) return modeKinds[mode] ?? 'Bat runs';
  if (data.dead) return 'Dead ball';
  if (data.wides) return 'Wide';
  if (data.noBalls) return 'No ball';
  if (data.byes) return 'Bye';
  if (data.legByes) return 'Leg bye';
  if (data.penalties) return 'Penalty to batting side';
  if (data.fieldingPenalty) return 'Penalty to fielding side';
  return data.legal ? 'Bat runs' : 'No delivery';
}

const labelChoices = <T extends string>(values: T[]) => values.map(value => ({ value, label: value }));
const runChoices = (values: number[]) => [...values.map(n => ({ value: String(n), label: String(n) })), { value: 'other', label: 'Other' }];

export default function DeliveryEditor({ initial, initialData, saveLabel, disabled, striker, partner, bowlers, serverError, freeHit = false, trackShots = false, onCancel, onSave }: Props) {
  const [shotZone, setShotZone] = useState<ShotZone | undefined>(initialData?.shotZone);
  const [kind, setKind] = useState(() => kindFor(initial, initialData));
  const [runs, setRuns] = useState(() => initialData ? String(initialData.batRuns + Math.max(0, initialData.wides - 1) + initialData.byes + initialData.legByes + initialData.penalties + (initialData.fieldingPenalty ?? 0)) : initial === 'BYE' || initial === 'LEG_BYE' ? '1' : '0');
  const [customRuns, setCustomRuns] = useState(false);
  const [completed, setCompleted] = useState(initialData ? String(initialData.completedRuns) : '');
  const [boundary, setBoundary] = useState<0 | 4 | 6>(initialData?.boundary ?? 0);
  const [noBallRuns, setNoBallRuns] = useState(initialData?.byes ? 'Bye' : initialData?.legByes ? 'Leg bye' : 'Bat runs');
  const [dismissal, setDismissal] = useState<DismissalType | ''>(initialData?.dismissal?.type ?? '');
  const [showDismissal, setShowDismissal] = useState(initial === 'WICKET' || !!initialData?.dismissal);
  const [batter, setBatter] = useState<'STRIKER' | 'NON_STRIKER'>(initialData?.dismissal?.batter ?? 'STRIKER');
  const [nextRole, setNextRole] = useState<'STRIKER' | 'NON_STRIKER' | undefined>(initialData?.nextBatterRole);
  const [fielders, setFielders] = useState(initialData?.dismissal?.fielders?.join(', ') ?? '');
  const [advanced, setAdvanced] = useState(false);
  const [rare, setRare] = useState(rareDismissals.some(item => item.value === initialData?.dismissal?.type));
  const [changeType, setChangeType] = useState(initial === 'OTHER' || !!initialData);
  const [error, setError] = useState('');
  const penalty = kind === 'Penalty to batting side' || kind === 'Penalty to fielding side';
  const standalone = penalty || kind === 'Dead ball' || kind === 'No delivery' || dismissal === 'RETIRED_HURT' || dismissal === 'RETIRED_OUT';
  const bat = kind === 'Bat runs' || (kind === 'No ball' && noBallRuns === 'Bat runs');
  const needsFielder = ['CAUGHT', 'STUMPED', 'RUN_OUT'].includes(dismissal);
  const twoBatters = ['RUN_OUT', 'RETIRED_HURT', 'RETIRED_OUT', 'OBSTRUCTING_FIELD'].includes(dismissal);
  const showRuns = !standalone && (!showDismissal || !!dismissal && ['RUN_OUT', 'OBSTRUCTING_FIELD', 'HIT_BALL_TWICE'].includes(dismissal));
  const canChooseDelivery = initial === 'OTHER' || !!initialData || (showDismissal && ['RUN_OUT', 'STUMPED', 'HIT_WICKET', 'OBSTRUCTING_FIELD', 'HIT_BALL_TWICE'].includes(dismissal));
  const n = Number(runs);
  const shotEligible = !standalone && kind !== 'Wide' && ((bat && n > 0) || dismissal === 'CAUGHT' || dismissal === 'CAUGHT_AND_BOWLED');
  const total = kind === 'Wide' || kind === 'No ball' ? n + 1 : kind === 'Dead ball' || kind === 'No delivery' ? 0 : n;
  const selectedFielders = fielders.split(',').map(name => name.trim()).filter(Boolean);
  const validDismissal = (type: DismissalType) => {
    if (type === 'RETIRED_HURT' || type === 'RETIRED_OUT') return true;
    if ((freeHit || kind === 'No ball') && !['RUN_OUT', 'OBSTRUCTING_FIELD', 'HIT_BALL_TWICE'].includes(type)) return false;
    if (kind === 'Wide' && !['RUN_OUT', 'STUMPED', 'HIT_WICKET', 'OBSTRUCTING_FIELD'].includes(type)) return false;
    return true;
  };
  const invalidDismissal = !!dismissal && !validDismissal(dismissal);

  function chooseKind(value: Kind) {
    setKind(value); setRuns(value === 'Penalty to batting side' || value === 'Penalty to fielding side' ? '5' : value === 'Bye' || value === 'Leg bye' ? '1' : '0');
    setCompleted(''); setBoundary(0); setCustomRuns(false); setError('');
  }
  function chooseRuns(value: string) {
    if (value === 'other') { setCustomRuns(true); return; }
    setCustomRuns(false); setCompleted('');
    const count = Number(value) - Number(kind === 'Wide');
    setRuns(String(count));
    setBoundary(bat && initial !== 'OTHER' && (count === 4 || count === 6) ? count : 0);
  }
  function chooseDismissal(type: DismissalType) {
    setDismissal(type); setShowDismissal(true); setFielders(''); setBatter('STRIKER'); setNextRole(undefined); setError('');
    if (type === 'RETIRED_HURT' || type === 'RETIRED_OUT') chooseKind('No delivery');
    else if (initial === 'WICKET' && !initialData) chooseKind('Bat runs');
    if (['BOWLED', 'CAUGHT', 'CAUGHT_AND_BOWLED', 'LBW', 'STUMPED', 'HIT_WICKET'].includes(type)) { setRuns('0'); setCompleted(''); setBoundary(0); setCustomRuns(false); }
    else if (type === 'RUN_OUT') { setBoundary(0); setCompleted(''); }
  }
  async function save() {
    if (!/^\d+$/.test(runs) || (completed !== '' && !/^\d+$/.test(completed))) { setError('Enter whole numbers for runs.'); return; }
    if (showDismissal && invalidDismissal) { setError('Choose a dismissal permitted for this delivery.'); return; }
    if (showDismissal && !dismissal) { setError('Choose how the batter was dismissed.'); return; }
    if ((dismissal === 'CAUGHT' || dismissal === 'STUMPED') && selectedFielders.length !== 1) { setError('Select the catcher or wicketkeeper.'); return; }
    const d: Delivery = {
      shotZone: shotEligible ? shotZone : undefined,
      batRuns: bat ? n : 0, wides: kind === 'Wide' ? n + 1 : 0, noBalls: Number(kind === 'No ball'),
      byes: kind === 'Bye' || (kind === 'No ball' && noBallRuns === 'Bye') ? n : 0,
      legByes: kind === 'Leg bye' || (kind === 'No ball' && noBallRuns === 'Leg bye') ? n : 0,
      penalties: kind === 'Penalty to batting side' ? n : 0, fieldingPenalty: kind === 'Penalty to fielding side' ? n : 0,
      completedRuns: standalone ? 0 : completed === '' ? (boundary ? 0 : n) : Number(completed),
      boundary: bat ? boundary : 0, legal: !standalone && kind !== 'Wide' && kind !== 'No ball', faced: !standalone && kind !== 'Wide',
      dead: kind === 'Dead ball', nextBatterRole: dismissal === 'RUN_OUT' ? nextRole : undefined,
      dismissal: showDismissal && dismissal ? { type: dismissal, batter, fielders: needsFielder ? selectedFielders : [] } : undefined,
    };
    setError('');
    if (await onSave(d)) onCancel();
  }
  const actionLabel = saveLabel ?? (showDismissal ? dismissal ? dismissal === 'RETIRED_HURT' ? 'Record retirement' : 'Record dismissal' : 'Record wicket' : penalty ? 'Award penalty' : kind === 'Dead ball' ? 'Record dead ball' : `Record ${Number.isFinite(total) ? total : '…'} ${total === 1 ? 'run' : 'runs'}`);
  const runValues = kind === 'Wide' ? [1, 2, 3, 4, 5, 6] : kind === 'Bye' || kind === 'Leg bye' ? [1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6];
  return <ScoringSheet title={initialData ? 'Edit delivery' : modeTitles[initial]} busy={disabled} onClose={onCancel} footer={<>
    <View style={styles.summary}><Text style={styles.summaryText}>{kind === 'Penalty to fielding side' ? 'Fielding side +' : 'Batting side +'}{Number.isFinite(total) ? total : '—'}{showDismissal && dismissal ? ' · ' + (dismissal === 'RETIRED_HURT' ? 'Retired hurt' : batter === 'STRIKER' ? striker + ' out' : partner + ' out') : ''}</Text><Text style={styles.summaryMeta}>{standalone || kind === 'Wide' || kind === 'No ball' ? 'No legal ball' : '1 legal ball'}</Text></View>
    {error || serverError ? <Text accessibilityRole="alert" style={styles.error}>{error || serverError}</Text> : null}
    <PrimaryButton title={actionLabel} disabled={showDismissal && (!dismissal || invalidDismissal)} loading={disabled} onPress={() => void save()} />
  </>}>
    {showDismissal ? <>
      <Text style={styles.label}>How was the batter dismissed?</Text>
      {freeHit || kind === 'Wide' || kind === 'No ball' ? <Text style={styles.info}>Only permitted dismissals can be selected for this delivery.</Text> : null}
      <ScoringChoices choices={commonDismissals.map(item => ({ ...item, disabled: !validDismissal(item.value) }))} value={dismissal || null} onSelect={chooseDismissal} disabled={disabled} />
      <Pressable style={styles.link} onPress={() => setRare(!rare)} disabled={disabled}><Text style={styles.linkText}>{rare ? 'Fewer dismissal types' : 'Other dismissals & retirement'} {rare ? '−' : '+'}</Text></Pressable>
      {rare ? <ScoringChoices choices={rareDismissals.map(item => ({ ...item, disabled: !validDismissal(item.value) }))} value={dismissal || null} onSelect={chooseDismissal} disabled={disabled} /> : null}
      {dismissal ? <>
        {twoBatters ? <><Text style={styles.label}>Which batter?</Text><ScoringChoices choices={[{ value: 'STRIKER', label: striker }, { value: 'NON_STRIKER', label: partner }]} value={batter} onSelect={setBatter} disabled={disabled} /></> : <Text style={styles.info}>{striker} · striker</Text>}
        {needsFielder ? <>
          <Text style={styles.label}>{dismissal === 'STUMPED' ? 'Wicketkeeper' : dismissal === 'CAUGHT' ? 'Who took the catch?' : 'Fielders involved (optional)'}</Text>
          {!!bowlers.length && <View style={styles.fielderList}>{bowlers.map(name => <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: selectedFielders.includes(name) }} disabled={disabled} onPress={() => setFielders(dismissal === 'RUN_OUT' ? (selectedFielders.includes(name) ? selectedFielders.filter(item => item !== name) : [...selectedFielders, name]).join(', ') : name)} style={[styles.fielder, selectedFielders.includes(name) && styles.fielderSelected]}><Text style={styles.fielderText}>{name}</Text></Pressable>)}</View>}
          <TextField accessibilityLabel="Fielders" placeholder={dismissal === 'RUN_OUT' ? 'Or enter names, separated by commas' : 'Or enter player name'} value={fielders} onChangeText={setFielders} editable={!disabled} />
        </> : null}
      </> : null}
    </> : null}
    {canChooseDelivery ? <>
      <Pressable style={styles.link} onPress={() => setChangeType(!changeType)} disabled={disabled}><Text style={styles.linkText}>{changeType ? 'Hide delivery options' : 'Delivery: ' + kind + ' · Change'}</Text></Pressable>
      {changeType ? <ScoringChoices choices={labelChoices<Kind>(initial === 'OTHER' || initialData ? allKinds.filter(item => item !== 'No delivery' || showDismissal || kind === 'No delivery') : [...ordinaryKinds, 'No delivery']).map(choice => initial === 'OTHER' && !initialData && choice.value === 'Bat runs' ? { ...choice, label: 'Other runs / overthrow' } : choice)} value={kind} onSelect={chooseKind} disabled={disabled} /> : null}
    </> : null}
    {kind === 'No ball' && showRuns ? <><Text style={styles.info}>One no-ball extra is included automatically.</Text><Text style={styles.label}>Additional runs credited to</Text><ScoringChoices choices={labelChoices(['Bat runs', 'Bye', 'Leg bye'])} value={noBallRuns} onSelect={value => { setNoBallRuns(value); setBoundary(0); }} disabled={disabled} /></> : null}
    {showRuns ? <>
      <Text style={styles.label}>{kind === 'Wide' ? 'Total wide runs (including penalty)' : kind === 'No ball' ? 'Additional runs' : dismissal === 'RUN_OUT' ? 'Runs scored before the run-out' : 'Runs scored'}</Text>
      <ScoringChoices compact choices={runChoices(runValues)} value={customRuns ? 'other' : String(n + Number(kind === 'Wide'))} onSelect={chooseRuns} disabled={disabled} />
      {customRuns ? <TextField accessibilityLabel="Custom runs" value={kind === 'Wide' ? (runs ? String(n + 1) : '') : runs} onChangeText={value => { setRuns(kind === 'Wide' && value ? String(Number(value) - 1) : value); setBoundary(0); setCompleted(''); }} keyboardType="number-pad" editable={!disabled} /> : null}
      {bat && (n === 4 || n === 6) ? <><Text style={styles.label}>How were the runs scored?</Text><ScoringChoices choices={[{ value: 'boundary', label: n === 4 ? 'Boundary four' : 'Boundary six' }, { value: 'running', label: 'All run / overthrow' }]} value={boundary ? 'boundary' : 'running'} onSelect={choice => { setBoundary(choice === 'boundary' ? n as 4 | 6 : 0); setCompleted(''); }} disabled={disabled} /></> : null}
    </> : penalty ? <><Text style={styles.label}>Penalty runs</Text><ScoringChoices compact choices={labelChoices(['5', '10', '15'])} value={runs} onSelect={setRuns} disabled={disabled} /><TextField accessibilityLabel="Penalty runs" value={runs} onChangeText={setRuns} keyboardType="number-pad" editable={!disabled} /></> : null}
    {(trackShots || initialData?.shotZone) && shotEligible ? <>
      <Text style={styles.label}>Shot direction (optional)</Text>
      <ShotDirectionPicker value={shotZone} onSelect={setShotZone} disabled={disabled} />
      {shotZone ? <Pressable accessibilityRole="button" onPress={() => setShotZone(undefined)} disabled={disabled} style={styles.link}><Text style={styles.linkText}>Clear direction</Text></Pressable> : null}
    </> : null}
    {!showDismissal && !standalone ? <Pressable style={styles.link} onPress={() => { setShowDismissal(true); setRare(false); }} disabled={disabled}><Text style={styles.linkText}>+ Wicket on this delivery</Text></Pressable> : null}
    {showDismissal && initial !== 'WICKET' ? <Pressable style={styles.link} onPress={() => { setShowDismissal(false); setDismissal(''); }} disabled={disabled}><Text style={styles.linkText}>Remove dismissal</Text></Pressable> : null}
    {(showRuns || dismissal === 'RUN_OUT') ? <Pressable style={styles.link} onPress={() => setAdvanced(!advanced)} disabled={disabled}><Text style={styles.linkText}>Strike & ends {advanced ? '−' : '+'}</Text></Pressable> : null}
    {advanced && showRuns ? <><Text style={styles.label}>Runs actually completed (optional)</Text><TextField accessibilityLabel="Completed runs" value={completed} onChangeText={setCompleted} placeholder="Automatic" keyboardType="number-pad" editable={!disabled} /></> : null}
    {advanced && dismissal === 'RUN_OUT' ? <><Text style={styles.label}>Incoming batter after this ball</Text><ScoringChoices choices={[{value: 'AUTO', label: 'Automatic'}, {value: 'STRIKER', label: 'On strike'}, {value: 'NON_STRIKER', label: 'Non-striker'}]} value={nextRole ?? 'AUTO'} onSelect={value => setNextRole(value === 'AUTO' ? undefined : value)} disabled={disabled} /></> : null}
  </ScoringSheet>;
}
const styles = StyleSheet.create({
  label: { ...ui.fieldLabel, marginBottom: 10 },
  info: { color: colors.muted, fontSize: 14, lineHeight: 20, marginBottom: 14 },
  link: { minHeight: 44, justifyContent: 'center', marginBottom: 6 },
  linkText: { fontSize: 14, fontWeight: '700', color: colors.green },
  summary: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4, marginBottom: 10 },
  summaryText: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  summaryMeta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  error: { ...ui.error, marginBottom: 8 },
  fielderList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  fielder: { minHeight: 44, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.white, padding: 10, justifyContent: 'center' },
  fielderSelected: { borderColor: colors.green, backgroundColor: colors.lime },
  fielderText: { fontSize: 14, color: colors.ink, fontWeight: '600' },
});
