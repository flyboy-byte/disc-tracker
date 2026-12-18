import { useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { RELEASE_FIELDS, releaseError, type ExplicitRelease } from '../flight/explicitRelease';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

interface Props { initial: ExplicitRelease; onApply: (value: ExplicitRelease) => void; onCancel: () => void }
export default function PhysicalReleaseControls({ initial, onApply, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(() => Object.fromEntries(RELEASE_FIELDS.map((f) => [f.key,
    String(Number(initial[f.key].toFixed(f.key === 'densityKgM3' ? 3 : 1)))])) as Record<keyof ExplicitRelease, string>);
  const [error, setError] = useState('');
  return <Modal visible animationType="slide" onRequestClose={onCancel}>
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={[styles.panel, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>Physical release</Text>
    <Text style={styles.hint}>Nose and hyzer stay in the angle controls. Launch elevation is independent of nose angle. These values replace the effort and relative-spin estimates for both compared discs.</Text>
    {RELEASE_FIELDS.map((field) => <View style={styles.row} key={field.key}>
      <Text style={styles.label}>{field.label} ({field.unit})</Text>
      <TextInput accessibilityLabel={`${field.label} in ${field.unit}`} style={styles.input} value={draft[field.key]}
        keyboardType="numbers-and-punctuation" selectTextOnFocus
        onChangeText={(text) => { setDraft((value) => ({ ...value, [field.key]: text })); setError(''); }} />
    </View>)}
    <Text style={styles.hint}>Exploration limits only; aerodynamic data has not been validated across every input. Air density is entered manually; sea-level reference is 1.225 kg/m³.</Text>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <View style={styles.actions}>
      <Pressable style={styles.button} accessibilityRole="button" onPress={onCancel}><Text style={styles.label}>Cancel release edit</Text></Pressable>
      <Pressable style={styles.button} accessibilityRole="button" onPress={() => {
        const value = Object.fromEntries(RELEASE_FIELDS.map((f) => [f.key, draft[f.key].trim() === '' ? NaN : Number(draft[f.key])])) as unknown as ExplicitRelease;
        const problem = releaseError(value);
        if (problem) setError(problem); else { Keyboard.dismiss(); onApply(value); }
      }}><Text style={styles.apply}>Apply physical release</Text></Pressable>
    </View>
  </ScrollView></Modal>;
}
const styles = StyleSheet.create({
  panel: { gap: 12, paddingHorizontal: 18 },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  label: { color: colors.text, fontSize: 13, flexShrink: 1 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  input: { color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: 8, minHeight: 48,
    paddingHorizontal: 12, minWidth: 100, marginLeft: 'auto', fontSize: 14 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 10 },
  apply: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  error: { color: '#fca5a5', fontSize: 13 },
});
