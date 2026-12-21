import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, ui } from "../theme/theme";
import ScoringChoices from "./ScoringChoices";
import TextField from "./TextField";

export default function PlayerPicker({
  label,
  names,
  value,
  onChange,
  allowCustom = true,
  disabled = false,
  unavailable = [],
}: {
  label: string;
  names: string[];
  value: string;
  onChange: (name: string) => void;
  allowCustom?: boolean;
  disabled?: boolean;
  unavailable?: string[];
}) {
  const [custom, setCustom] = useState(false);
  const choices = names.map((name) => ({
    value: name,
    label: name,
    accessibilityLabel: label + ": " + name,
    disabled: unavailable.some(
      (item) => item.toLowerCase() === name.toLowerCase(),
    ),
  }));
  const showInput =
    allowCustom &&
    (!names.length ||
      custom ||
      (!!value &&
        !names.some((name) => name.toLowerCase() === value.toLowerCase())));
  return (
    <View style={styles.group}>
      <Text style={ui.fieldLabel}>{label}</Text>
      {choices.length ? (
        <ScoringChoices
          choices={choices}
          value={value}
          onSelect={(name) => {
            setCustom(false);
            onChange(name);
          }}
          disabled={disabled}
        />
      ) : null}
      {showInput ? (
        <TextField
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          placeholder="Player name"
          maxLength={60}
          autoCapitalize="words"
          editable={!disabled}
        />
      ) : null}
      {allowCustom && names.length > 0 && !showInput ? (
        <Pressable
          accessibilityRole="button"
          style={styles.custom}
          onPress={() => {
            setCustom(true);
            onChange("");
          }}
          disabled={disabled}
        >
          <Text style={styles.customText}>+ Enter another player</Text>
        </Pressable>
      ) : null}
      {!allowCustom && !names.length ? (
        <Text style={styles.customText}>No eligible players available.</Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  group: { marginBottom: 8 },
  custom: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  customText: { color: colors.green, fontWeight: "600", fontSize: 13 },
});
