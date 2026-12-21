import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, ui } from '../theme/theme';

export function SkeletonBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  const [opacity] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 750, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: 750, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return <Animated.View style={[styles.block, style, { opacity }]} />;
}

export function MatchCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View accessibilityLabel="Loading matches" accessibilityRole="progressbar">
      {Array.from({ length: count }).map((_, index) => (
        <View key={index} style={[ui.card, styles.card]}>
          <View style={styles.rowBetween}>
            <SkeletonBlock style={styles.badge} />
            <SkeletonBlock style={styles.meta} />
          </View>
          {[0, 1].map((team) => (
            <View key={team} style={styles.teamRow}>
              <SkeletonBlock style={styles.avatar} />
              <SkeletonBlock style={styles.teamName} />
              <SkeletonBlock style={styles.score} />
            </View>
          ))}
          <View style={styles.footer}>
            <SkeletonBlock style={styles.date} />
            <SkeletonBlock style={styles.action} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ScoreboardSkeleton() {
  return (
    <View accessibilityLabel="Loading scoreboard" accessibilityRole="progressbar" style={styles.scoreboard}>
      <View style={styles.heroSkeleton}>
        <SkeletonBlock style={styles.heroTitle} />
        <SkeletonBlock style={styles.heroScore} />
        <SkeletonBlock style={styles.heroMeta} />
      </View>
      <View style={[ui.card, styles.card]}>
        <SkeletonBlock style={styles.playerLine} />
        <SkeletonBlock style={styles.playerLine} />
        <SkeletonBlock style={styles.bowlerLine} />
      </View>
      <View style={[ui.card, styles.card]}>
        <View style={styles.keypadRow}>
          {[0, 1, 2].map((key) => <SkeletonBlock key={key} style={styles.keyTile} />)}
        </View>
        <View style={styles.keypadRow}>
          {[0, 1, 2].map((key) => <SkeletonBlock key={key} style={styles.keyTile} />)}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: '#DCE5DF', borderRadius: 8 },
  card: { padding: 14, marginBottom: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  badge: { width: 68, height: 22, borderRadius: 12 },
  meta: { width: 54, height: 14 },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 11 },
  avatar: { width: 38, height: 38, borderRadius: 12 },
  teamName: { flex: 1, height: 16, maxWidth: 180 },
  score: { width: 56, height: 22 },
  footer: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  date: { width: 120, height: 12 },
  action: { width: 72, height: 12 },
  scoreboard: { padding: 14, gap: 10 },
  heroSkeleton: { backgroundColor: colors.forest, borderRadius: 20, padding: 18, gap: 10 },
  heroTitle: { width: 140, height: 14, backgroundColor: '#255243' },
  heroScore: { width: 120, height: 42, backgroundColor: '#255243' },
  heroMeta: { width: 180, height: 14, backgroundColor: '#255243' },
  playerLine: { width: '100%', height: 34, marginBottom: 8 },
  bowlerLine: { width: '80%', height: 24, marginTop: 4 },
  keypadRow: { flexDirection: 'row', gap: 7, marginBottom: 7 },
  keyTile: { flex: 1, height: 50, borderRadius: 12 },
});
