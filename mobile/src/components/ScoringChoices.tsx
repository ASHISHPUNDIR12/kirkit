import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/theme';

export type Choice<T extends string> = { value: T; label: string; accessibilityLabel?: string; disabled?: boolean };
export default function ScoringChoices<T extends string>({ choices, value, onSelect, disabled = false, compact = false }: {
  choices: Choice<T>[]; value?: T | null; onSelect: (value: T) => void; disabled?: boolean; compact?: boolean;
}) {
  return <View style={styles.grid}>{choices.map(choice => {
    const selected = value === choice.value;
    return <Pressable key={choice.value} accessibilityRole="button" accessibilityLabel={choice.accessibilityLabel ?? choice.label} accessibilityState={{ selected, disabled: disabled || choice.disabled }} disabled={disabled || choice.disabled} onPress={() => onSelect(choice.value)}
      style={({ pressed }) => [styles.option, compact && styles.compact, selected && styles.selected, (disabled || choice.disabled) && styles.disabled, pressed && styles.pressed]}>
      <Text style={[styles.text, selected && styles.selectedText]}>{choice.label}</Text>
    </Pressable>;
  })}</View>;
}
const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  option: { minHeight: 46, flexGrow: 1, minWidth: '30%', borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.white, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center', alignItems: 'center' },
  compact: { minWidth: '13%', flexBasis: '14%', flexGrow: 0, paddingHorizontal: 6 },
  selected: { borderColor: colors.green, backgroundColor: colors.lime },
  text: { color: colors.ink, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  selectedText: { fontWeight: '800' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.7 },
});
