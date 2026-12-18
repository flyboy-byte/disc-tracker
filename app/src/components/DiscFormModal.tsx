// Quick add/edit sheet: name, color and destination first; existing fields under More details.
// Await writes before closing/resetting so failed saves leave a recoverable draft.
import { useMemo, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Icon from './Icon';
import { colors } from '../theme';
import { wearEstimateLabel, type Disc } from '../utils/disc';
import { DISC_COLORS } from '../utils/discColors';
import { isCustom, type CustomMasterDisc, type LibraryDisc } from '../utils/masterLibrary';
import { getCatalog, getActiveCatalogMeta, searchLibraryCatalog } from '../catalog/catalogLoader';
import SegmentedControl from './SegmentedControl';
import { TRYDISCS_URL } from '../catalog/constants';
import ColorPicker from './ColorPicker';
import GradientButton from './GradientButton';
import NumberInput from './NumberInput';

const THROW_STYLES = ['RHBH', 'RHFH', 'LHBH', 'LHFH'] as const;
const WEAR_ESTIMATES = [1, 2, 3, 4, 5] as const;
const HEX6 = /^#[0-9A-Fa-f]{6}$/;
const PRESET_HEXES = new Set(DISC_COLORS.map((c) => c.hex));

interface Props {
  visible: boolean;
  isNew: boolean;
  initial: Disc; // blank template for add mode, or the existing disc for edit mode
  onCancel: () => void;
  onSave: (disc: Disc, keepOpen: boolean) => Promise<void>;
  onSetupCatalog?: () => void;
  onViewFlight?: (disc: Disc) => void;
  onDelete?: (id: number) => void;
  // Library autofill (add mode only): matching discs from the active cached catalog +
  // the user's own custom_discs) suggest inline — no separate "open the library" step. Picking
  // one fills mfr/flight numbers directly. Typing something that doesn't match lets you save it
  // to the personal library too via the checkbox below, instead of a whole extra screen.
  customDiscs?: CustomMasterDisc[];
  onAddCustom?: (d: { mfr: string; name: string; speed: number; glide: number; turn: number; fade: number }) => Promise<CustomMasterDisc>;
}

// Parent must pass a `key` (e.g. disc?.id ?? 'new') so switching discs remounts this
// component fresh instead of reusing stale form state — the standard React fix for
// "reset state when a prop changes" rather than comparing state to props during render.
export default function DiscFormModal({ visible, isNew, initial, onCancel, onSave, onDelete, customDiscs, onAddCustom, onSetupCatalog, onViewFlight }: Props) {
  const insets = useSafeAreaInsets();
  const [form, setForm] = useState<Disc>(initial);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [moldError, setMoldError] = useState(false);
  // Show the custom RGB sliders only on request — or straight away if the disc already wears a
  // custom color that isn't one of the preset swatches (so it's visible/editable, not hidden).
  const [showCustom, setShowCustom] = useState(
    () => !!initial.color && HEX6.test(initial.color) && !PRESET_HEXES.has(initial.color)
  );
  // Whether the current mold text was just filled in by tapping a library suggestion — hides the
  // dropdown until the user edits the name again, and hides the "save to library" checkbox since
  // a picked disc is (by definition) already in the library.
  const [pickedFromLibrary, setPickedFromLibrary] = useState(isNew && !!initial.mold);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const moldInput = useRef<TextInput>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const [numbersEdited, setNumbersEdited] = useState(false);
  const savedCustom = useRef('');
  const close = () => { if (!savingRef.current) onCancel(); };
  const hasSavedDetails = !!(initial.plastic || initial.weight || initial.use || initial.notes || initial.roleTag || initial.wearEstimate || initial.stabilityAdj || (initial.thr && initial.thr !== 'RHBH') || (initial.color && !PRESET_HEXES.has(initial.color)));
  const catalogCredit = getActiveCatalogMeta()?.provider === 'Try Discs';

  const suggestions = useMemo<LibraryDisc[]>(() => {
    if (!isNew || pickedFromLibrary || !customDiscs) return [];
    return searchLibraryCatalog(form.mold, customDiscs, 6, form.mfr);
  }, [isNew, pickedFromLibrary, customDiscs, form.mold, form.mfr]);

  const set = <K extends keyof Disc>(key: K, value: Disc[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setNum = (key: 'speed' | 'glide' | 'turn' | 'fade', n: number) => { setNumbersEdited(true); set(key, n); };
  const pickColor = (hex: string) => set('color', hex);

  const pickSuggestion = (m: LibraryDisc) => {
    setForm((f) => ({ ...f, mfr: m.mfr, mold: m.name, speed: m.speed, glide: m.glide, turn: m.turn, fade: m.fade }));
    Keyboard.dismiss();
    setPickedFromLibrary(true);
    setSaveToLibrary(false);
    setMoldError(false);
  };

  const handleSave = async (keepOpen = false) => {
    if (savingRef.current) return;
    if (!form.mold?.trim()) {
      setMoldError(true);
      moldInput.current?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    setSavedMessage('');
    try {
      if (saveToLibrary && onAddCustom && !pickedFromLibrary) {
        const custom = { mfr: form.mfr.trim(), name: form.mold.trim(), speed: form.speed, glide: form.glide, turn: form.turn, fade: form.fade };
        const signature = JSON.stringify(custom);
        // A failed owned-disc write must not duplicate a successful library write on retry.
        if (savedCustom.current !== signature) {
          await onAddCustom(custom);
          savedCustom.current = signature;
        }
      }
      await onSave({ ...form, mold: form.mold.trim(), mfr: form.mfr.trim() }, keepOpen);
      if (keepOpen) {
        setForm({ mfr: '', mold: '', plastic: '', weight: '', speed: 7, glide: 4, turn: 0, fade: 2, use: '', thr: initial.thr || 'RHBH', notes: '', color: '', inBag: form.inBag });
        setPickedFromLibrary(false);
        setSaveToLibrary(false);
        setNumbersEdited(false);
        setShowDetails(false);
        setShowCustom(false);
        savedCustom.current = '';
        setSavedMessage(`${form.mold} added`);
        moldInput.current?.blur();
        requestAnimationFrame(() => moldInput.current?.focus());
      }
    } catch {
      setSaveError('Could not save this disc. Your details are still here. Try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const setMold = (v: string) => {
    // A renamed catalog selection must not carry the previous mold's catalog numbers.
    setForm((f) => pickedFromLibrary
      ? { ...f, mold: v, mfr: '', speed: 7, glide: 4, turn: 0, fade: 2 }
      : { ...f, mold: v });
    if (v.trim()) setMoldError(false);
    if (pickedFromLibrary) { setPickedFromLibrary(false); setNumbersEdited(false); }
    setSavedMessage('');
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close} onShow={() => { if (isNew) moldInput.current?.focus(); }}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {/* Tap the dimmed area outside the sheet to dismiss (standard mobile affordance). */}
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(16, insets.bottom + 12) }]}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View pointerEvents={saving ? "none" : "auto"}>
            <Text style={styles.title}>{isNew ? 'Add disc' : 'Edit disc'}</Text>

            {/* Details */}
            <Field
              testID="disc-form-mold"
              label={isNew ? "Search or type a mold" : "Mold"}
              inputRef={moldInput}
              value={form.mold}
              onChangeText={setMold}
              placeholder="e.g. Buzzz"
              error={moldError ? 'Mold name is required' : undefined}
            />
            {suggestions.length > 0 && (
              <View style={styles.suggestBox}>
                {suggestions.map((s, i) => (
                  <Pressable
                    key={isCustom(s) ? `c${s.id}` : `${s.mfr}-${s.name}-${i}`}
                    testID={`disc-form-suggestion-${i}`}
                    style={styles.suggestRow}
                    onPress={() => pickSuggestion(s)}
                    accessibilityRole="button"
                    accessibilityLabel={`Autofill ${s.name} by ${s.mfr}`}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.suggestNameRow}>
                        <Text style={styles.suggestName}>{s.name}</Text>
                        {isCustom(s) && <Text style={styles.suggestBadge}>★ custom</Text>}
                      </View>
                      <Text style={styles.suggestMfr}>{s.mfr || '—'}</Text>
                    </View>
                    <Text style={styles.suggestNums}>
                      {s.speed}/{s.glide}/{s.turn}/{s.fade}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Text style={styles.summary} accessibilityLabel={`Flight numbers: speed ${form.speed}, glide ${form.glide}, turn ${form.turn}, fade ${form.fade}`}>
              {form.mfr ? `${form.mfr} · ` : ''}{form.speed} / {form.glide} / {form.turn} / {form.fade}
            </Text>
            {isNew && !pickedFromLibrary && !numbersEdited && (
              <Pressable onPress={() => setShowDetails(true)} style={styles.detailsToggle} accessibilityRole="button">
                <Text style={styles.customToggleText}>Default numbers — edit</Text>
              </Pressable>
            )}
            {isNew && getCatalog().length === 0 && (
              <View>
                <Text style={styles.label}>Type a name, or set up a catalog for autofill.</Text>
                {onSetupCatalog && <Pressable style={styles.detailsToggle} onPress={onSetupCatalog} accessibilityRole="button"><Text style={styles.customToggleText}>Set up a catalog</Text></Pressable>}
              </View>
            )}
            {catalogCredit && <Text accessibilityRole="link" onPress={() => Linking.openURL(TRYDISCS_URL)} style={styles.label}>Disc data by Try Discs</Text>}
            {/* Color — swatches for the common case, RGB sliders behind a toggle. No hex field. */}
            <Text style={styles.sectionLabel}>COLOR</Text>
            <View style={styles.colorRow}>
              {DISC_COLORS.map((c) => (
                <Pressable
                  key={c.hex || 'none'}
                  onPress={() => pickColor(c.hex)}
                  hitSlop={6}
                  accessibilityState={{ selected: (form.color || '') === c.hex }}
                  style={[
                    styles.swatch,
                    c.hex ? { backgroundColor: c.hex } : styles.swatchNone,
                    (form.color || '') === c.hex && styles.swatchSelected,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={c.hex ? c.label ?? `Color ${c.hex}` : 'No color'}
                />
              ))}
            </View>

            {isNew && (
              <SegmentedControl
                wrapLabels
                accessibilityLabel="Add destination"
                testIDPrefix="disc-form-destination"
                value={form.inBag ? 'bag' : 'collection'}
                options={[{ key: 'bag', label: 'Bag' }, { key: 'collection', label: 'Collection only' }]}
                onChange={(v) => set('inBag', v === 'bag')}
              />
            )}
            {!isNew && onViewFlight && <Pressable style={styles.detailsToggle} onPress={() => onViewFlight(form)} accessibilityRole="button"><Text style={styles.customToggleText}>View flight</Text></Pressable>}
            <Pressable testID="disc-form-more-details" style={styles.detailsToggle} onPress={() => setShowDetails((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showDetails }}>
              <Text style={styles.customToggleText}>{showDetails ? 'Less detail' : `More details${hasSavedDetails ? ' · saved values' : ''}`}</Text>
            </Pressable>
            {showDetails && (<>
            <Field testID="disc-form-mfr" label="Manufacturer" value={form.mfr} onChangeText={(v) => set('mfr', v)} placeholder="e.g. Innova" />
            {isNew && onAddCustom && !pickedFromLibrary && form.mold.trim().length > 0 && (
              <Pressable
                testID="disc-form-save-to-library"
                style={styles.saveLibRow}
                onPress={() => setSaveToLibrary((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: saveToLibrary }}
                accessibilityLabel="Also save this disc to my library"
              >
                <View style={[styles.checkbox, saveToLibrary && styles.checkboxOn]}>
                  {saveToLibrary && <Icon name="check" color="#fff" size={14} strokeWidth={2.6} />}
                </View>
                <Text style={styles.saveLibText}>Also save to my disc library (autofills next time)</Text>
              </Pressable>
            )}
            <View style={styles.pairRow}>
              <View style={styles.pairCol}>
                <Field testID="disc-form-plastic" label="Plastic" value={form.plastic ?? ''} onChangeText={(v) => set('plastic', v)} placeholder="e.g. Star" />
              </View>
              <View style={styles.pairCol}>
                <Field testID="disc-form-weight" label="Weight" value={form.weight ?? ''} onChangeText={(v) => set('weight', v)} placeholder="e.g. 173g" />
              </View>
            </View>
            <Field testID="disc-form-use" label="Primary use" value={form.use ?? ''} onChangeText={(v) => set('use', v)} placeholder="e.g. Overstable utility" />

            {/* Flight numbers */}
            <Text style={styles.sectionLabel}>FLIGHT NUMBERS</Text>
            <View style={styles.fnGrid}>
              <NumField testID="disc-form-speed" label="Speed" value={form.speed} onChange={(v) => setNum('speed', v)} />
              <NumField testID="disc-form-glide" label="Glide" value={form.glide} onChange={(v) => setNum('glide', v)} />
              <NumField testID="disc-form-turn" label="Turn" value={form.turn} onChange={(v) => setNum('turn', v)} />
              <NumField testID="disc-form-fade" label="Fade" value={form.fade} onChange={(v) => setNum('fade', v)} />
            </View>
            <Text style={styles.label}>Throw style</Text>
            <View style={styles.thrRow}>
              {THROW_STYLES.map((t) => (
                <Pressable
                  key={t}
                  testID={`disc-form-thr-${t}`}
                  onPress={() => set('thr', t)}
                  style={[styles.thrPill, (form.thr || 'RHBH') === t && styles.thrPillActive]}
                >
                  <Text style={[styles.thrPillText, (form.thr || 'RHBH') === t && styles.thrPillTextActive]}>{t}</Text>
                </Pressable>
              ))}
            </View>

            {/* Personal stability adjustment — the user-declared flight layer (optional, never
                touches the canonical mold entry). Only affects THIS owned disc's Disc Suggest
                scoring, e.g. a lightweight/beat/specialty run that flies noticeably different
                from stock. 0 = neutral/no-op. */}
            <Text style={styles.label}>Personal stability adjustment (optional)</Text>
            <Text style={styles.adjHint}>Does this specific disc fly more or less stable than stock? Only affects your Disc Suggest results.</Text>
            <View style={styles.adjRow}>
              <Pressable
                testID="disc-form-stability-adj-minus"
                style={styles.adjBtn}
                onPress={() => set('stabilityAdj', Math.max(-2, Math.round(((form.stabilityAdj ?? 0) - 0.5) * 2) / 2))}
                accessibilityRole="button"
                accessibilityLabel="More understable"
              >
                <Text style={styles.adjBtnText}>−</Text>
              </Pressable>
              <View style={styles.adjValueWrap}>
                <Text testID="disc-form-stability-adj-value" style={styles.adjValue}>{(form.stabilityAdj ?? 0) > 0 ? `+${form.stabilityAdj}` : form.stabilityAdj ?? 0}</Text>
                <Text style={styles.adjValueLabel}>{adjLabel(form.stabilityAdj ?? 0)}</Text>
              </View>
              <Pressable
                testID="disc-form-stability-adj-plus"
                style={styles.adjBtn}
                onPress={() => set('stabilityAdj', Math.min(2, Math.round(((form.stabilityAdj ?? 0) + 0.5) * 2) / 2))}
                accessibilityRole="button"
                accessibilityLabel="More overstable"
              >
                <Text style={styles.adjBtnText}>+</Text>
              </Pressable>
            </View>

            {/* Personal role tag — purely descriptive, doesn't feed Disc Suggest scoring. Lets
                you note why you keep a disc that looks numerically redundant with another one
                ("hyzer bomb" vs. "flex/utility"), for a future Bag Analysis pass to read. */}
            <Text style={styles.label}>Role tag (optional)</Text>
            <TextInput
              testID="disc-form-role-tag"
              style={styles.input}
              value={form.roleTag ?? ''}
              onChangeText={(v) => set('roleTag', v)}
              placeholder="e.g. hyzer bomb, flex/utility, water disc"
              placeholderTextColor={colors.muted}
            />

            {/* Wear estimate (wear-estimate-scope.md, "supersede" decision) — the single field
                for this now; the old 3-tier wear_level is derived from it on save (disc.ts
                deriveWearLevel), never set here directly. A snapshot you update yourself, not
                something the app ages automatically. Plain/inert: doesn't feed suggestScore.ts. */}
            <Text style={styles.label}>Wear estimate (optional)</Text>
            <View style={styles.thrRow}>
              {WEAR_ESTIMATES.map((n) => (
                <Pressable
                  key={n}
                  testID={`disc-form-wear-est-${n}`}
                  onPress={() => set('wearEstimate', form.wearEstimate === n ? undefined : n)}
                  style={[styles.thrPill, form.wearEstimate === n && styles.thrPillActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: form.wearEstimate === n }}
                  accessibilityLabel={`Wear estimate ${n} of 5`}
                >
                  <Text style={[styles.thrPillText, form.wearEstimate === n && styles.thrPillTextActive]}>{n}</Text>
                </Pressable>
              ))}
            </View>
            {!!form.wearEstimate && (
              <Text testID="disc-form-wear-est-label" style={styles.adjValueLabel}>
                {form.wearEstimate} · {wearEstimateLabel(form.wearEstimate)}
              </Text>
            )}

            {/* Notes */}
            <Text style={styles.sectionLabel}>NOTES</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              value={form.notes ?? ''}
              onChangeText={(v) => set('notes', v)}
              placeholder="Seasoning, condition, where you got it, flight tweaks…"
              placeholderTextColor={colors.muted}
              multiline
            />

            <Pressable
              style={styles.customToggle}
              onPress={() => setShowCustom((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showCustom }}
              accessibilityLabel="Custom color"
            >
              <Text style={styles.customToggleText}>{showCustom ? '− Custom color' : '+ Custom color'}</Text>
            </Pressable>
            {showCustom && (
              <View style={styles.customPicker}>
                <ColorPicker value={form.color || ''} onChange={pickColor} />
              </View>
            )}
            </>)}
          </View>
          </ScrollView>
          {!!saveError && <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text>}
          {!!savedMessage && <Text accessibilityLiveRegion="polite" style={styles.summary}>{savedMessage}</Text>}
          {isNew && <Pressable testID="disc-form-save-another" disabled={saving} style={styles.detailsToggle} onPress={() => handleSave(true)} accessibilityRole="button"><Text style={styles.customToggleText}>{saving ? 'Saving…' : 'Save & add another'}</Text></Pressable>}
          <View style={styles.btnRow}>
            {!isNew && onDelete && initial.id != null && (
              <Pressable
                testID="disc-form-remove"
                style={[styles.btnDanger, confirmingDelete && styles.btnDangerConfirm]}
                disabled={saving}
                onPress={() => (confirmingDelete ? onDelete(initial.id!) : setConfirmingDelete(true))}
              >
                <Text style={styles.btnDangerText}>{confirmingDelete ? 'Confirm remove?' : 'Remove'}</Text>
              </Pressable>
            )}
            <View style={{ flex: 1 }} />
            <Pressable testID="disc-form-cancel" style={styles.btnGhost} onPress={close}>
              <Text style={styles.btnGhostText}>{savedMessage ? 'Done' : 'Cancel'}</Text>
            </Pressable>
            <GradientButton
              testID="disc-form-save"
              style={styles.btn}
              textStyle={styles.btnText}
              onPress={() => handleSave()}
              disabled={saving}
              label={saving ? 'Saving…' : isNew ? (form.inBag ? 'Add to bag' : 'Add to collection') : 'Save'}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  testID,
  inputRef,
  autoFocus,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  error?: string;
  testID?: string;
  inputRef?: React.RefObject<TextInput | null>;
  autoFocus?: boolean;
}) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={inputRef}
        autoFocus={autoFocus}
        accessibilityLabel={label}
        testID={testID}
        style={[styles.input, error ? styles.inputError : null]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
      />
      {!!error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

function adjLabel(v: number): string {
  if (v === 0) return 'neutral';
  return v > 0 ? 'more overstable' : 'more understable';
}

function NumField({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  testID?: string;
}) {
  return (
    <View style={styles.fnField}>
      <Text style={styles.label}>{label}</Text>
      <NumberInput testID={testID} style={styles.input} value={value} onChangeValue={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { color: colors.muted, fontSize: 13, marginBottom: 8 },
  detailsToggle: { minHeight: 48, justifyContent: 'center', paddingVertical: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, maxHeight: '94%' },
  title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 14 },
  // Section headers group the form so it reads as three short sections, not one long list.
  sectionLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 18,
    marginBottom: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  label: { color: colors.muted, fontSize: 12, marginBottom: 4 },
  suggestBox: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    marginTop: -4,
    marginBottom: 10,
    overflow: 'hidden',
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 8,
  },
  suggestNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  suggestName: { color: colors.text, fontWeight: '600', fontSize: 13 },
  suggestBadge: { color: colors.accent, fontSize: 10, fontWeight: '700' },
  suggestMfr: { color: colors.muted, fontSize: 11 },
  suggestNums: { color: colors.muted, fontSize: 11 },
  saveLibRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  checkbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  saveLibText: { color: colors.muted, fontSize: 12, flex: 1 },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  errorText: { color: colors.danger, fontSize: 12, marginTop: 4 },
  textarea: { minHeight: 70, textAlignVertical: 'top' },
  pairRow: { flexDirection: 'row', gap: 10 },
  pairCol: { flex: 1 },
  fnGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  fnField: { flex: 1 },
  thrRow: { flexDirection: 'row', gap: 8 },
  thrPill: { minHeight: 48, justifyContent: 'center', flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  thrPillActive: { borderColor: colors.accent, backgroundColor: 'rgba(145,94,255,0.15)' },
  thrPillText: { color: colors.muted, fontSize: 13 },
  thrPillTextActive: { color: colors.accent, fontWeight: '600' },
  adjHint: { color: colors.muted, fontSize: 11, marginTop: -2, marginBottom: 8 },
  adjRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, marginBottom: 4 },
  adjBtn: { width: 48, height: 48, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  adjBtnText: { color: colors.accent, fontSize: 20, fontWeight: '700' },
  adjValueWrap: { alignItems: 'center', minWidth: 110 },
  adjValue: { color: colors.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  adjValueLabel: { color: colors.muted, fontSize: 11, marginTop: 2 },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: 'transparent' },
  swatchNone: { backgroundColor: colors.bg, borderColor: colors.border },
  swatchSelected: { borderColor: colors.accent, borderWidth: 3 },
  customToggle: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 14, paddingVertical: 6, paddingHorizontal: 2 },
  customToggleText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  customPicker: { marginTop: 6 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  btn: { minHeight: 48, justifyContent: 'center', backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  btnText: { color: '#fff', fontWeight: '700' },
  btnGhost: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  btnGhostText: { color: colors.muted, fontWeight: '600' },
  btnDanger: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, backgroundColor: 'rgba(248,113,113,0.1)' },
  btnDangerConfirm: { backgroundColor: 'rgba(248,113,113,0.28)' },
  btnDangerText: { color: colors.danger, fontWeight: '600' },
});
