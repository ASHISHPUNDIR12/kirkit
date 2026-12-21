import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme/theme';

export default function ScoringSheet({ title, children, footer, onClose, busy = false }: {
  title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; busy?: boolean;
}) {
  function close() { if (!busy) onClose(); }
  return <Modal visible transparent animationType="slide" onRequestClose={close} presentationStyle="overFullScreen">
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityRole="button" accessibilityLabel="Dismiss dialog" disabled={busy} />
      <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.grabber} /><View style={styles.header}>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.title}>{title}</Text>
          <Pressable onPress={close} disabled={busy} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <Text maxFontSizeMultiplier={1.2} style={styles.closeText}>×</Text>
          </Pressable>
        </View>
        <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator>
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(27,29,25,0.52)' },
  sheet: { backgroundColor: colors.paper, maxHeight: '90%', width: '100%', maxWidth: 560, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  grabber: { alignSelf:'center', width:36,height:4,borderRadius:4,backgroundColor:colors.line,marginTop:9 },
  header: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexGrow: 0 },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, flex: 1 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.subtle, flexShrink: 0 },
  closeText: { fontSize: 28, lineHeight: 32, color: colors.ink },
  scroll: { flexShrink: 1 },
  body: { padding: 16, paddingBottom: 24 },
  footer: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.line, flexGrow: 0 },
});
