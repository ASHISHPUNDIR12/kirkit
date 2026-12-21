import { StyleSheet, Text, View } from 'react-native';
import type { Match, MatchSyncState } from '../types/api';
import { colors } from '../theme/theme';

const matchStyles: Record<Match['status'], { label: string; bg: string; border: string; text: string; dot?: string }> = {
  IN_PROGRESS: { label: 'LIVE', bg: colors.liveBg, border: colors.liveBorder, text: colors.liveText, dot: colors.liveDot },
  COMPLETED: { label: 'DONE', bg: '#E3ECE7', border: '#C7D6CE', text: colors.ink },
  CREATED: { label: 'UPCOMING', bg: '#EFF3F1', border: colors.line, text: colors.muted },
};

const syncStyles: Record<MatchSyncState, { label: string; glyph: string; bg: string; border: string; text: string }> = {
  SYNCED: { label: 'SYNCED', glyph: '✓', bg: '#E8F7EE', border: '#A7DFBE', text: colors.liveText },
  PENDING: { label: 'PENDING', glyph: '↻', bg: colors.warnBg, border: colors.warnBorder, text: colors.warnText },
  ERROR: { label: 'SYNC ERROR', glyph: '!', bg: colors.coral, border: '#E4A8A4', text: colors.error },
  LOCAL: { label: 'LOCAL', glyph: '●', bg: '#EFF3F1', border: colors.line, text: colors.muted },
};

export function MatchStatusBadge({ status }: { status: Match['status'] }) {
  const cfg = matchStyles[status];
  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg, borderColor: cfg.border }]}>
      {cfg.dot ? <View style={[styles.dot, { backgroundColor: cfg.dot }]} /> : null}
      <Text maxFontSizeMultiplier={1.25} style={[styles.text, { color: cfg.text }]}>{cfg.label}</Text>
    </View>
  );
}

export function SyncStatusBadge({ state }: { state: MatchSyncState }) {
  const cfg = syncStyles[state];
  return (
    <View style={[styles.badge, styles.syncBadge, { backgroundColor: cfg.bg, borderColor: cfg.border }]}>
      <Text maxFontSizeMultiplier={1.2} style={[styles.glyph, { color: cfg.text }]}>{cfg.glyph}</Text>
      <Text maxFontSizeMultiplier={1.2} style={[styles.syncText, { color: cfg.text }]}>{cfg.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 9,
  },
  syncBadge: {
    paddingVertical: 3,
    paddingHorizontal: 7,
    gap: 4,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  text: { fontSize: 11, fontWeight: '800', letterSpacing: 0.45 },
  glyph: { fontSize: 10, fontWeight: '900' },
  syncText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.35 },
});
