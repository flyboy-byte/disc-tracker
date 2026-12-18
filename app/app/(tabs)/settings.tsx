// Settings screen — PORT_PLAN.md Phase 9 addition. Home for app-wide preferences, data
// backup/restore, the Marshall Street reference-image opt-in (R4), and (later) the VPS sync UI —
// hence the disabled placeholder below.
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import { StorageAccessFramework } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import CsvExportModal from '../../src/components/CsvExportModal';
import CsvImportModal from '../../src/components/CsvImportModal';
import DataAuditModal from '../../src/components/DataAuditModal';
import GradientButton from '../../src/components/GradientButton';
import { useToast } from '../../src/components/Toast';
import {
  getDiscs,
  getMeta,
  getOrCreateDefaultUser,
  listRounds,
  replaceRounds,
  saveDiscs,
  setMeta,
  getCustomDiscs,
  replaceCustomDiscs,
  getAllDemotions,
  replaceDemotions,
  getLearningState,
  replaceLearningState,
  type SuggestMode,
} from '../../src/db/db';
import { colors } from '../../src/theme';
import type { Disc } from '../../src/utils/disc';
import type { SkillPreset, ThrowStyle } from '../../src/utils/suggestScore';
import CustomCatalogModal from '../../src/components/CustomCatalogModal';
import Icon from '../../src/components/Icon';
import SegmentedControl from '../../src/components/SegmentedControl';
import { buildBackup, parseBackup, backupSummary } from '../../src/utils/backup';
import {
  getCatalog,
  getCatalogSource,
  getActiveCatalogMeta,
  getSlotMeta,
  switchToSource,
  type CatalogSource,
  type CatalogSlotMeta,
} from '../../src/catalog/catalogLoader';
import { syncTryDiscsCatalog } from '../../src/catalog/catalogSync';
import { TRYDISCS_MANIFEST_URL, TRYDISCS_URL } from '../../src/catalog/constants';

type ArcView = 'RHBH' | 'RHFH' | 'LHBH' | 'LHFH';
const ARC_VIEWS: ArcView[] = ['RHBH', 'RHFH', 'LHBH', 'LHFH'];
const SKILLS: { id: SkillPreset; label: string }[] = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
];
const THROW_STYLES: { id: ThrowStyle; label: string }[] = [
  { id: 'backhand', label: 'Backhand' },
  { id: 'forehand', label: 'Forehand' },
];
const SOURCE_URL = 'https://github.com/flyboy-byte/disc-tracker';
const PRIVACY_URL = 'https://flyboy-byte.github.io/disc-tracker/privacy.html';
const SHOTSHAPER_URL = 'https://github.com/kegiljarhus/shotshaper';

