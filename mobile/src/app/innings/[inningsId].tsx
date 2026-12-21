import TextField from "../../components/TextField";
import PrimaryButton from "../../components/PrimaryButton";
import { colors, ui, hardShadow } from "../../theme/theme";
import { useTeams } from "../../hooks/useTeams";
import { useCallback, useRef, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  KeyboardAvoidingView,
  Platform,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DeliveryEditor, { type DeliveryMode } from '../../components/DeliveryEditor';
import ScoringSheet from '../../components/ScoringSheet';
import ShotDirectionPicker from '../../components/ShotDirectionPicker';
import PlayerPicker from '../../components/PlayerPicker';
import { deliveryFor } from '../../cricket/engine';
import { deliveryLabel, eventOutcome } from '../../cricket/scorecard';
import InningsScoringControls from "../../components/InningsScoringControls";
import InningsPlayersCard from "../../components/InningsPlayersCard";
import { ScoreboardSkeleton } from "../../components/Skeleton";
import {
  addNewBatsman as saveNewBatsman,
  changeBowler as saveNextBowler,
  endInnings as endSavedInnings,
  finishMatch as finishSavedMatch,
  getInnings,
  undoLastAction,
  recordScore, recordDelivery, swapStrike, replaceBowler, reviseTarget, abandonMatch, rewindDelivery, timeOutBatter, editDelivery,
  startSecondInnings as createSecondInnings,
} from "../../services/api";
import type { Delivery, ScoreboardInnings, ShotZone } from "../../types/api";

export default function ScoreScreen() {
  const { inningsId: rawInningsId } = useLocalSearchParams<{
    inningsId?: string | string[];
  }>();
  const inningsId = Array.isArray(rawInningsId)
    ? (rawInningsId[0] ?? "")
    : (rawInningsId ?? "");
  const [innings, setInnings] = useState<ScoreboardInnings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingRuns, setSavingRuns] = useState<number | null>(null);
  const [nextBowlerName, setNextBowlerName] = useState("");
  const [changingBowler, setChangingBowler] = useState(false);
  const [newBatsmanName, setNewBatsmanName] = useState("");
  const [savingBatsman, setSavingBatsman] = useState(false);
  const [savingDetail, setSavingDetail] = useState(false);
  const [shotRuns, setShotRuns] = useState<number | null>(null);
  const [shotZone, setShotZone] = useState<ShotZone | undefined>();
  const [editor, setEditor] = useState<DeliveryMode | null>(null);
  const [tool, setTool] = useState<'menu' | 'replace' | 'target' | 'history' | 'end' | 'abandon' | null>(null);
  const [replacement, setReplacement] = useState('');
  const [revisedOvers, setRevisedOvers] = useState('');
  const [revisedTarget, setRevisedTarget] = useState('');
  const [rewindSequence, setRewindSequence] = useState('');
  const [rewindConfirm, setRewindConfirm] = useState(false);
  const [editingPrevious, setEditingPrevious] = useState(false);
  const [endingInnings, setEndingInnings] = useState(false);
  const [secondStriker, setSecondStriker] = useState("");
  const [secondNonStriker, setSecondNonStriker] = useState("");
  const [secondBowler, setSecondBowler] = useState("");
  const [startingSecond, setStartingSecond] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const [undoing, setUndoing] = useState(false);
  const { teams } = useTeams();
  const busy = savingRuns !== null || changingBowler || savingBatsman || savingDetail || endingInnings || startingSecond || undoing;
  const battingId = innings?.battingTeamName === innings?.match.team1Name ? innings?.match.team1Id : innings?.match.team2Id;
  const bowlingId = innings?.battingTeamName === innings?.match.team1Name ? innings?.match.team2Id : innings?.match.team1Id;
  const battingSquad = innings?.battingTeamName === innings?.match.team1Name ? innings?.match.team1Squad : innings?.match.team2Squad;
  const bowlingSquad = innings?.battingTeamName === innings?.match.team1Name ? innings?.match.team2Squad : innings?.match.team1Squad;
  const battingNames = battingSquad ?? teams.find(team => team.id === battingId)?.players.map(player => player.name) ?? [];
  const bowlingNames = bowlingSquad ?? teams.find(team => team.id === bowlingId)?.players.map(player => player.name) ?? [];

  function openTool(value: typeof tool) {
    setError(''); setTool(value); setRewindConfirm(false); setEditingPrevious(false);
    if (value !== 'history') setRewindSequence('');
  }
  function openEditor(value: DeliveryMode) {
    setError(''); setEditor(value);
  }
  function closeEditor() { setEditor(null); setError(''); }
  function openDelivery(sequence: number) {
    openTool('history');
    setRewindSequence(String(sequence));
    const event = innings?.ballEvents.find(item => item.sequence === sequence);
    if (event?.delivery?.dismissal?.type !== 'TIMED_OUT') setEditingPrevious(true);
  }
  async function undo() {
    if (!innings || saving.current) return;
    saving.current = true; setUndoing(true); setError("");
    try { setInnings(await undoLastAction(inningsId, innings.match.revision)); }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to undo."); }
    finally { saving.current = false; setUndoing(false); }
  }

  const fetchInnings = useCallback(() => {
    if (!inningsId)
      return Promise.reject(
        new Error(
          "Innings details are missing. Return Home and open the match setup again.",
        ),
      );
    return getInnings(inningsId);
  }, [inningsId]);

  const loadInnings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setInnings(await fetchInnings());
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load the scoreboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [fetchInnings]);

  useFocusEffect(useCallback(() => {
    let active = true;
    fetchInnings()
      .then((result) => {
        if (active) {
          setInnings(result);
          setError("");
        }
      })
      .catch((loadError) => {
        if (active)
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load the scoreboard.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchInnings]));

  async function addRuns(runs: number) {
    if (!inningsId || saving.current) return;
    if (innings?.match.wagonWheelEnabled && runs > 0) {
      setShotRuns(runs); setShotZone(undefined); setError(''); return;
    }
    saving.current = true;
    setSavingRuns(runs);
    setError("");
    try {
      // Use the API response as the scoreboard state so the database remains authoritative.
      setInnings(await recordScore(inningsId, runs, innings?.match.revision));
    } catch (scoreError) {
      setError(
        scoreError instanceof Error
          ? scoreError.message
          : "Unable to save this delivery.",
      );
    } finally {
      saving.current = false;
      setSavingRuns(null);
    }
  }

  async function changeBowler() {
    if (!inningsId || !nextBowlerName.trim() || saving.current) return;
    saving.current = true;
    setChangingBowler(true);
    setError("");
    try {
      setInnings(await saveNextBowler(inningsId, nextBowlerName.trim(), innings?.match.revision));
      setNextBowlerName("");
    } catch (changeError) {
      setError(
        changeError instanceof Error
          ? changeError.message
          : "Unable to change the bowler.",
      );
    } finally {
      saving.current = false;
      setChangingBowler(false);
    }
  }

  async function performDetail(work: () => Promise<ScoreboardInnings>) {
    if (saving.current) return false;
    saving.current = true; setSavingDetail(true); setError('');
    try { setInnings(await work()); return true; }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save action.'); return false; }
    finally { saving.current = false; setSavingDetail(false); }
  }

  async function saveDelivery(delivery: Delivery) {
    return performDetail(() => recordDelivery(inningsId, delivery, innings?.match.revision));
  }

  async function saveShot(zone?: ShotZone) {
    if (shotRuns === null) return;
    const delivery = { ...deliveryFor({ kind: 'SCORE', runs: shotRuns }), shotZone: zone };
    if (await saveDelivery(delivery)) { setShotRuns(null); setShotZone(undefined); }
  }

  async function addNewBatsman() {
    if (!inningsId || !newBatsmanName.trim() || saving.current) return;
    saving.current = true;
    setSavingBatsman(true);
    setError("");
    try {
      setInnings(await saveNewBatsman(inningsId, newBatsmanName.trim(), innings?.match.revision));
      setNewBatsmanName("");
    } catch (batsmanError) {
      setError(
        batsmanError instanceof Error
          ? batsmanError.message
          : "Unable to add the new batsman.",
      );
    } finally {
      saving.current = false;
      setSavingBatsman(false);
    }
  }

  async function endInnings() {
    if (!inningsId || saving.current) return;
    saving.current = true;
    setEndingInnings(true);
    setError("");
    try {
      if (innings?.inningsNumber === 2) {
        await finishSavedMatch(innings.match.id, innings.match.revision);
        setInnings(await getInnings(inningsId));
      } else {
        setInnings(await endSavedInnings(inningsId, innings?.match.revision));
      }
    } catch (endError) {
      setError(
        endError instanceof Error
          ? endError.message
          : "Unable to finish this innings.",
      );
    } finally {
      saving.current = false;
      setEndingInnings(false);
    }
  }

  async function startSecondInnings() {
    if (!innings || saving.current) return;
    const strikerName = secondStriker.trim();
    const nonStrikerName = secondNonStriker.trim();
    const bowlerName = secondBowler.trim();
    if (!strikerName || !nonStrikerName || !bowlerName) {
      setError("Enter the second-innings striker, non-striker, and bowler.");
      return;
    }
    if (strikerName.toLowerCase() === nonStrikerName.toLowerCase()) {
      setError("Enter a different name for each opening batsman.");
      return;
    }
    saving.current = true;
    setStartingSecond(true);
    setError("");
    try {
      const second = await createSecondInnings(innings.match.id, {
        strikerName,
        nonStrikerName,
        bowlerName,
      });
      router.replace({
        pathname: "/innings/[inningsId]",
        params: { inningsId: second.id },
      });
    } catch (setupError) {
      setError(
        setupError instanceof Error
          ? setupError.message
          : "Unable to start the second innings.",
      );
    } finally {
      saving.current = false;
      setStartingSecond(false);
    }
  }

  const selectedDelivery = innings?.ballEvents.find(event => String(event.sequence) === rewindSequence);
  const striker = innings?.players.find(
    (player) => player.activeRole === "STRIKER",
  );
  const nonStriker = innings?.players.find(
    (player) => player.activeRole === "NON_STRIKER",
  );
  const bowler = innings?.players.find(
    (player) => player.activeRole === "BOWLER",
  );
  const shownBowler =
    bowler ??
    innings?.players.find(
      (player) =>
        player.playerType === "BOWLER" &&
        player.playerName === innings.ballEvents[0]?.bowlerName,
    );
  const bowlerChangeRequired = Boolean(
    innings &&
    !bowler &&
    innings.completedOvers > 0 &&
    innings.ballsInCurrentOver === 0,
  );

  const deliveryTotals = innings?.ballEvents.reduce((total,event) => {
    const outcome = eventOutcome(event);
    return {
      extras: total.extras + outcome.wides + outcome.noBalls + outcome.byes + outcome.legByes + outcome.penalties,
      boundaries: total.boundaries + Number(outcome.boundary === 4 || outcome.boundary === 6),
    };
  }, { extras: innings?.awardedPenaltyRuns ?? 0, boundaries: 0 });
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.fixedHeader}>
        <View style={styles.topBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to match centre" onPress={() => router.replace('/')} style={styles.topButton}><Text style={styles.backText}>← Matches</Text></Pressable>
          {innings ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => router.push({ pathname: '/matches/[matchId]', params: { matchId: innings.match.id } })} style={styles.topButton}><Text style={styles.backText}>Scorecard ›</Text></Pressable> : null}
        </View>
        {innings ? (
            <View style={styles.scoreCard}>
              <View style={styles.scoreHeading}>
                <View style={{ flex: 1 }}><Text style={styles.team}>{innings.battingTeamName}</Text><Text style={styles.opponent}>vs {innings.bowlingTeamName}</Text></View>
                <View style={styles.inningsPill}>{innings.status === "IN_PROGRESS" ? <View style={styles.liveDot} /> : null}<Text style={styles.scoreCaption}>INNINGS {innings.inningsNumber}</Text></View>
              </View>
              <View style={styles.scoreHeading}>
                <Text style={styles.score}>{innings.runs}<Text style={styles.wickets}>/{innings.wickets}</Text></Text>
                <View style={{ alignItems: 'flex-end' }}><Text style={styles.overText}>{innings.completedOvers}.{innings.ballsInCurrentOver} <Text style={styles.overLimit}>/ {innings.effectiveOvers ?? innings.match.oversLimit} ov</Text></Text><Text style={styles.overLimit}>CRR {innings.completedOvers * 6 + innings.ballsInCurrentOver ? (innings.runs * 6 / (innings.completedOvers * 6 + innings.ballsInCurrentOver)).toFixed(2) : '—'}</Text></View>
              </View>
              <View accessibilityRole="progressbar" accessibilityValue={{ min:0,max:(innings.effectiveOvers ?? innings.match.oversLimit)*6,now:innings.completedOvers*6+innings.ballsInCurrentOver }} style={styles.oversTrack}><View style={[styles.oversFill,{width: `${Math.min(100,100*(innings.completedOvers*6+innings.ballsInCurrentOver)/((innings.effectiveOvers ?? innings.match.oversLimit)*6))}%`}]} /></View>
              {innings.inningsNumber === 2 && innings.match.target !== null ? <View style={styles.chaseInline}>
                <Text style={styles.chaseTarget}>Need {Math.max(0, innings.match.target - innings.runs)} off {Math.max(0, (innings.effectiveOvers ?? innings.match.oversLimit) * 6 - innings.completedOvers * 6 - innings.ballsInCurrentOver)} balls</Text>
                <Text style={styles.overLimit}>Target {innings.match.target} · RRR {(innings.effectiveOvers ?? innings.match.oversLimit) * 6 > innings.completedOvers * 6 + innings.ballsInCurrentOver ? (Math.max(0, innings.match.target - innings.runs) * 6 / ((innings.effectiveOvers ?? innings.match.oversLimit) * 6 - innings.completedOvers * 6 - innings.ballsInCurrentOver)).toFixed(2) : '—'}</Text>
              </View> : null}
            </View>
        ) : null}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {loading && !innings ? <ScoreboardSkeleton /> : null}
        {error && !innings ? (
          <View style={styles.notice}>
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setLoading(true);
                void loadInnings();
              }}
              style={styles.retry}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}
        {innings ? (
          <>
            <InningsPlayersCard striker={striker} nonStriker={nonStriker} bowler={bowler} previousBowler={shownBowler} bowlerChangeRequired={bowlerChangeRequired} />
            <View style={styles.recentRow}>
              <Text style={styles.recentLabel}>Recent balls</Text>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => openTool('history')} style={styles.historyLink}><Text style={styles.backText}>History ›</Text></Pressable>
            </View>
            <View style={styles.balls}>{[...innings.ballEvents].sort((a, b) => a.sequence - b.sequence).slice(-6).map(event => <Pressable key={event.id} accessibilityRole="button" accessibilityLabel={`Edit ball ${event.overNumber - 1}.${event.ballNumber}: ${deliveryLabel(event)}`} disabled={busy} onPress={() => openDelivery(event.sequence)} style={[styles.ball, eventOutcome(event).boundary > 0 && { backgroundColor: colors.lime }, event.eventType === 'WICKET' && { backgroundColor: colors.coral }]}><Text numberOfLines={2} style={styles.ballText}>{event.eventType === 'WICKET' ? event.runs ? `${event.runs}+W` : 'W' : deliveryLabel(event)}</Text></Pressable>)}{!innings.ballEvents.length ? <Text style={styles.emptyBalls}>No deliveries yet</Text> : null}</View>
            <View style={styles.liveStats}>
              <View style={styles.liveMetric}><Text style={styles.metricValue}>{Math.max(0,(innings.effectiveOvers ?? innings.match.oversLimit)*6-innings.completedOvers*6-innings.ballsInCurrentOver)}</Text><Text style={styles.metricLabel}>Balls left</Text></View>
              <View style={styles.liveMetric}><Text style={styles.metricValue}>{deliveryTotals?.extras ?? 0}</Text><Text style={styles.metricLabel}>Extras</Text></View>
              <View style={styles.liveMetric}><Text style={styles.metricValue}>{deliveryTotals?.boundaries ?? 0}</Text><Text style={styles.metricLabel}>4s + 6s</Text></View>
            </View>
            {innings.freeHit && innings.status === 'IN_PROGRESS' ? <View style={styles.freeHit}><Text style={styles.freeHitText}>FREE HIT • next legal delivery</Text></View> : null}
            {innings.status === "COMPLETED" &&
            innings.inningsNumber === 1 &&
            innings.match.currentInnings === 1 && innings.match.status !== "COMPLETED" ? (
              <View style={styles.nextBowlerCard}>
                <Text style={styles.sectionTitleDark}>
                  First innings complete
                </Text>
                <Text style={styles.targetText}>
                  Target: {innings.match.target}
                </Text>
                <Text style={styles.nextBowlerHint}>
                  {innings.bowlingTeamName} will chase {innings.match.target}.
                </Text>
                <PlayerPicker label="Chase striker" names={bowlingNames} value={secondStriker} onChange={setSecondStriker} allowCustom={!bowlingSquad?.length} unavailable={secondNonStriker ? [secondNonStriker] : []} disabled={busy} />
                <PlayerPicker label="Chase non-striker" names={bowlingNames} value={secondNonStriker} onChange={setSecondNonStriker} allowCustom={!bowlingSquad?.length} unavailable={secondStriker ? [secondStriker] : []} disabled={busy} />
                <PlayerPicker label="Opening bowler" names={battingNames} value={secondBowler} onChange={setSecondBowler} allowCustom={!battingSquad?.length} disabled={busy} />
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    void startSecondInnings();
                  }}
                  style={({ pressed }) => [
                    styles.changeButton,
                    pressed && styles.pressed,
                    startingSecond && styles.disabled,
                  ]}
                >
                  <Text style={styles.changeButtonText}>
                    {startingSecond ? "Starting…" : "Start Second Innings"}
                  </Text>
                </Pressable>
              </View>
            ) : innings.status === "COMPLETED" ? (
              <View style={styles.nextBowlerCard}>
                <Text style={styles.sectionTitleDark}>Innings complete</Text>
                {innings.match.result ? (
                  <Text style={styles.targetText}>{innings.match.result}</Text>
                ) : null}
                {innings.match.target && innings.inningsNumber === 2 ? (
                  <Text style={styles.nextBowlerHint}>
                    Target: {innings.match.target}
                  </Text>
                ) : null}
              </View>
            ) : innings.pendingBatsmanRole ? (
              <View style={styles.nextBowlerCard}>
                <Text style={styles.sectionTitleDark}>Choose next batter</Text>
                <Text style={styles.nextBowlerHint}>
                  Enter the next batsman to continue.
                </Text>
                <PlayerPicker label="Next batter" names={battingNames.filter(name => !innings.players.some(player => player.playerType === 'BATSMAN' && !player.retired && player.playerName.toLowerCase() === name.toLowerCase()))} value={newBatsmanName} onChange={setNewBatsmanName} allowCustom={!battingSquad?.length} disabled={busy} />
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || !newBatsmanName.trim()}
                  onPress={() => {
                    void addNewBatsman();
                  }}
                  style={({ pressed }) => [
                    styles.changeButton,
                    pressed && styles.pressed,
                    (savingBatsman || !newBatsmanName.trim()) &&
                      styles.disabled,
                  ]}
                >
                  <Text style={styles.changeButtonText}>
                    {savingBatsman ? "Saving…" : "Add Batsman"}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={busy || !newBatsmanName.trim()} style={styles.finishButton} onPress={() => void performDetail(() => timeOutBatter(inningsId, newBatsmanName.trim(), innings.match.revision)).then(ok => { if (ok) setNewBatsmanName(''); })}><Text style={styles.finishText}>Record incoming batter timed out</Text></Pressable>
              </View>
            ) : bowlerChangeRequired ? (
              <View style={styles.nextBowlerCard}>
                <Text style={styles.sectionTitleDark}>Over complete</Text>
                <Text style={styles.nextBowlerHint}>
                  Enter the bowler for the next over.
                </Text>
                <PlayerPicker label="Next bowler" names={bowlingNames} value={nextBowlerName} onChange={setNextBowlerName} allowCustom={!bowlingSquad?.length} disabled={busy} unavailable={bowlingNames.filter(name => !!innings.match.bowlerOversLimit && !!innings.players.find(p => p.playerType === 'BOWLER' && p.playerName.toLowerCase() === name.toLowerCase() && p.ballsBowled >= innings.match.bowlerOversLimit! * 6))} />
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || !nextBowlerName.trim()}
                  onPress={() => {
                    void changeBowler();
                  }}
                  style={({ pressed }) => [
                    styles.changeButton,
                    pressed && styles.pressed,
                    (changingBowler || !nextBowlerName.trim()) &&
                      styles.disabled,
                  ]}
                >
                  <Text style={styles.changeButtonText}>
                    {changingBowler ? "Saving…" : "Start Next Over"}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      {innings ? <View style={styles.actionDock}>
        {error && !tool && !editor && shotRuns === null ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.inlineError}>{error}</Text> : null}
        {innings.status === 'IN_PROGRESS' && !innings.pendingBatsmanRole && !bowlerChangeRequired ? <InningsScoringControls busy={busy || loading || !!editor || !!tool || shotRuns !== null} savingRuns={savingRuns} onRuns={runs => void addRuns(runs)} onEvent={openEditor} /> : null}
        <View style={styles.actionRow}>
          <Pressable accessibilityRole="button" disabled={busy || !innings.canUndo || !!tool || !!editor || shotRuns !== null} onPress={() => void undo()} style={[styles.dockAction, (!innings.canUndo || busy) && styles.disabled]}><Text style={styles.dockText}>{undoing ? 'Undoing…' : '↶ Undo'}</Text></Pressable>
          {innings.status === 'IN_PROGRESS' && striker && nonStriker ? <Pressable accessibilityRole="button" disabled={busy || !!tool || !!editor || shotRuns !== null} onPress={() => void performDetail(() => swapStrike(inningsId, innings.match.revision))} style={styles.dockAction}><Text style={styles.dockText}>⇄ Swap strike</Text></Pressable> : null}
          <Pressable accessibilityRole="button" disabled={busy || !!tool || !!editor || shotRuns !== null} onPress={() => openTool('menu')} style={styles.dockAction}><Text style={styles.dockText}>••• More</Text></Pressable>
        </View>
      </View> : null}
      {innings && shotRuns !== null ? <ScoringSheet title={shotRuns + (shotRuns === 1 ? ' run' : ' runs') + ' - shot direction'} busy={busy} onClose={() => { setShotRuns(null); setError(''); }} footer={<>
        {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
        <PrimaryButton title={shotZone ? 'Record shot' : 'Skip direction & score'} loading={busy} onPress={() => void saveShot(shotZone)} />
      </>}>
        <Text style={styles.nextBowlerHint}>Select the scoring area relative to the batter, or skip.</Text>
        <ShotDirectionPicker value={shotZone} onSelect={setShotZone} disabled={busy} />
      </ScoringSheet> : null}
      {innings && editor && striker && nonStriker ? <DeliveryEditor key={editor} initial={editor} disabled={busy} striker={striker.playerName} partner={nonStriker.playerName} bowlers={bowlingNames} trackShots={!!innings.match.wagonWheelEnabled} freeHit={innings.freeHit} serverError={error} onCancel={closeEditor} onSave={saveDelivery} /> : null}
      {innings && tool && !editingPrevious ? <ScoringSheet title={tool === 'history' ? 'Delivery history' : tool === 'replace' ? 'Replace bowler' : tool === 'target' ? 'Revise playing conditions' : tool === 'end' ? 'Finish innings' : tool === 'abandon' ? 'Abandon match' : 'Match actions'} busy={busy} onClose={() => openTool(null)}>
        {tool === 'menu' ? <>
          <MenuItem title="Edit scorecard" detail="Correct a previous delivery" onPress={() => openTool('history')} />
          <MenuItem title="Share live score & link players" detail="Public link and player identities" onPress={() => { openTool(null); router.push({ pathname: '/publish-match', params: { matchId: innings.match.id } }); }} />
          <MenuItem title="Full scorecard" detail="Batting, bowling and fielding" onPress={() => { openTool(null); router.push({ pathname: '/matches/[matchId]', params: { matchId: innings.match.id } }); }} />
          {innings.status === 'IN_PROGRESS' ? <>
            <MenuItem title="Replace bowler" detail="Change a bowler during an over" onPress={() => openTool('replace')} />
            <MenuItem title="Revise overs or target" detail="Enter official revised conditions" onPress={() => { setRevisedOvers(String(innings.effectiveOvers ?? innings.match.oversLimit)); setRevisedTarget(innings.match.target?.toString() ?? ''); openTool('target'); }} />
            <MenuItem title="Finish innings" onPress={() => openTool('end')} danger />
            <MenuItem title="Abandon match" detail="Record no result" onPress={() => openTool('abandon')} danger />
          </> : null}
          <MenuItem title="Refresh scoreboard" onPress={() => { openTool(null); void loadInnings(); }} />
        </> : null}
        {tool === 'replace' ? <>
          <PlayerPicker label="Replacement bowler" names={bowlingNames} value={replacement} onChange={setReplacement} allowCustom={!bowlingSquad?.length} disabled={busy} />
          <PrimaryButton title="Confirm bowler" disabled={!replacement.trim()} loading={busy} onPress={() => void performDetail(() => replaceBowler(inningsId, replacement, innings.match.revision)).then(ok => { if (ok) { setReplacement(''); openTool(null); } })} />
        </> : null}
        {tool === 'target' ? <>
          <Text style={styles.fieldLabel}>Revised overs</Text><TextField accessibilityLabel="Revised overs" value={revisedOvers} onChangeText={setRevisedOvers} keyboardType="number-pad" editable={!busy} />
          {innings.inningsNumber === 2 ? <><Text style={styles.fieldLabel}>Official revised target</Text><TextField accessibilityLabel="Official target" value={revisedTarget} onChangeText={setRevisedTarget} keyboardType="number-pad" editable={!busy} /></> : null}
          <PrimaryButton title="Apply revised conditions" loading={busy} onPress={() => void performDetail(() => reviseTarget(inningsId, Number(revisedOvers), innings.inningsNumber === 2 ? Number(revisedTarget) : undefined, innings.match.revision)).then(ok => { if (ok) openTool(null); })} />
        </> : null}
        {tool === 'end' ? <><Text style={styles.nextBowlerHint}>Close this innings at {innings.runs}/{innings.wickets} ({innings.completedOvers}.{innings.ballsInCurrentOver} overs)?</Text><PrimaryButton title="Confirm finish" loading={busy} onPress={() => { openTool(null); void endInnings(); }} /></> : null}
        {tool === 'abandon' ? <><Text style={styles.nextBowlerHint}>Record this match as abandoned with no result?</Text><PrimaryButton title="Confirm abandonment" loading={busy} onPress={() => void performDetail(() => abandonMatch(inningsId, innings.match.revision)).then(ok => { if (ok) openTool(null); })} /></> : null}
        {tool === 'history' ? <>
          <Text style={styles.nextBowlerHint}>Tap a delivery to correct it. Later valid actions are replayed automatically.</Text>
          {selectedDelivery ? <>
            {selectedDelivery.delivery?.dismissal?.type !== 'TIMED_OUT' ? <PrimaryButton title="Edit selected delivery" loading={busy} onPress={() => { setError(''); setEditingPrevious(true); }} /> : null}
            <Pressable accessibilityRole="button" style={styles.linkButton} disabled={busy} onPress={() => { if (!rewindConfirm) { setRewindConfirm(true); return; } void performDetail(() => rewindDelivery(inningsId, Number(rewindSequence), innings.match.revision)).then(ok => { if (ok) { setRewindSequence(''); setRewindConfirm(false); openTool(null); } }); }}><Text style={styles.finishText}>{rewindConfirm ? 'Confirm rewind — re-enter later deliveries' : 'Rewind to before selected delivery'}</Text></Pressable>
          </> : null}
          {[...innings.ballEvents].sort((a, b) => b.sequence - a.sequence).map(event => <Pressable key={event.id} disabled={busy} accessibilityRole="button" style={[styles.historyItem, rewindSequence === String(event.sequence) && styles.historySelected]} onPress={() => openDelivery(event.sequence)}>
            <Text style={styles.historyPosition}>{event.overNumber - 1}.{event.ballNumber}</Text>
            <View style={{ flex: 1 }}><Text style={styles.menuTitle}>{deliveryLabel(event)}</Text><Text style={styles.menuDetail}>{event.batsmanName} · {event.bowlerName || 'No delivery'}</Text></View><Text style={styles.backText}>›</Text>
          </Pressable>)}
        </> : null}
        {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
      </ScoringSheet> : null}
      {innings && selectedDelivery && editingPrevious ? <DeliveryEditor key={selectedDelivery.id} initial="OTHER" initialData={selectedDelivery.delivery ?? deliveryFor({ kind: selectedDelivery.eventType === 'WICKET' ? 'WICKET' : selectedDelivery.eventType === 'NO_BALL' ? 'NO_BALL' : selectedDelivery.eventType === 'WIDE' ? 'WIDE' : 'SCORE', runs: selectedDelivery.runs })} saveLabel="Save correction" disabled={busy} striker={selectedDelivery.batsmanName} partner={selectedDelivery.nonStrikerName ?? 'Unknown non-striker'} bowlers={bowlingNames} trackShots={!!innings.match.wagonWheelEnabled} serverError={error} onCancel={() => { setEditingPrevious(false); setError(''); }} onSave={delivery => performDetail(() => editDelivery(inningsId, selectedDelivery.sequence, delivery, innings.match.revision)).then(ok => { if (ok) { setRewindSequence(''); openTool(null); } return ok; })} /> : null}

      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MenuItem({ title, detail, onPress, danger }: { title: string; detail?: string; onPress: () => void; danger?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}><View style={{ flex: 1 }}><Text style={[styles.menuTitle, danger && { color: colors.error }]}>{title}</Text>{detail ? <Text style={styles.menuDetail}>{detail}</Text> : null}</View><Text style={styles.backText}>›</Text></Pressable>;
}

const styles = StyleSheet.create({
  screen: ui.screen, fixedHeader:{width:'100%',maxWidth:560,alignSelf:'center',paddingHorizontal:14,paddingTop:4}, content: { ...ui.content, paddingHorizontal: 14, paddingTop: 0, paddingBottom: 20 }, backText: ui.backText,
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topButton: { minHeight: 44, justifyContent: 'center' },
  loader: { padding: 30 }, team: { color: colors.white, fontSize: 19, lineHeight: 24, fontWeight: '800' }, opponent: { color: colors.forestMuted, fontSize: 12, marginTop: 2 },
  scoreCard: { backgroundColor: colors.forest, borderRadius: 20, padding: 14, marginBottom: 10 },
  scoreHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  score: { color: colors.lime, fontSize: 52, lineHeight: 61, fontWeight: '900', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  wickets: { fontSize: 34, color: colors.white, fontWeight: '700' }, scoreCaption: { color: colors.forestMuted, fontSize: 10, fontWeight: '800' },
  inningsPill: { flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:10,paddingVertical:6,borderRadius:20,backgroundColor:colors.moss }, liveDot: { width:7,height:7,borderRadius:4,backgroundColor:colors.lime },
  overText: { color: colors.white, fontSize: 19, fontWeight: '800' }, overLimit: { color: colors.forestMuted, fontSize: 12, fontWeight: '600' }, emptyBalls: { color:colors.muted,fontSize:12 },
  oversTrack: { height:4,borderRadius:4,backgroundColor:colors.moss,overflow:'hidden',marginBottom:5 }, oversFill: { height:4,backgroundColor:colors.lime,borderRadius:4 },
  chaseInline: { paddingTop: 8, gap: 3 },
  chaseTarget: { color: colors.white, fontSize: 16, fontWeight: '800' }, recentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recentLabel: { color: colors.ink, fontSize: 14, fontWeight: '700' }, historyLink: { minHeight: 44, justifyContent: 'center' },
  balls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 10 },
  ball: { borderWidth: 1, borderColor: colors.line, borderRadius: 22, minWidth: 44, minHeight: 44, maxWidth: 75, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  ballText: { color: colors.ink, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  liveStats: {flexDirection:'row',gap:8,marginBottom:8},
  liveMetric: {flex:1,backgroundColor:colors.white,borderWidth:1,borderColor:colors.line,borderRadius:12,paddingHorizontal:10,paddingVertical:8},
  metricValue: {fontSize:18,lineHeight:23,color:colors.ink,fontWeight:'800',fontVariant:['tabular-nums']},metricLabel:{fontSize:11,color:colors.muted,fontWeight:'600'},
  freeHit: { backgroundColor: colors.lavender, borderRadius: 8, padding: 10, marginBottom: 10 }, freeHitText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  notice: ui.card, nextBowlerCard: { ...ui.card, padding: 14, marginTop: 8 }, sectionTitleDark: { fontSize: 19, color: colors.ink, fontWeight: '800', marginBottom: 8 },
  nextBowlerHint: { color: colors.muted, fontSize: 14, lineHeight: 20, marginBottom: 12 }, input: ui.input, fieldLabel: ui.fieldLabel,
  changeButton: { ...hardShadow, minHeight: 50, backgroundColor: colors.lime, borderWidth: 1, borderColor: colors.lime, borderRadius: 12, justifyContent: 'center', alignItems: 'center', padding: 10 },
  changeButtonText: { color: colors.ink, fontSize: 15, fontWeight: '800' }, targetText: { color: colors.ink, fontSize: 24, fontWeight: '800', marginBottom: 8 },
  finishButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 6 }, finishText: { color: colors.error, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  actionDock: { width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.line, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 6 },
  actionRow: { flexDirection: 'row', gap: 6, alignItems: 'center' }, dockAction: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.subtle, borderRadius: 11 },
  dockText: { fontSize: 13, color: colors.ink, fontWeight: '700', textAlign: 'center' },
  menuItem: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 15, borderBottomWidth: 1, borderColor: colors.line },
  menuTitle: { fontSize: 16, color: colors.ink, fontWeight: '700' }, menuDetail: { fontSize: 12, color: colors.muted, marginTop: 3 },
  historyItem: { flexDirection: 'row', padding: 10, gap: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 8, marginBottom: 6, backgroundColor: colors.white },
  historySelected: { borderColor: colors.green, backgroundColor: colors.lime },
  historyPosition: { fontSize: 15, fontWeight: '800', width: 40, color: colors.ink },
  linkButton: { padding: 12, minHeight: 44 }, pressed: { opacity: 0.65 }, disabled: { opacity: 0.45 },
  inlineError: { ...ui.error, marginTop: 10 }, error: ui.error, retry: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, retryText: ui.backText,
});
