// Flight Shaper screen — PORT_PLAN.md Phase 5, layout reworked in R2 (2026-07-25).
// Ported from templates/flightshape.html's setMode()/onSlider()/updateArc()/setBaseDisc()/
// loadBag()/onManualChange().
//
// Physics-sim mode (R4.5, 2026-07-29): the vendored shotshaper rigid-body simulator is now
// ported to run FULLY ON-DEVICE (src/physics/sim/*, a faithful RK45 reimplementation gated by a
// parity harness against the real numpy/scipy engine) — so this no longer needs the Flask server
// the website's sim mode calls. Opt-in per screen (off by default); when on, the arc swaps for the
// simulated trajectory + an archetype picker + the slow-disc caveat, exactly like the website.
//
// R2 layout rework (layout-ONLY — physics/arc geometry/slider semantics unchanged): the disc
// selector + arc + adjusted stats are PINNED at the top so the arc stays visible while you
// adjust the sliders below; the reference diagrams collapse behind a toggle; the disc picker
// moved from a long inline list into a compact selector + bottom-sheet modal.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
// gesture-handler's ScrollView (not react-native's) — its NativeViewGestureHandler
// negotiates touch claims with nested native views (our rotated Slider) properly;
// plain RN ScrollView won on-device even with scrollEnabled toggling (confirmed
// 2026-07-23, see VerticalSlider.tsx).
import { FlatList, ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import AngleRefDiagrams from '../../src/components/AngleRefDiagrams';
import FlightVisualizer, { type VisualFlight } from '../../src/components/FlightVisualizer';
import SegmentedControl from '../../src/components/SegmentedControl';
import { legacyFlight, physicalFlight, resolveBaselineShot } from '../../src/flight/trajectory';
import PhysicalReleaseControls from '../../src/components/PhysicalReleaseControls';
import { explicitFromShot, withExplicitRelease, type ExplicitRelease } from '../../src/flight/explicitRelease';
import HyzerReferenceDiagram from '../../src/components/HyzerReferenceDiagram';
import NumberInput from '../../src/components/NumberInput';
import VerticalSlider from '../../src/components/VerticalSlider';
import { getDiscs, getMeta, getOrCreateDefaultUser, setMeta } from '../../src/db/db';
import Icon from '../../src/components/Icon';
import { colors, tints } from '../../src/theme';
import { STAB_META, stab, type Disc } from '../../src/utils/disc';
import { applyModifiers, estimateDist, type BaseDisc, type SliderValues } from '../../src/utils/legacyPhysics';
import { pickArchetype } from '../../src/physics/sim/pickArchetype';
import type { Archetype } from '../../src/physics/sim/coeffs';

const ARCHETYPES: Archetype[] = ['fd2', 'cd5', 'cd1', 'dd2'];
// The physics sim is a port of shotshaper (GPLv3) by Knut Erik Teigen Giljarhus — credited here
// and in Settings, per its license and because it's the right thing to do.
const SHOTSHAPER_URL = 'https://github.com/kegiljarhus/shotshaper';

function crosswindLabel(v: number): string {
  if (v === 0) return 'calm';
  return v > 0 ? `+${v} R` : `${Math.abs(v)} L`;
}

type ArcView = 'RHBH' | 'RHFH' | 'LHBH' | 'LHFH';
type Mode = 'bag' | 'manual';

const DEFAULT_SLIDERS: SliderValues = { hyzer: 0, nose: 0, wind: 0, armSpeed: 100, spin: 100 };

function sliderLabel(key: keyof SliderValues, v: number): string {
  if (key === 'wind') return v === 0 ? 'calm' : v > 0 ? `+${v} H` : `${Math.abs(v)} T`;
  if (key === 'armSpeed' || key === 'spin') return `${v}%`;
  return `${v > 0 ? '+' : ''}${v}°`;
}

export default function FlightShaperScreen() {
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const compactViewport = viewport.height < 650 || viewport.fontScale > 1.3;
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<number | null>(null);
  const [bagDiscs, setBagDiscs] = useState<Disc[]>([]);
  const [mode, setMode] = useState<Mode>('bag');
  const [selectedBagId, setSelectedBagId] = useState<number | null>(null);
  const [manual, setManual] = useState<BaseDisc>({ speed: 7, glide: 5, turn: 0, fade: 2 });
  const [sliders, setSliders] = useState<SliderValues>(DEFAULT_SLIDERS);
  const [arcView, setArcView] = useState<ArcView>('RHBH');
  const [scrollEnabled, setScrollEnabled] = useState(true);
  // Physics-sim mode (R4.5). Off by default. crosswind is a sim-only 6th input (the legacy
  // Bézier arc has no crosswind concept, so it lives outside SliderValues). manualArchetype is
  // set when the user overrides the auto-pick; simArchetypeManual re-arms auto on a new disc.
  const [physicsSimOn, setPhysicsSimOn] = useState(false);
  const [crosswind, setCrosswind] = useState(0);
  const [explicitRelease, setExplicitRelease] = useState<ExplicitRelease | null>(null);
  const [releaseDraftSeed, setReleaseDraftSeed] = useState<ExplicitRelease | null>(null);
  const [settledInputs, setSettledInputs] = useState({ sliders: DEFAULT_SLIDERS, crosswind: 0 });
  useEffect(() => {
    const timer = setTimeout(() => setSettledInputs({ sliders, crosswind }), 100);
    return () => clearTimeout(timer);
  }, [sliders, crosswind]);
  const calcSliders = physicsSimOn ? settledInputs.sliders : sliders;
  const calcCrosswind = physicsSimOn ? settledInputs.crosswind : crosswind;
  const simUpdating = physicsSimOn && (settledInputs.sliders !== sliders || settledInputs.crosswind !== crosswind);
  const [manualArchetype, setManualArchetype] = useState<Archetype | null>(null);
  const [simArchetypeManual, setSimArchetypeManual] = useState(false);
  // R2 layout state: compact disc-picker modal + collapsed reference diagrams (collapsed by
  // default so the sliders sit right under the pinned arc). Pure presentation.
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'primary' | 'compare'>('primary');
  const [pickerScope, setPickerScope] = useState<'bag' | 'all'>('bag');
  const [pickerSearch, setPickerSearch] = useState('');
  const [comparing, setComparing] = useState(false);
  const [compareMode, setCompareMode] = useState<Mode>('bag');
  const [compareId, setCompareId] = useState<number | null>(null);
  const [compareManual, setCompareManual] = useState<BaseDisc>({ speed: 7, glide: 5, turn: -2, fade: 1 });
  const [moreControls, setMoreControls] = useState(false);
  const [diagramsOpen, setDiagramsOpen] = useState(false);
  // Guards the one-time "auto-select the fastest disc + fall back to Manual mode if the
  // bag is empty" behavior so it only fires on first load, not on every refocus below.
  const didInitialSelect = useRef(false);

  useEffect(() => {
    (async () => {
      const uid = await getOrCreateDefaultUser();
      const [discs, meta] = await Promise.all([getDiscs(uid), getMeta(uid)]);
      setUserId(uid);
      setBagDiscs(discs);
      setArcView((meta.arcView as ArcView) || 'RHBH');
      const sorted = [...discs].sort((a, b) => Number(!!b.inBag) - Number(!!a.inBag) || b.speed - a.speed);
      if (sorted.length) {
        setSelectedBagId(sorted[0].id ?? null);
      } else {
        setMode('manual');
      }
      didInitialSelect.current = true;
      setLoading(false);
    })();
  }, []);

  // Real bug, confirmed on-device (2026-07-23): expo-router's tab screens stay mounted
  // when you switch tabs, so a plain "load once on mount" effect goes stale the moment
  // you add/edit a disc on the Bag tab and come back here — the newly added disc simply
  // never appeared. Refetch on every focus instead (skipping the very first one, since
  // the mount effect above already handles that).
  useFocusEffect(
    useCallback(() => {
      if (!didInitialSelect.current || userId == null) return;
      (async () => {
        // Also re-read the default arc view — it's settable from the Settings tab now.
        const [discs, meta] = await Promise.all([getDiscs(userId), getMeta(userId)]);
        setBagDiscs(discs);
        setArcView((meta.arcView as ArcView) || 'RHBH');
      })();
    }, [userId])
  );

  const sortedBag = useMemo(() => [...bagDiscs].sort((a, b) => b.speed - a.speed), [bagDiscs]);
  const selectedBagDisc = useMemo(() => bagDiscs.find((d) => d.id === selectedBagId) ?? null, [bagDiscs, selectedBagId]);
  const rawCompare: (BaseDisc & { mold?: string; weight?: string }) | null = compareMode === 'bag' ? bagDiscs.find((d) => d.id === compareId) ?? null : compareManual;
  // Database refetches create fresh objects. Keep equivalent flight inputs stable so tab
  // refocus and unrelated bag edits do not restart playback or rebuild GPU geometry.
  const compareDisc = useMemo(() => rawCompare ? ({ speed: rawCompare.speed, glide: rawCompare.glide,
    turn: rawCompare.turn, fade: rawCompare.fade, mold: rawCompare.mold, weight: rawCompare.weight }) : null,
  [!!rawCompare, rawCompare?.speed, rawCompare?.glide, rawCompare?.turn, rawCompare?.fade,
    rawCompare?.mold, rawCompare?.weight]);
  const pickerMode = pickerTarget === 'primary' ? mode : compareMode;
  const pickerManual = pickerTarget === 'primary' ? manual : compareManual;
  const pickerRows = useMemo(() => sortedBag.filter((d) => {
    const q = pickerSearch.trim().toLowerCase();
    return (pickerScope === 'all' || d.inBag) && (!q || `${d.mfr} ${d.mold} ${d.plastic ?? ''} ${d.weight ?? ''}`.toLowerCase().includes(q));
  }), [sortedBag, pickerSearch, pickerScope]);
  useEffect(() => {
    if (loading) return;
    if (mode === 'bag' && !bagDiscs.some((d) => d.id === selectedBagId)) {
      const fallback = bagDiscs.find((d) => d.inBag) ?? bagDiscs[0];
      if (fallback) setSelectedBagId(fallback.id ?? null); else setMode('manual');
    }
    if (compareMode === 'bag' && compareId != null && !bagDiscs.some((d) => d.id === compareId)) setComparing(false);
  }, [bagDiscs, loading, mode, selectedBagId, compareMode, compareId]);


  const rawBase = mode === 'bag' ? selectedBagDisc : manual;
  const baseDisc = useMemo(() => rawBase ? ({ speed: rawBase.speed, glide: rawBase.glide,
    turn: rawBase.turn, fade: rawBase.fade }) : null,
  [!!rawBase, rawBase?.speed, rawBase?.glide, rawBase?.turn, rawBase?.fade]);

  const adjusted = useMemo(() => (baseDisc ? applyModifiers(baseDisc, sliders) : null), [baseDisc, sliders]);
  const dist = useMemo(
    () =>
      baseDisc && adjusted
        ? estimateDist(baseDisc, sliders.armSpeed, sliders.wind, adjusted.glide ?? 5, sliders.nose, sliders.hyzer)
        : null,
    [baseDisc, adjusted, sliders]
  );

  // Real recorded weight (grams) as the sim mass, when the selected bag disc has one; manual
  // discs have no weight so the sim falls back to 175 g (handled inside simulateShot).
  const weightG = useMemo(() => {
    if (mode === 'bag' && selectedBagDisc?.weight) {
      const w = parseFloat(selectedBagDisc.weight);
      return Number.isFinite(w) ? w : undefined;
    }
    return undefined;
  }, [mode, selectedBagDisc]);

  // Auto-pick the nearest archetype from the disc's own numbers, unless the user overrode it.
  const simArchetype: Archetype = useMemo(() => {
    if (simArchetypeManual && manualArchetype) return manualArchetype;
    return baseDisc ? pickArchetype(baseDisc) : 'dd2';
  }, [simArchetypeManual, manualArchetype, baseDisc]);

  const visual = useMemo(() => {
    if (!baseDisc) return { flights: [] as VisualFlight[], reference: undefined, error: '' };
    try {
      const makeLegacy = (disc: BaseDisc) => legacyFlight(disc, calcSliders, arcView);
      const baselineShot = physicsSimOn ? resolveBaselineShot({ archetype: simArchetype, pdgaSpeed: baseDisc.speed ?? 7,
        hyzer: calcSliders.hyzer, nose: calcSliders.nose, wind: calcSliders.wind, crosswind: calcCrosswind, armSpeed: calcSliders.armSpeed, spin: calcSliders.spin, arcView, weightG }) : null;
      const primaryShot = baselineShot && explicitRelease ? withExplicitRelease(baselineShot, explicitRelease) : baselineShot;
      const flights: VisualFlight[] = [{ key: 'primary', label: mode === 'bag' ? selectedBagDisc?.mold || 'Selected disc' : 'Manual disc', color: colors.accent,
        flight: primaryShot ? physicalFlight(primaryShot) : makeLegacy(baseDisc) }];
      if (comparing && compareDisc) {
        let flight;
        if (primaryShot) {
          const recorded = 'weight' in compareDisc ? parseFloat(compareDisc.weight ?? '') : NaN;
          const profile = { archetype: pickArchetype(compareDisc), massKg: Math.max(0.14, Math.min(0.2, Number.isFinite(recorded) ? recorded / 1000 : 0.175)) };
          flight = physicalFlight({ ...primaryShot, profile, assumptions: ['Driver archetype approximation', 'Shared physical release and wind from primary disc', `Mass ${Math.round(profile.massKg * 1000)}g`] });
        } else flight = makeLegacy(compareDisc);
        flights.push({ key: 'compare', label: 'mold' in compareDisc ? compareDisc.mold || 'Comparison disc' : 'Manual comparison', color: colors.sim, flight });
      }
      const changed = Object.entries(DEFAULT_SLIDERS).some(([k, v]) => calcSliders[k as keyof SliderValues] !== v);
      return { flights, reference: !physicsSimOn && !comparing && changed ? legacyFlight(baseDisc, DEFAULT_SLIDERS, arcView) : undefined, error: '' };
    } catch {
      return { flights: [] as VisualFlight[], reference: undefined, error: 'Could not calculate this flight. Reset the conditions or choose another disc.' };
    }
  }, [baseDisc, mode, selectedBagDisc?.mold, calcSliders, arcView, physicsSimOn, simArchetype, calcCrosswind, weightG, comparing, compareDisc, explicitRelease]);
  const simCaveat = physicsSimOn && (baseDisc != null && (baseDisc.speed ?? 7) <= 8 || comparing && compareDisc != null && (compareDisc.speed ?? 7) <= 8);

  const openPicker = (target: 'primary' | 'compare') => { setPickerTarget(target); setPickerSearch(''); setPickerScope('bag'); setPickerOpen(true); };
  const setPickerMode = (next: Mode) => {
    if (pickerTarget === 'primary') setMode(next);
    else { setCompareMode(next); if (next === 'manual') setComparing(true); }
  };
  const setPickerManual = (field: keyof BaseDisc, value: number) => {
    if (pickerTarget === 'primary') setManual((m) => ({ ...m, [field]: value }));
    else { setCompareManual((m) => ({ ...m, [field]: value })); setComparing(true); }
  };
  const changeArcView = async (v: ArcView) => {
    setArcView(v);
    if (userId != null) await setMeta(userId, { arcView: v });
  };

  const resetSliders = () => { setSliders(DEFAULT_SLIDERS); setCrosswind(0); setExplicitRelease(null); setReleaseDraftSeed(null); };
  const setSlider = (key: keyof SliderValues) => (v: number) => setSliders((s) => s[key] === Math.round(v) ? s : { ...s, [key]: Math.round(v) });

  const pickBagDisc = (id: number | null) => {
    if (pickerTarget === 'compare') { setCompareId(id); setCompareMode('bag'); setComparing(true); }
    else setSelectedBagId(id);
    setPickerOpen(false);
    if (pickerTarget === 'primary') setSimArchetypeManual(false);
  };

  // Label shown on the compact selector button in the pinned header.
  const selectorTitle =
    mode === 'bag' ? (selectedBagDisc ? selectedBagDisc.mold : 'Select a disc') : 'Manual entry';
  const selectorSub = baseDisc ? `${baseDisc.speed} / ${baseDisc.glide} / ${baseDisc.turn} / ${baseDisc.fade}` : null;

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <FlightScreenBody compact={compactViewport} scrollEnabled={scrollEnabled}>
      {/* ===== PINNED TOP: selector + arc + adjusted (always visible) ===== */}
      <View style={styles.pinned}>
        <Text style={styles.title}>Flight Shaper</Text>

        <View style={styles.headerRow}>
          {/* compact disc selector — opens the picker modal */}
          <Pressable style={styles.discSelect} onPress={() => openPicker('primary')} hitSlop={5} accessibilityRole="button" accessibilityLabel="Choose disc">
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.discSelectName} numberOfLines={1}>{selectorTitle}</Text>
              {selectorSub && <Text style={styles.discSelectSub}>{selectorSub}</Text>}
            </View>
            <Icon name="chevron-down" color={colors.muted} size={18} />
          </Pressable>

          {/* arc-view pills */}
          <View style={styles.arcViewRow}>
            {(['RHBH', 'RHFH', 'LHBH', 'LHFH'] as ArcView[]).map((v) => (
              <Pressable key={v} onPress={() => changeArcView(v)} style={[styles.arcViewPill, arcView === v && styles.arcViewPillActive]} hitSlop={10}>
                <Text style={[styles.arcViewPillText, arcView === v && styles.arcViewPillTextActive]}>{v}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.compareActions}>
          <Pressable style={styles.resetBtn} accessibilityRole="button" accessibilityLabel="Compare another disc" onPress={() => openPicker('compare')}><Text style={styles.resetBtnText}>{comparing ? 'Change comparison' : 'Compare another disc'}</Text></Pressable>
          {comparing && <Pressable style={styles.resetBtn} accessibilityRole="button" onPress={() => setComparing(false)}><Text style={styles.resetBtnText}>Remove comparison</Text></Pressable>}
        </View>
        {simUpdating && <Text style={styles.simInfoText}>Updating flight…</Text>}
        {visual.error ? <Text accessibilityRole="alert" style={styles.emptyText}>{visual.error}</Text>
          : visual.flights.length ? <FlightVisualizer flights={visual.flights} reference={visual.reference} onEnable3D={() => setPhysicsSimOn(true)} />
          : <Text style={styles.emptyText}>Select a disc to see its flight</Text>}
        {simCaveat && <Text style={styles.simInfoText}>Driver-only data; slower discs are approximations.</Text>}
        {physicsSimOn && comparing && <Text style={styles.simInfoText}>Comparison uses the same launch speed, spin and release angles.</Text>}

        {!physicsSimOn && baseDisc && adjusted && Object.entries(DEFAULT_SLIDERS).some(([k, v]) => sliders[k as keyof SliderValues] !== v) && (
          <View style={styles.adjRow}>
            <Text style={styles.adjLabel}>ADJUSTED</Text>
            <View style={[styles.badge, { backgroundColor: STAB_META[stab(adjusted)].color }]}>
              <Text style={styles.badgeText}>{STAB_META[stab(adjusted)].short}</Text>
            </View>
            <Text style={styles.adjNums}>
              {adjusted.speed} / {adjusted.glide} / {adjusted.turn} / {adjusted.fade}
            </Text>
          </View>
        )}
      </View>

      {/* ===== SCROLLING: sliders + collapsible diagrams + distance ===== */}
      <FlightConditions compact={compactViewport} scrollEnabled={scrollEnabled}>
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>CONDITIONS</Text>
            <Pressable style={styles.resetBtn} onPress={resetSliders}>
              <Text style={styles.resetBtnText}>Reset</Text>
            </Pressable>
          </View>

          <View style={styles.sliderBank}>
            <SliderCol label="Hyzer" defaultValue={0} formatKey="hyzer" unit="degrees" value={sliders.hyzer} min={-30} max={30} isDefault={sliders.hyzer === 0} onChange={setSlider('hyzer')} onScrollLock={setScrollEnabled} />
            <SliderCol label="Wind" defaultValue={0} formatKey="wind" unit="mph" value={sliders.wind} min={-20} max={20} isDefault={sliders.wind === 0} onChange={setSlider('wind')} onScrollLock={setScrollEnabled} />

            {!(physicsSimOn && explicitRelease) && <SliderCol label="Arm" defaultValue={100} formatKey="armSpeed" unit="effort" value={sliders.armSpeed} min={50} max={100} isDefault={sliders.armSpeed === 100} onChange={setSlider('armSpeed')} onScrollLock={setScrollEnabled} />}
          </View>
          <Pressable style={styles.collapseToggle} onPress={() => setMoreControls((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: moreControls }}><Text style={styles.collapseToggleText}>{moreControls ? 'Fewer controls' : 'More controls'}</Text></Pressable>
          {moreControls && <>
          {/* Physics-sim toggle (R4.5) — runs the on-device shotshaper sim in place of the arc. */}
          <View style={styles.simToggleRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.simToggleTitle}>Physics sim</Text>
              <Pressable onPress={() => Linking.openURL(SHOTSHAPER_URL)} accessibilityRole="link" accessibilityLabel="shotshaper source, opens GitHub">
                <Text style={styles.simToggleSub}>
                  Rigid-body trajectory via <Text style={styles.simCreditLink}>shotshaper</Text> — K.E.T. Giljarhus, GPLv3 ↗
                </Text>
              </Pressable>
            </View>
            <Switch
              value={physicsSimOn}
              onValueChange={setPhysicsSimOn}
              trackColor={{ false: colors.border, true: '#38bdf8' }}
              thumbColor="#fff"
              accessibilityLabel="Physics sim"
            />
          </View>

          {physicsSimOn && <View>
            <Text style={styles.simInfoText}>{explicitRelease
              ? `Physical release: ${explicitRelease.speedMps} m/s · ${explicitRelease.spinRpm} rpm · ${explicitRelease.elevationDeg}° elevation · ${explicitRelease.heightM}m high · air ${explicitRelease.densityKgM3} kg/m³`
              : 'Release speed and spin estimated from disc ratings and effort; elevation 15°, height 1.3m.'}</Text>
            <Pressable style={styles.resetBtn} accessibilityRole="button" onPress={() => setReleaseDraftSeed(explicitRelease ?? explicitFromShot(resolveBaselineShot({
              archetype: simArchetype, pdgaSpeed: baseDisc?.speed ?? 7, hyzer: sliders.hyzer, nose: sliders.nose,
              wind: sliders.wind, crosswind, armSpeed: sliders.armSpeed, spin: sliders.spin, arcView, weightG,
            })))}><Text style={styles.resetBtnText}>{explicitRelease ? 'Edit physical release' : 'Set physical release'}</Text></Pressable>
            {!!explicitRelease && <Pressable style={styles.resetBtn} accessibilityRole="button" onPress={() => { setExplicitRelease(null); setReleaseDraftSeed(null); }}><Text style={styles.resetBtnText}>Use estimated release</Text></Pressable>}

          </View>}

          {physicsSimOn && (
            <View style={styles.simInfo}>
              <Text style={styles.simInfoText}>
                <Text style={styles.simInfoBold}>These are two different models.</Text> The physics sim runs a real
                rigid-body flight model using experimental inputs. Its coefficient data only covers{' '}
                <Text style={styles.simInfoBold}>4 driver archetypes</Text> (no putters or mids), so a disc is matched to
                its nearest one. The default arc instead draws each disc&apos;s{' '}
                <Text style={styles.simInfoBold}>illustrative flight</Text> from its flight numbers — shaped to
                look right, not simulated — so it covers every disc. Expect the two to disagree.
              </Text>
            </View>
          )}

          {physicsSimOn && (
            <View style={styles.archetypeRow}>
              <Text style={styles.archetypeLabel}>ARCHETYPE</Text>
              {ARCHETYPES.map((a) => {
                const active = simArchetype === a;
                const isAuto = active && !simArchetypeManual;
                return (
                  <Pressable
                    key={a}
                    onPress={() => {
                      setManualArchetype(a);
                      setSimArchetypeManual(true);
                    }}
                    style={[styles.archPill, active && styles.archPillActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.archPillText, active && styles.archPillTextActive]}>{isAuto ? `${a} ·auto` : a}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}



            <View style={styles.sliderBank}>
            <SliderCol label="Nose" defaultValue={0} formatKey="nose" unit="pitch" value={sliders.nose} min={-15} max={15} isDefault={sliders.nose === 0} onChange={setSlider('nose')} onScrollLock={setScrollEnabled} />
            {!(physicsSimOn && explicitRelease) && <SliderCol label="Spin" defaultValue={100} formatKey="spin" unit="relative" value={sliders.spin} min={50} max={100} isDefault={sliders.spin === 100} onChange={setSlider('spin')} onScrollLock={setScrollEnabled} />}
            {physicsSimOn && (
              <SliderCol label="Cross" defaultValue={0} formatKey="wind" unit="mph" valueText={crosswindLabel(crosswind)} value={crosswind} min={-20} max={20} isDefault={crosswind === 0} onChange={(v) => setCrosswind(Math.round(v))} onScrollLock={setScrollEnabled} />
            )}
            </View>
          </>}
        </View>

        {/* collapsible reference diagrams — collapsed by default so sliders sit near the arc */}
        <Pressable style={styles.collapseToggle} onPress={() => setDiagramsOpen((v) => !v)} hitSlop={9} accessibilityRole="button" accessibilityState={{ expanded: diagramsOpen }}>
          <Icon name={diagramsOpen ? 'chevron-down' : 'chevron-right'} color={colors.accent} size={16} />
          <Text style={styles.collapseToggleText}>Angle & hyzer reference</Text>
        </Pressable>
        {diagramsOpen && (
          <View style={styles.card}>
            <AngleRefDiagrams hyzer={sliders.hyzer} nose={sliders.nose} arcView={arcView} />
            <HyzerReferenceDiagram />
          </View>
        )}

        {!physicsSimOn && baseDisc && adjusted && dist != null && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.distLabel, { marginBottom: 0 }]}>EST. DISTANCE</Text>
              <Text style={styles.distVal}>~{dist} ft</Text>
            </View>
            <View style={styles.distTrack}>
              <View style={[styles.distBar, { width: `${Math.min(100, (dist / 450) * 100)}%` }]} />
            </View>
            <Text style={styles.baseNums}>
              Base: {baseDisc.speed} / {baseDisc.glide} / {baseDisc.turn} / {baseDisc.fade}
            </Text>
            <Text style={styles.distCaveat}>Est. distance — this is just an example</Text>
          </View>
        )}
      </FlightConditions>

            {releaseDraftSeed && <PhysicalReleaseControls key={JSON.stringify(releaseDraftSeed)} initial={releaseDraftSeed}
              onApply={(value) => { setExplicitRelease(value); setReleaseDraftSeed(null); }} onCancel={() => setReleaseDraftSeed(null)} />}

      {/* ===== disc picker modal (bag list / manual entry) ===== */}
      <Modal visible={pickerOpen} animationType="slide" transparent onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{pickerTarget === 'compare' ? 'Compare disc' : 'Choose disc'}</Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}>
                <Text style={styles.modalClose}>Done</Text>
              </Pressable>
            </View>

            <View style={styles.modeTabs}>
              <Pressable style={[styles.modeTab, pickerMode === 'bag' && styles.modeTabActive]} onPress={() => setPickerMode('bag')}>
                <Text style={[styles.modeTabText, pickerMode === 'bag' && styles.modeTabTextActive]}>Owned discs</Text>
              </Pressable>
              <Pressable style={[styles.modeTab, pickerMode === 'manual' && styles.modeTabActive]} onPress={() => setPickerMode('manual')}>
                <Text style={[styles.modeTabText, pickerMode === 'manual' && styles.modeTabTextActive]}>Manual</Text>
              </Pressable>
            </View>

            {pickerMode === 'bag' ? (
              <View style={{ flexShrink: 1 }}>
                <SegmentedControl wrapLabels value={pickerScope} onChange={setPickerScope} accessibilityLabel="Disc picker scope" options={[{ key: 'bag', label: 'Bag' }, { key: 'all', label: 'All discs' }]} />
                <TextInput style={[styles.input, { marginVertical: 10 }]} value={pickerSearch} onChangeText={setPickerSearch} placeholder="Search owned discs" placeholderTextColor={colors.muted} accessibilityLabel="Search owned discs" />
                <FlatList
                  style={styles.pickerList} data={pickerRows} keyExtractor={(d) => String(d.id)} keyboardShouldPersistTaps="handled"
                  ListEmptyComponent={<Text style={styles.emptyText}>{pickerScope === 'bag' ? 'No matches in your bag. Try All discs or Manual.' : 'No matches. Type different words or use Manual.'}</Text>}
                  renderItem={({ item: d }) => {
                    const selected = d.id === (pickerTarget === 'primary' ? selectedBagId : compareId);
                    return <Pressable style={[styles.bagItem, selected && styles.bagItemSelected]} onPress={() => pickBagDisc(d.id ?? null)} accessibilityRole="button" accessibilityLabel={`Choose ${d.mold} by ${d.mfr}`}>
                      <View style={{ flex: 1, minWidth: 0 }}><Text style={styles.bagItemName}>{d.mold}</Text><Text style={styles.bagItemMfr}>{[d.mfr, d.plastic, d.weight].filter(Boolean).join(' · ')}</Text></View>
                      <Text style={styles.bagItemNums}>{d.speed} / {d.glide} / {d.turn} / {d.fade}</Text>
                    </Pressable>;
                  }}
                />
              </View>
            ) : (
              <View style={styles.fnGrid}>
                <ManualField label="Speed" value={pickerManual.speed ?? 7} onChangeText={(v) => setPickerManual('speed', v)} />
                <ManualField label="Glide" value={pickerManual.glide ?? 5} onChangeText={(v) => setPickerManual('glide', v)} />
                <ManualField label="Turn" value={pickerManual.turn} onChangeText={(v) => setPickerManual('turn', v)} />
                <ManualField label="Fade" value={pickerManual.fade} onChangeText={(v) => setPickerManual('fade', v)} />
              </View>
            )}
          </View>
        </View>
      </Modal>
    </FlightScreenBody>
  );
}

function FlightScreenBody({ compact, scrollEnabled, children }: { compact: boolean; scrollEnabled: boolean; children: React.ReactNode }) {
  return compact ? <ScrollView style={styles.container} scrollEnabled={scrollEnabled}>{children}</ScrollView> : <View style={styles.container}>{children}</View>;
}
function FlightConditions({ compact, scrollEnabled, children }: { compact: boolean; scrollEnabled: boolean; children: React.ReactNode }) {
  return compact ? <View style={styles.scrollContent}>{children}</View> : <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} scrollEnabled={scrollEnabled}>{children}</ScrollView>;
}

function ManualField({ label, value, onChangeText }: { label: string; value: number; onChangeText: (v: number) => void }) {
  return (
    <View style={styles.fnField}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <NumberInput style={styles.input} value={value} onChangeValue={onChangeText} />
    </View>
  );
}

function SliderCol({
  label,
  unit,
  value,
  min,
  max,
  isDefault,
  defaultValue,
  onChange,
  formatKey,
  valueText,
  onScrollLock,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  isDefault: boolean;
  defaultValue: number;
  onChange: (v: number) => void;
  formatKey: keyof SliderValues;
  valueText?: string; // overrides the SliderValues-keyed label (used by the sim-only crosswind col)
  onScrollLock: (enabled: boolean) => void;
}) {
  return (
    <View style={styles.sliderCol}>
      <Text style={styles.sliderLabel}>{label}</Text>
      {/* UX_AUDIT.md C2: value and unit were separate Texts ~80dp apart (unit sat *below* the
          slider), so the unit didn't visibly qualify the number. Now one line, unit dimmed.
          Tapping resets just this slider — see the note on why it isn't a double-tap. */}
      <Pressable
        onPress={isDefault ? undefined : () => onChange(defaultValue)}
        disabled={isDefault}
        hitSlop={8}
        style={[styles.sliderValueRow, !isDefault && styles.sliderValueRowReset]}
        accessibilityRole={isDefault ? undefined : 'button'}
        accessibilityLabel={isDefault ? undefined : `Reset ${label} to default`}
      >
        <Text style={[styles.sliderValue, { color: isDefault ? colors.muted : colors.accent }]}>
          {valueText ?? sliderLabel(formatKey, value)}
        </Text>
        <Text style={styles.sliderUnit}>{unit}</Text>
      </Pressable>
      <VerticalSlider
        minimumValue={min}
        maximumValue={max}
        value={value}
        onValueChange={onChange}
        onSlidingStart={() => onScrollLock(false)}
        onSlidingComplete={() => onScrollLock(true)}
        maxLabel={String(max)}
        minLabel={String(min)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  // Pinned top block — does not scroll.
  pinned: { paddingHorizontal: 14, paddingTop: 56, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  discSelect: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  discSelectName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  discSelectSub: { color: colors.muted, fontSize: 11, marginTop: 1 },
  // Fixed 2×2 grid (each pill a set width so exactly two fit per row) — avoids the ragged 3+1
  // wrap the old maxWidth produced.
  arcViewRow: { flexDirection: 'row', gap: 4, flexWrap: 'wrap', width: 128, justifyContent: 'flex-end' },
  arcViewPill: { width: 62, alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingVertical: 4 },
  arcViewPillActive: { borderColor: colors.accent, backgroundColor: tints.accentTint },
  arcViewPillText: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  arcViewPillTextActive: { color: colors.accent, fontWeight: '700' },
  // Pinned arc — fixed height so the sliders below stay on-screen. The SVG scales to fit.
  arcWrap: {
    height: 230,
    aspectRatio: 280 / 420,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.015)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  teeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, marginTop: 6 },
  teeLabel: { fontSize: 10, color: colors.muted },
  adjRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  adjLabel: { fontSize: 10, color: colors.muted, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  adjNums: { color: colors.text, fontSize: 13, fontWeight: '600' },
  // Scrolling region.
  scroll: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 40, gap: 12 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: colors.muted, marginBottom: 14, textTransform: 'uppercase' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  emptyText: { color: colors.muted, fontSize: 13, paddingVertical: 4, textAlign: 'center' },
  compareActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resetBtn: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  resetBtnText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  // Physics-sim controls (R4.5).
  simToggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, marginBottom: 10 },
  simToggleTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  simToggleSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
  simCreditLink: { color: '#38bdf8', fontWeight: '700' },
  simInfo: { backgroundColor: 'rgba(56,189,248,0.07)', borderWidth: 1, borderColor: 'rgba(56,189,248,0.25)', borderRadius: 10, padding: 10, marginBottom: 12 },
  simInfoText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  simInfoBold: { color: colors.text, fontWeight: '700' },
  archetypeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  archetypeLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 1.5, color: colors.muted, marginRight: 2 },
  archPill: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  archPillActive: { borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,0.12)' },
  archPillText: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  archPillTextActive: { color: '#38bdf8' },
  caveat: { backgroundColor: 'rgba(251,191,36,0.08)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.25)', borderRadius: 8, padding: 8, marginBottom: 12 },
  caveatText: { color: '#fbbf24', fontSize: 11, lineHeight: 15 },
  sliderBank: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: 10 },
  sliderCol: { alignItems: 'center', gap: 6, minWidth: 84, flexBasis: '30%' },
  sliderLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 1.5, color: colors.muted, textTransform: 'uppercase' },
  sliderValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: 'transparent' },
  // Only a resettable (non-default) slider shows the outline — it's the affordance that says
  // "this is tappable", so a slider already at its default stays visually inert.
  sliderValueRowReset: { borderColor: colors.border },
  sliderValue: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  sliderUnit: { fontSize: 9, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  collapseToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 4 },
  collapseToggleText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  distLabel: { fontSize: 10, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '700' },
  distVal: { fontSize: 13, fontWeight: '700', color: colors.accent },
  distTrack: { height: 4, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden', marginTop: 4 },
  distBar: { height: '100%', backgroundColor: colors.accent, borderRadius: 2 },
  baseNums: { fontSize: 10, color: colors.muted, textAlign: 'center', marginTop: 8 },
  distCaveat: { fontSize: 9, color: colors.muted, textAlign: 'center', marginTop: 6, opacity: 0.5, fontStyle: 'italic' },
  // Picker modal.
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: colors.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, maxHeight: '80%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  modalTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  modalClose: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  modeTabs: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  modeTab: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6 },
  modeTabActive: { borderColor: colors.accent, backgroundColor: 'rgba(145,94,255,0.1)' },
  modeTabText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  modeTabTextActive: { color: colors.accent },
  pickerList: { maxHeight: 380 },
  bagItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  bagItemSelected: { backgroundColor: 'rgba(145,94,255,0.1)', borderColor: 'rgba(145,94,255,0.3)' },
  bagItemName: { color: colors.text, fontWeight: '600', fontSize: 14 },
  bagItemMfr: { color: colors.muted, fontSize: 11 },
  bagItemNums: { color: colors.muted, fontSize: 11 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  badgeText: { color: '#0b0e1a', fontSize: 11, fontWeight: '700' },
  fnGrid: { flexDirection: 'row', gap: 8 },
  fnField: { flex: 1 },
  fieldLabel: { color: colors.muted, fontSize: 12, marginBottom: 4 },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: colors.text },
});