export default function SettingsScreen() {
  const toast = useToast();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const scrollRef = useRef<ScrollView>(null);
  const catalogY = useRef<number | null>(null);
  const catalogJumpPending = useRef(false);
  const jumpToCatalog = useCallback(() => {
    if (!catalogJumpPending.current || catalogY.current == null) return;
    scrollRef.current?.scrollTo({ y: catalogY.current, animated: false });
    catalogJumpPending.current = false;
    router.setParams({ section: undefined });
  }, []);
  useFocusEffect(useCallback(() => {
    catalogJumpPending.current = section === 'catalog';
    const frame = requestAnimationFrame(jumpToCatalog);
    return () => cancelAnimationFrame(frame);
  }, [section, jumpToCatalog]));
  const [loading, setLoading] = useState(true);
  const [discs, setDiscs] = useState<Disc[]>([]);
  const [arcView, setArcView] = useState<ArcView>('RHBH');
  const [skill, setSkill] = useState<SkillPreset>('intermediate');
  const [throwStyle, setThrowStyle] = useState<ThrowStyle>('backhand');
  const [msRefEnabled, setMsRefEnabled] = useState(false);
  const [fieldShowAll, setFieldShowAll] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [catalogChecking, setCatalogChecking] = useState(false);
  const [catalogSourceState, setCatalogSourceState] = useState<CatalogSource>('bundled');
  const [trydiscsSlot, setTrydiscsSlot] = useState<CatalogSlotMeta | null>(null);
  const [customSlot, setCustomSlot] = useState<CatalogSlotMeta | null>(null);
  const [activeCatalogMeta, setActiveCatalogMeta] = useState<CatalogSlotMeta | null>(null);
  const [customImportOpen, setCustomImportOpen] = useState(false);
  const userIdRef = useRef<number | null>(null);

  // Try Discs credit must key off where the *data* actually came from (manifest.provider),
  // not which picker row it's active under — pointing "Custom" at Try Discs' own manifest URL
  // still owes the same credit. See catalogSync.ts's syncCustomCatalogFromUrl note.
  const isTryDiscsAttributed = activeCatalogMeta?.provider === 'Try Discs';

  const refreshCatalogState = useCallback(async () => {
    setCatalogSourceState(getCatalogSource());
    setActiveCatalogMeta(getActiveCatalogMeta());
    const [td, cu] = await Promise.all([getSlotMeta('trydiscs'), getSlotMeta('custom')]);
    setTrydiscsSlot(td);
    setCustomSlot(cu);
  }, []);

  // Downloads + activates Try Discs in one tap. If it's already cached, this just re-downloads
  // to check for updates (cheap — the manifest short-circuits nothing here, but the pack itself
  // is a few hundred KB) and re-activates.
  const handleTryDiscsTap = async () => {
    if (catalogChecking) return;
    setCatalogChecking(true);
    try {
      const { manifest } = await syncTryDiscsCatalog(TRYDISCS_MANIFEST_URL);
      await switchToSource('trydiscs');
      if (userIdRef.current != null) {
        await setMeta(userIdRef.current, {
          catalogVersion: manifest.catalogVersion,
          catalogDatasetVersion: manifest.datasetVersion,
          catalogHash: manifest.sha256,
        });
      }
      await refreshCatalogState();
      toast(`Try Discs catalog active — ${manifest.recordCount} discs.`);
    } catch {
      toast('Could not reach Try Discs — kept your current catalog.');
    } finally {
      setCatalogChecking(false);
    }
  };

  const handleSwitchSource = async (source: CatalogSource) => {
    if (catalogChecking || source === catalogSourceState) return;
    const ok = await switchToSource(source);
    if (ok) {
      await refreshCatalogState();
      toast(source === 'bundled' ? 'Switched to no catalog.' : 'Switched catalog.');
    }
  };

  const handleCustomImported = async (recordCount: number) => {
    setCustomImportOpen(false);
    const ok = await switchToSource('custom');
    if (ok) {
      await refreshCatalogState();
      toast(`Custom catalog active — ${recordCount} discs.`);
    }
  };

  // Phase 2 (data-audit-scope.md): live count of discs missing weight, plastic, or wear-level.
  const incompleteCount = useMemo(
    () => discs.filter((d) => !d.weight?.trim() || !d.plastic?.trim() || !d.wearEstimate).length,
    [discs]
  );

  const handleAuditFieldSaved = (discId: number, patch: Partial<Disc>) => {
    setDiscs((prev) => prev.map((d) => (d.id === discId ? { ...d, ...patch } : d)));
  };

  // Refetch on every focus — the bag/meta can change on other tabs, and this screen both
  // reads them (export/reset counts, default arc view) and writes them.
  useFocusEffect(
    useCallback(() => {
      (async () => {
        if (userIdRef.current == null) userIdRef.current = await getOrCreateDefaultUser();
        const [d, meta] = await Promise.all([getDiscs(userIdRef.current), getMeta(userIdRef.current)]);
        setDiscs(d);
        setArcView((meta.arcView as ArcView) || 'RHBH');
        setSkill(meta.skill);
        setThrowStyle(meta.throwStyle);
        setMsRefEnabled(meta.msRefEnabled);
        setFieldShowAll(meta.fieldShowAll);
        await refreshCatalogState();
        setLoading(false);
      })();
    }, [refreshCatalogState])
  );

  const changeArcView = async (v: ArcView) => {
    setArcView(v);
    if (userIdRef.current != null) await setMeta(userIdRef.current, { arcView: v });
  };

  const changeSkill = async (v: SkillPreset) => {
    setSkill(v);
    if (userIdRef.current != null) await setMeta(userIdRef.current, { skill: v });
  };

  const changeThrowStyle = async (v: ThrowStyle) => {
    setThrowStyle(v);
    if (userIdRef.current != null) await setMeta(userIdRef.current, { throwStyle: v });
  };

  const changeMsRef = async (v: boolean) => {
    setMsRefEnabled(v);
    if (userIdRef.current != null) await setMeta(userIdRef.current, { msRefEnabled: v });
  };

  const changeFieldShowAll = async (v: boolean) => {
    setFieldShowAll(v);
    if (userIdRef.current != null) await setMeta(userIdRef.current, { fieldShowAll: v });
  };

  const handleImport = async (imported: Disc[]) => {
    const uid = userIdRef.current;
    if (uid == null) return;
    let nextId = (discs.reduce((max, d) => Math.max(max, d.id ?? 0), 0) || 100) + 1;
    const next = [...discs, ...imported.map((d) => ({ ...d, id: nextId++ }))];
    setDiscs(next);
    setImportOpen(false);
    toast(`${imported.length} disc${imported.length === 1 ? '' : 's'} imported`);
    await saveDiscs(uid, next);
  };

  // Full-device backup (B4): one JSON file with discs + settings + rounds. Two ways out, same
  // pattern as CsvExportModal's split — share sheet (any app, including "Save to Files") or a
  // direct SAF write to a folder the user picks once (e.g. Downloads), no share sheet round-trip.
  const [busy, setBusy] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const buildBackupPayload = async () => {
    const uid = userIdRef.current;
    if (uid == null) return null;
    const [allDiscs, meta, rounds, custom, demotions, learning] = await Promise.all([
      getDiscs(uid),
      getMeta(uid),
      listRounds(uid),
      getCustomDiscs(uid),
      getAllDemotions(uid),
      getLearningState(uid),
    ]);
    const json = buildBackup(
      allDiscs,
      { sortMode: meta.sortMode, arcView: meta.arcView, skill: meta.skill, throwStyle: meta.throwStyle, suggestMode: meta.suggestMode, msRefEnabled: meta.msRefEnabled, fieldShowAll: meta.fieldShowAll },
      rounds,
      custom,
      demotions,
      learning
    );
    const summary = `${allDiscs.length} disc${allDiscs.length === 1 ? '' : 's'}${rounds.length ? ` · ${rounds.length} round${rounds.length === 1 ? '' : 's'}` : ''}`;
    return { json, summary };
  };

  const handleBackupShare = async () => {
    if (userIdRef.current == null || busy) return;
    setBusy(true);
    try {
      const payload = await buildBackupPayload();
      if (!payload) return;
      const dir = new Directory(Paths.cache, 'exports');
      if (!dir.exists) dir.create({ intermediates: true });
      const date = new Date().toISOString().slice(0, 10);
      const file = new File(dir, `disc-tracker-backup-${date}.json`);
      if (file.exists) file.delete();
      file.create();
      file.write(payload.json);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Back up Disc Tracker' });
        toast(`Backup ready — ${payload.summary}`);
      } else {
        Alert.alert('Backup saved', `Saved ${payload.summary} to:\n${file.uri}`);
      }
    } catch (e) {
      Alert.alert('Backup failed', e instanceof Error ? e.message : 'Could not create the backup file.');
    } finally {
      setBusy(false);
    }
  };

  // "Save to device" — Android only (SAF picker), same as CsvExportModal's handleDownload.
  const handleBackupDownload = async () => {
    if (userIdRef.current == null || busy) return;
    setBusy(true);
    setDownloadError(false);
    try {
      const payload = await buildBackupPayload();
      if (!payload) return;
      const perm = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!perm.granted) return;
      const date = new Date().toISOString().slice(0, 10);
      const fileUri = await StorageAccessFramework.createFileAsync(perm.directoryUri, `disc-tracker-backup-${date}.json`, 'application/json');
      await StorageAccessFramework.writeAsStringAsync(fileUri, payload.json);
      toast(`Backup saved — ${payload.summary}`);
    } catch {
      setDownloadError(true);
    } finally {
      setBusy(false);
    }
  };

  // Restore replaces ALL local data from a backup file (confirmed first). This is the move-to-a-new-
  // device path — it's a full replace, not a merge, so the imported state is exactly the backup.
  const handleRestore = async () => {
    const uid = userIdRef.current;
    if (uid == null || busy) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      const text = await new File(res.assets[0].uri).text();
      const backup = parseBackup(text);
      Alert.alert(
        'Restore from backup?',
        `This replaces everything on this device with the backup (${backupSummary(backup)}). Your current data will be overwritten.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: async () => {
              setBusy(true);
              try {
                await saveDiscs(uid, backup.discs.map((d, i) => ({ ...d, id: d.id ?? 100 + i })));
                await setMeta(uid, {
                  sortMode: backup.meta.sortMode,
                  arcView: backup.meta.arcView,
                  skill: backup.meta.skill as SkillPreset,
                  throwStyle: backup.meta.throwStyle as ThrowStyle,
                  suggestMode: backup.meta.suggestMode as SuggestMode,
                  msRefEnabled: backup.meta.msRefEnabled,
                  fieldShowAll: backup.meta.fieldShowAll,
                });
                await replaceRounds(uid, backup.rounds);
                await replaceCustomDiscs(uid, backup.customDiscs);
                await replaceDemotions(uid, backup.suggestDemotions);
                await replaceLearningState(uid, backup.suggestLearning);
                setDiscs(await getDiscs(uid));
                toast(`Restored ${backupSummary(backup)}`);
              } catch (e) {
                Alert.alert('Restore failed', e instanceof Error ? e.message : 'Could not restore the backup.');
              } finally {
                setBusy(false);
              }
            },
          },
        ]
      );
    } catch (e) {
      Alert.alert('Restore failed', e instanceof Error ? e.message : 'Could not read that file.');
    }
  };

  const confirmDeleteAll = () => {
    if (!discs.length) return;
    Alert.alert(
      'Delete all discs?',
      `This permanently removes all ${discs.length} disc${discs.length === 1 ? '' : 's'}. Export a backup first if you want to keep them. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete all',
          style: 'destructive',
          onPress: async () => {
            const uid = userIdRef.current;
            if (uid == null) return;
            const n = discs.length;
            setDiscs([]);
            toast(`All ${n} disc${n === 1 ? '' : 's'} deleted`);
            await saveDiscs(uid, []);
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const version = Constants.expoConfig?.version ?? '0.1.0';

  return (
    <ScrollView ref={scrollRef} style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings</Text>

      {/* Default throw view */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Default throw view</Text>
        <Text style={styles.sectionHint}>The hand/throw the Flight Shaper starts on.</Text>
        <SegmentedControl
          style={styles.prefSegment}
          value={arcView}
          onChange={changeArcView}
          options={ARC_VIEWS.map((v) => ({ key: v, label: v }))}
          accessibilityLabel="Default throw view"
        />
      </View>

      {/* Skill level — drives Disc Suggest ranking (B1). Caps recommended speed + nudges
          understable/overstable targets. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Skill level</Text>
        <Text style={styles.sectionHint}>Tunes Disc Suggest — caps recommended speed and shifts stability to match your arm.</Text>
        <SegmentedControl
          style={styles.prefSegment}
          testIDPrefix="settings-skill"
          value={skill}
          onChange={changeSkill}
          options={SKILLS.map((s) => ({ key: s.id, label: s.label }))}
          accessibilityLabel="Skill level"
        />
      </View>

      {/* Throw style — a modifier on top of whichever Disc Suggest scenario is active, not a
          scenario of its own. Forehand nudges targets toward overstable across every scenario
          (turnovers, hyzer flips, flex shots, power hyzers), instead of relying on one generic
          "Forehand" scenario card to stand in for all of them. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Throw style</Text>
        <Text style={styles.sectionHint}>Also tunes Disc Suggest — forehand nudges every scenario toward overstable, since forehand power overpowers turn.</Text>
        <SegmentedControl
          style={styles.prefSegment}
          testIDPrefix="settings-throw-style"
          value={throwStyle}
          onChange={changeThrowStyle}
          options={THROW_STYLES.map((t) => ({ key: t.id, label: t.label }))}
          accessibilityLabel="Throw style"
        />
      </View>

      {/* Field view scope — B2. Off by default: Field view plots today's bag (few discs, legible).
          On: it plots the whole filtered set instead, but only while it stays small enough to read. */}
      <View style={styles.section}>
        <View style={styles.row}>
          <View style={styles.msTextCol}>
            <Text style={styles.sectionLabel}>Field view</Text>
            <Text style={styles.sectionHint}>
              Plot all filtered discs, not just today&apos;s bag — kept on only while the set is small enough to stay readable.
            </Text>
          </View>
          <Switch
            value={fieldShowAll}
            onValueChange={changeFieldShowAll}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor="#fff"
            accessibilityLabel="Show all discs in Field view"
          />
        </View>
        <View style={styles.divider} />
        <Text style={styles.sectionHint}>
          {fieldShowAll
            ? "On — Field view draws your whole filtered set when it's 25 discs or fewer, otherwise today's bag."
            : "Off — Field view draws only the discs in today's bag."}
        </Text>
      </View>

      {/* Marshall Street reference images — R4. Opt-in, off by default: the only feature that
          touches the network, and only when this is on and you open a disc in RHBH view. */}
      <View style={styles.section}>
        <View style={styles.row}>
          <View style={styles.msTextCol}>
            <Text style={styles.sectionLabel}>Reference images</Text>
            <Text style={styles.sectionHint}>
              Show Marshall Street&apos;s real measured flight-path image on a disc&apos;s detail view (RHBH only).
            </Text>
          </View>
          <Switch
            value={msRefEnabled}
            onValueChange={changeMsRef}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor="#fff"
            accessibilityLabel="Marshall Street reference images"
          />
        </View>
        <View style={styles.divider} />
        <Text style={styles.sectionHint}>
          {msRefEnabled
            ? 'When you open a disc, the app fetches its image once from discit-api.fly.dev, then caches it. Turn off to stop all image requests.'
            : 'Off — no image requests are made. Turn on to fetch images from discit-api.fly.dev on demand.'}
        </Text>
      </View>

      {/* Backup & restore (B4) — the full-device move path (replaces the old VPS-sync idea).
          The note below is deliberate: this is the FOSS answer to cloud sync / accounts, and the
          card has to say so or it reads like a redundant second CSV export. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Backup & restore</Text>
        <Text style={styles.sectionHint}>
          A full snapshot of the whole app in one file — every disc (with color, order and
          today&apos;s-bag flags), your settings, and all your scorecards. Restore it on any phone to pick
          up exactly where you left off.
        </Text>
        <View style={styles.noteBox}>
          <Text style={styles.noteText}>
            This is the free-software alternative to cloud sync — no account, no server, nothing leaves your
            phone until you send the file yourself. Unlike CSV (which only carries the disc list), this
            backup moves your entire app.
          </Text>
        </View>
        {downloadError && <Text style={styles.errorText}>Couldn't save the file — try again.</Text>}
        {/* On Android the primary action writes straight to a folder you pick (SAF). It used to
            be the share sheet, which was the wrong default: a backup's whole lifecycle is
            save-then-restore, and Android's share sheet only lists apps that registered an
            intent filter for application/json — Files isn't one of them, so "share to Files"
            (an iOS idiom) simply isn't reachable that way. Sharing stays available below for
            the genuine send-it-elsewhere case. iOS has no SAF, so share remains primary there. */}
        <GradientButton
          style={styles.actionBtn}
          onPress={Platform.OS === 'android' ? handleBackupDownload : handleBackupShare}
          disabled={busy}
          accessibilityLabel={
            Platform.OS === 'android' ? 'Back up everything to a folder on this device' : 'Back up everything'
          }
        >
          {busy ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.actionBtnText}>Back up everything</Text>
          )}
        </GradientButton>
        {Platform.OS === 'android' && (
          <Pressable
            style={[styles.actionBtnGhost, busy && styles.actionBtnDisabled]}
            onPress={handleBackupShare}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Send a copy of the backup to another app"
          >
            <Text style={styles.actionBtnGhostText}>Send a copy…</Text>
          </Pressable>
        )}
        <Pressable
          style={[styles.actionBtnGhost, busy && styles.actionBtnDisabled]}
          onPress={handleRestore}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Restore from a backup file"
        >
          <Text style={styles.actionBtnGhostText}>Restore from backup</Text>
        </Pressable>
      </View>

      {/* Data — CSV disc-list interop (spreadsheets / other apps) + delete-all. */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Data</Text>
        <Text style={styles.sectionHint}>{discs.length} disc{discs.length === 1 ? '' : 's'} stored on this device.</Text>
        <Pressable testID="settings-data-audit" style={styles.row} onPress={() => setAuditOpen(true)} accessibilityRole="button" accessibilityLabel="Data audit">
          <Text style={styles.rowText}>Data audit</Text>
          <Text style={styles.rowValue}>
            {incompleteCount === 0 ? 'All complete' : `${incompleteCount} disc${incompleteCount === 1 ? '' : 's'}`}
          </Text>
        </Pressable>
        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={() => setExportOpen(true)} accessibilityRole="button" accessibilityLabel="Export discs to CSV">
          <Text style={styles.rowText}>Export discs (CSV)</Text>
          <Icon name="chevron-right" color={colors.muted} size={18} />
        </Pressable>
        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={() => setImportOpen(true)} accessibilityRole="button" accessibilityLabel="Import discs from CSV">
          <Text style={styles.rowText}>Import discs (CSV)</Text>
          <Icon name="chevron-right" color={colors.muted} size={18} />
        </Pressable>
        <View style={styles.divider} />
        <Pressable
          style={styles.row}
          onPress={confirmDeleteAll}
          disabled={discs.length === 0}
          accessibilityRole="button"
          accessibilityLabel="Delete all discs"
        >
          <Text style={[styles.rowText, styles.danger, discs.length === 0 && styles.rowDisabled]}>Delete all discs</Text>
        </Pressable>
      </View>

      {/* Disc catalog — catalog-v2-scope.md. Bundled fallback always works offline; every other
          source is an explicit, user-initiated switch/download/import, never automatic. Whichever
          source isn't active stays cached on disk (if it's ever been fetched) so switching back
          doesn't require re-downloading. */}
      <View style={styles.section} onLayout={(event) => { catalogY.current = event.nativeEvent.layout.y; jumpToCatalog(); }}>
        <Text style={styles.sectionLabel}>Disc catalog</Text>
        <Text style={styles.sectionHint}>{getCatalog().length === 0 ? 'No catalog loaded — download Try Discs or import your own to search and autofill discs.' : `${getCatalog().length} discs in the active catalog.`} Switch sources anytime — nothing downloads until you ask.</Text>

        {/* Radio list, not action rows (UX_AUDIT.md F2, app/plan/docs/ui-audit-plan.md Tier 1
            #4): the row itself is a single-choice selector — tapping it only switches to a
            source that's already available. Downloading/importing a source for the first time
            is a separate, explicit trailing button so a tap never silently triggers a network
            fetch as a side effect of "selecting" something. */}
        <View style={styles.divider} />
        <View style={styles.row}>
          <Pressable
            testID="settings-catalog-bundled"
            style={styles.catalogSelectArea}
            onPress={() => handleSwitchSource('bundled')}
            hitSlop={8}
            accessibilityRole="radio"
            accessibilityState={{ selected: catalogSourceState === 'bundled' }}
            accessibilityLabel="Use no catalog"
          >
            <View style={[styles.radio, catalogSourceState === 'bundled' && styles.radioSelected]}>
              {catalogSourceState === 'bundled' && <View style={styles.radioDot} />}
            </View>
            <View style={styles.msTextCol}>
              <Text style={styles.rowText}>None</Text>
              <Text style={styles.sectionHint}>No catalog — only discs you add yourself. The app ships without a disc list.</Text>
            </View>
          </Pressable>
        </View>

        <View style={styles.divider} />
        <View style={styles.row}>
          <Pressable
            testID="settings-catalog-trydiscs"
            style={styles.catalogSelectArea}
            onPress={() => handleSwitchSource('trydiscs')}
            disabled={!trydiscsSlot || catalogChecking}
            hitSlop={8}
            accessibilityRole="radio"
            accessibilityState={{ selected: catalogSourceState === 'trydiscs', disabled: !trydiscsSlot }}
            accessibilityLabel="Use the Try Discs catalog"
          >
            <View style={[
              styles.radio,
              catalogSourceState === 'trydiscs' && styles.radioSelected,
              !trydiscsSlot && styles.radioUnavailable,
            ]}>
              {catalogSourceState === 'trydiscs' && <View style={styles.radioDot} />}
            </View>
            <View style={styles.msTextCol}>
              <Text style={styles.rowText}>Try Discs</Text>
              <Text style={styles.sectionHint}>
                {trydiscsSlot ? `Downloaded — ${trydiscsSlot.recordCount} discs.` : 'A larger third-party catalog.'}
              </Text>
              <Text style={styles.sectionHint}>
                Try Discs lists 2,147 molds; 273 without complete flight numbers are left out so every
                disc here works fully in Flight Shaper and Disc Suggest.
              </Text>
            </View>
          </Pressable>
          {!trydiscsSlot && (
            <Pressable
              testID="settings-catalog-trydiscs-download"
              style={styles.catalogActionBtn}
              onPress={handleTryDiscsTap}
              disabled={catalogChecking}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Download the Try Discs catalog"
            >
              <Text style={[styles.catalogActionText, catalogChecking && styles.rowDisabled]}>
                {catalogChecking ? 'Checking…' : 'Download'}
              </Text>
            </Pressable>
          )}
        </View>
        {catalogSourceState === 'trydiscs' && (
          <Pressable
            testID="settings-catalog-check-updates"
            style={styles.row}
            onPress={handleTryDiscsTap}
            disabled={catalogChecking}
            accessibilityRole="button"
            accessibilityLabel="Check Try Discs for updates"
          >
            <Text style={[styles.rowTextSub, catalogChecking && styles.rowDisabled]}>
              {catalogChecking ? 'Checking…' : 'Check for updates'}
            </Text>
          </Pressable>
        )}

        <View style={styles.divider} />
        <View style={styles.row}>
          <Pressable
            testID="settings-catalog-custom"
            style={styles.catalogSelectArea}
            onPress={() => handleSwitchSource('custom')}
            disabled={!customSlot}
            hitSlop={8}
            accessibilityRole="radio"
            accessibilityState={{ selected: catalogSourceState === 'custom', disabled: !customSlot }}
            accessibilityLabel="Use a custom catalog"
          >
            <View style={[
              styles.radio,
              catalogSourceState === 'custom' && styles.radioSelected,
              !customSlot && styles.radioUnavailable,
            ]}>
              {catalogSourceState === 'custom' && <View style={styles.radioDot} />}
            </View>
            <View style={styles.msTextCol}>
              <Text style={styles.rowText}>Custom</Text>
              <Text style={styles.sectionHint}>
                {customSlot ? `${customSlot.label} — ${customSlot.recordCount} discs.` : 'Import your own catalog file or a self-hosted URL.'}
              </Text>
            </View>
          </Pressable>
          {!customSlot && (
            <Pressable
              testID="settings-catalog-custom-import"
              style={styles.catalogActionBtn}
              onPress={() => setCustomImportOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Import a custom catalog"
            >
              <Text style={styles.catalogActionText}>Import</Text>
            </Pressable>
          )}
        </View>
        {customSlot && catalogSourceState !== 'custom' && (
          <Pressable
            testID="settings-catalog-custom-reimport"
            style={styles.row}
            onPress={() => setCustomImportOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Import a different custom catalog"
          >
            <Text style={styles.rowTextSub}>Import a different file/URL</Text>
          </Pressable>
        )}
      </View>

      <CustomCatalogModal visible={customImportOpen} onCancel={() => setCustomImportOpen(false)} onImported={handleCustomImported} />

      {/* About */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>About</Text>
        <Pressable
          testID="settings-tutorial"
          style={styles.row}
          onPress={() => router.push('/tutorial')}
          accessibilityRole="button"
          accessibilityLabel="How to use Disc Tracker"
        >
          <Text style={[styles.rowText, styles.link]}>How to use Disc Tracker</Text>
          <Icon name="chevron-right" color={colors.accent} size={18} />
        </Pressable>
        <View style={styles.divider} />
        <View style={styles.aboutRow}>
          <Text style={styles.rowText}>Version</Text>
          <Text style={styles.rowValue}>{version}</Text>
        </View>
        <View style={styles.divider} />
        <Text style={styles.aboutBlurb}>
          Local-only. Your discs live on this device — no accounts, no cloud, no tracking, no ads.
        </Text>
        <View style={styles.divider} />
        <View style={styles.aboutRow}>
          <Text style={styles.rowText}>License</Text>
          <Text style={styles.rowValue}>GPLv3</Text>
        </View>
        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={() => Linking.openURL(SOURCE_URL)} accessibilityRole="link" accessibilityLabel="Open source code on GitHub">
          <Text style={[styles.rowText, styles.link]}>Source code</Text>
          <Text style={[styles.rowChevron, styles.link]}>↗</Text>
        </Pressable>
        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link" accessibilityLabel="Open privacy policy">
          <Text style={[styles.rowText, styles.link]}>Privacy policy</Text>
          <Text style={[styles.rowChevron, styles.link]}>↗</Text>
        </Pressable>
      </View>

      {/* Credits */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Credits</Text>
        <Text style={styles.aboutBlurb}>
          The Physics sim in Flight Shaper is a port of shotshaper, a rigid-body disc-flight
          simulator by Knut Erik Teigen Giljarhus, used under the GPLv3.
        </Text>
        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={() => Linking.openURL(SHOTSHAPER_URL)} accessibilityRole="link" accessibilityLabel="Open shotshaper on GitHub">
          <Text style={[styles.rowText, styles.link]}>shotshaper</Text>
          <Text style={[styles.rowChevron, styles.link]}>↗</Text>
        </Pressable>
        {isTryDiscsAttributed && (
          <>
            <View style={styles.divider} />
            <Pressable style={styles.row} onPress={() => Linking.openURL(TRYDISCS_URL)} accessibilityRole="link" accessibilityLabel="Open Try Discs">
              <Text style={[styles.rowText, styles.link]}>Disc data by Try Discs</Text>
              <Text style={[styles.rowChevron, styles.link]}>↗</Text>
            </Pressable>
          </>
        )}
      </View>

      <CsvExportModal visible={exportOpen} discs={discs} onCancel={() => setExportOpen(false)} />
      <CsvImportModal visible={importOpen} existingDiscs={discs} onCancel={() => setImportOpen(false)} onImport={handleImport} />
      {userIdRef.current != null && (
        <DataAuditModal
          visible={auditOpen}
          discs={discs}
          userId={userIdRef.current}
          onClose={() => setAuditOpen(false)}
          onFieldSaved={handleAuditFieldSaved}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 14, paddingTop: 56, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', marginBottom: 2 },
  // UX_AUDIT.md F1: was `card` — a bordered, filled, rounded box per section, which gave
  // Backup & Restore exactly as much visual weight as Default Throw View. Now a flat list:
  // a hairline rule separates sections, and the accent header carries the hierarchy.
  section: { paddingVertical: 16, borderTopWidth: 1, borderTopColor: colors.border },
  // UX_AUDIT.md F6: 11px all-caps muted was the least readable text on the screen and made
  // every section shout equally. 14sp sentence-case accent reads as a heading instead.
  sectionLabel: { fontSize: 14, fontWeight: '700', color: colors.accent },
  sectionHint: { color: colors.muted, fontSize: 12, marginTop: 4 },
  prefSegment: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  catalogSelectArea: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', paddingRight: 8 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    marginRight: 12,
  },
  radioSelected: { borderColor: colors.accent },
  radioUnavailable: { borderColor: colors.border },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  catalogActionBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: colors.accent },
  catalogActionText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  msTextCol: { flex: 1, paddingRight: 12 },
  rowText: { color: colors.text, fontSize: 15 },
  rowTextSub: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  rowValue: { color: colors.muted, fontSize: 15 },
  rowChevron: { color: colors.muted, fontSize: 20 },
  rowDisabled: { color: colors.muted, opacity: 0.6 },
  danger: { color: colors.danger },
  link: { color: colors.accent },
  divider: { height: 1, backgroundColor: colors.border },
  noteBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(145,94,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(145,94,255,0.25)',
  },
  noteText: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  errorText: { color: colors.danger, fontSize: 12, marginTop: 10 },
  actionBtn: {
    marginTop: 14,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  actionBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  actionBtnGhost: {
    marginTop: 10,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionBtnGhostText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  actionBtnDisabled: { opacity: 0.5 },
  aboutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  aboutBlurb: { color: colors.muted, fontSize: 13, lineHeight: 19, paddingVertical: 12 },
});
