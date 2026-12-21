import SessionNotice from "../components/SessionNotice";
import { useCallback, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Brand from "../components/Brand";
import { colors, ui } from "../theme/theme";
import ConnectionCheck from "../components/ConnectionCheck";
import MatchCard from "../components/MatchCard";
import { MatchCardSkeleton } from "../components/Skeleton";
import PrimaryButton from "../components/PrimaryButton";
import { getMatchPage, importLegacyMatches, logout } from "../services/api";
import { getBackupStatus, restoreCloudBackups, syncPendingPublications } from "../services/cloudCricket";
import type { MatchListItem } from "../types/api";

export default function HomeScreen() {
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [backupConflicts, setBackupConflicts] = useState(0);
  const [importing, setImporting] = useState(false);
  const requestId = useRef(0);
  const [filter, setFilter] = useState<"all" | "active" | "completed">("all");

  const loadMatches = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const page = await getMatchPage(filter);
      if (id === requestId.current) {
        setMatches(page.matches); setHasMore(page.hasMore); setTotal(page.total); setActiveCount(page.active);
      }
    } catch (error) {
      if (id === requestId.current)
        setError(
          error instanceof Error ? error.message : "Unable to load matches.",
        );
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void loadMatches();
      // Ignore responses arriving after this screen loses focus.
      return () => { requestId.current += 1; };
    }, [loadMatches]),
  );

  const visible = matches;
  const loadMore = async () => {
    const last = matches.at(-1);
    if (!last || loading) return;
    const id = ++requestId.current;
    setLoading(true);
    try {
      const page = await getMatchPage(filter, { createdAt: last.createdAt, id: last.id });
      if (id === requestId.current) { setMatches(previous => [...previous, ...page.matches]); setHasMore(page.hasMore); }
    } catch (failure) { if (id === requestId.current) setError(failure instanceof Error ? failure.message : "Could not load more matches."); }
    finally { if (id === requestId.current) setLoading(false); }
  };
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading && matches.length > 0} onRefresh={loadMatches} tintColor={colors.ink} />}>
        <View style={styles.header}><Brand /><Pressable accessibilityRole="button" disabled={signingOut} style={styles.signOut} onPress={async () => {
          setSigningOut(true);
          try { await logout(); } catch (error) { setError(error instanceof Error ? error.message : "Unable to sign out."); }
          finally { setSigningOut(false); }
        }}><Text style={styles.signOutText}>{signingOut ? "Leaving…" : "Sign out"}</Text></Pressable></View>
        <SessionNotice />
        <View style={styles.hero}>
          <Image source={require('../../assets/cricket-hero.jpg')} style={styles.heroImage} resizeMode="cover" accessible={false} />
          <View style={styles.heroShade} />
          <View style={styles.heroCopy}>
            <Text style={styles.title}>Game on.</Text>
            <Text style={styles.subtitle}>Score every ball. Wherever you play.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Start a match" onPress={() => router.push("/create-match")} style={({pressed})=>[styles.heroAction,pressed&&{opacity:0.78}]}><Text style={styles.heroActionText}>Start a match</Text><Text style={styles.heroActionArrow}>+</Text></Pressable>
          </View>
        </View>
        <View style={styles.quickActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Teams" onPress={() => router.push("/teams")} style={({ pressed }) => [styles.quickCard, pressed && { opacity: 0.7 }]}>
            <View style={styles.quickTop}><View style={styles.teamIcon}><Text style={styles.teamIconText}>XI</Text></View><Text style={styles.arrow}>›</Text></View>
            <Text style={styles.teamTitle}>Teams</Text><Text style={styles.teamHint}>Manage your squads</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="My cricket profile" onPress={() => router.push('/my-profile')} style={({ pressed }) => [styles.quickCard, pressed && { opacity: 0.7 }]}>
            <View style={styles.quickTop}><View style={[styles.teamIcon,styles.statsIcon]}><Text style={styles.teamIconText}>↗</Text></View><Text style={styles.arrow}>›</Text></View>
            <Text style={styles.teamTitle}>My cricket</Text><Text style={styles.teamHint}>Career performance</Text>
          </Pressable>
        </View>
        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Match centre <Text style={styles.count}>{total}</Text></Text><Pressable accessibilityRole="button" accessibilityLabel="Refresh matches" disabled={loading} onPress={loadMatches} style={styles.refresh}><Text style={styles.refreshText}>{loading ? "…" : "↻"}</Text></Pressable></View>
        <View style={styles.filters}>{([['all', 'All matches'], ['active', `Active (${activeCount})`], ['completed', 'Finished']] as const).map(([key, label]) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: filter === key }} onPress={() => setFilter(key)} style={[styles.filter, filter === key && styles.filterActive]}><Text style={[styles.filterText, filter === key && { color: colors.white }]}>{label}</Text></Pressable>)}</View>
        {loading && !matches.length ? <MatchCardSkeleton count={3} /> : null}
        {error ? <View style={ui.card}><Text accessibilityRole="alert" style={ui.error}>{error}</Text><PrimaryButton title="Try again" variant="secondary" onPress={loadMatches} /></View> : null}
        {!loading && !error && !visible.length ? <View style={styles.empty}><Text style={styles.emptyTitle}>{total ? "No matches in this filter" : "No matches yet"}</Text><Text style={styles.emptyText}>{total ? "Switch the filter to see your other matches." : "Start a match to record your first delivery."}</Text></View> : null}
        {!loading && total === 0 ? <View style={styles.importCard}><Text style={styles.importTitle}>Have matches in your old account?</Text><Text style={styles.importHint}>Copy your saved matches onto this device. This needs internet once; cloud records are kept.</Text><PrimaryButton title="Import saved matches" loading={importing} variant="secondary" onPress={async () => {
          setImporting(true); setError("");
          try { await importLegacyMatches(); await loadMatches(); }
          catch (failure) { setError(failure instanceof Error ? failure.message : "Could not import old matches. Check your connection and try again."); }
          finally { setImporting(false); }
        }} /></View> : null}
        {visible.map(match => <MatchCard key={match.id} match={match} />)}
        {hasMore ? <PrimaryButton title="Load more matches" loading={loading} variant="secondary" onPress={loadMore} /> : null}
        <View style={styles.importCard}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: backupOpen }} onPress={() => setBackupOpen(!backupOpen)} style={styles.backupHeader}>
            <View style={{flex:1}}><Text style={styles.importTitle}>Cloud backup</Text><Text style={styles.teamHint}>Sync and restore scorebooks</Text></View><Text style={styles.arrow}>{backupOpen ? '−' : '+'}</Text>
          </Pressable>
          {backupOpen ? <>
          <Text style={styles.importHint}>Your matches are backed up privately when connected. Restore saved matches on this device anytime.</Text>
          {backupMessage ? <Text accessibilityRole="alert" style={styles.importHint}>{backupMessage}</Text> : null}
          <PrimaryButton title="Sync backups" loading={backingUp} variant="secondary" onPress={async () => {
            setBackingUp(true); setBackupMessage("");
            try {
              await syncPendingPublications(true);
              const status = await getBackupStatus();
              setBackupMessage(status?.error || (status?.pending ? status.pending + " matches waiting to sync." : "All saved matches are backed up."));
            } catch (failure) { setBackupMessage(failure instanceof Error ? failure.message : "Backup unavailable."); }
            finally { setBackingUp(false); }
          }} />
          <PrimaryButton title="Restore cloud matches" disabled={backingUp} variant="secondary" onPress={async () => {
            setBackingUp(true); setBackupMessage("");
            try {
              const result = await restoreCloudBackups();
              setBackupConflicts(result.conflicts);
              await loadMatches();
              setBackupMessage(result.restored + " matches restored." + (result.conflicts ? " " + result.conflicts + " matches have unsynced local changes and were kept." : ""));
            } catch (failure) { setBackupMessage(failure instanceof Error ? failure.message : "Restore unavailable."); }
            finally { setBackingUp(false); }
          }} />
          {backupConflicts > 0 ? <PrimaryButton title="Resolve conflicts (keep both copies)" disabled={backingUp} variant="secondary" onPress={async () => {
            setBackingUp(true);
            try {
              const result = await restoreCloudBackups(true);
              setBackupConflicts(result.conflicts);
              setBackupMessage(result.copied + " local scorebooks saved as separate private matches. Cloud originals restored.");
              await loadMatches();
            } catch (failure) { setBackupMessage(failure instanceof Error ? failure.message : "Restore unavailable."); }
            finally { setBackingUp(false); }
          }} /> : null}
          </> : null}
        </View>
        <ConnectionCheck />
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: ui.screen, content: { ...ui.content, paddingTop: 10 },
  header: { flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:16,gap:12 },
  signOut: { minHeight:44,justifyContent:'center',paddingHorizontal:10 }, signOutText: {color:colors.green,fontSize:13,fontWeight:'700'},
  hero: { minHeight:208,borderRadius:22,backgroundColor:colors.forest,overflow:'hidden',marginBottom:14,justifyContent:'center' },
  heroImage: { ...StyleSheet.absoluteFill,width:'100%',height:'100%' },
  heroShade: { ...StyleSheet.absoluteFill,backgroundColor:'rgba(6,25,18,0.23)' },
  heroCopy: { padding:18,alignItems:'flex-start',maxWidth:'68%' },
  title: { color:colors.white,fontSize:38,lineHeight:43,fontWeight:'900',letterSpacing:-1.6 },
  subtitle: { color:'#E5F3E9',fontSize:13,lineHeight:20,marginTop:5,marginBottom:18,maxWidth:180 },
  heroAction: { flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,backgroundColor:colors.lime,borderRadius:13,paddingHorizontal:14,minHeight:49 },
  heroActionText: {color:colors.ink,fontSize:14,fontWeight:'800'}, heroActionArrow: {color:colors.ink,fontSize:22,fontWeight:'600'},
  quickActions: { flexDirection:'row',gap:10,marginBottom:22 },
  quickCard: { ...ui.card, flex:1, padding:13,marginBottom:0,minHeight:116 },
  quickTop: {flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:9},
  teamIcon: { borderRadius:10,width:34,height:34,alignItems:'center',justifyContent:'center',backgroundColor:colors.field },
  statsIcon: {backgroundColor:colors.lavender}, teamIconText: {color:colors.ink,fontSize:17,fontWeight:'800'},
  teamTitle: { color:colors.ink,fontSize:16,fontWeight:'800',letterSpacing:-0.3 },
  teamHint: {color:colors.muted,fontSize:12,lineHeight:17,marginTop:3}, arrow: {color:colors.green,fontSize:24,fontWeight:'600'},
  importCard: { ...ui.card,marginTop:12,gap:6 }, backupHeader: { flexDirection:'row',alignItems:'center',gap:10,minHeight:44 },
  importTitle: {color:colors.ink,fontSize:16,fontWeight:'800'}, importHint: {color:colors.muted,fontSize:13,lineHeight:19,marginTop:6,marginBottom:10},
  sectionHeader: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  sectionTitle: {color:colors.ink,fontSize:24,letterSpacing:-0.8,fontWeight:'800',flex:1},
  count: {color:colors.muted,fontWeight:'600',fontSize:15},
  refresh: {width:44,minHeight:44,alignItems:'center',justifyContent:'center'}, refreshText: {fontSize:23,color:colors.green},
  filters: {flexDirection:'row',gap:4,marginTop:5,marginBottom:12,backgroundColor:colors.subtle,padding:4,borderRadius:14},
  filter: {flex:1,borderRadius:10,paddingHorizontal:6,minHeight:40,alignItems:'center',justifyContent:'center'},
  filterActive: {backgroundColor:colors.forest}, filterText: {color:colors.ink,fontSize:12,fontWeight:'700',textAlign:'center'},
  empty: {...ui.card,padding:20}, emptyTitle: {fontSize:19,fontWeight:'800',color:colors.ink},
  emptyText: {fontSize:14,lineHeight:22,color:colors.muted,marginTop:6},
});
