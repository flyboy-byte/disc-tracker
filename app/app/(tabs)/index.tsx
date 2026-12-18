// Bag screen — PORT_PLAN.md Phase 4. Ported from templates/index.html's render()/
// openAdd()/openEdit()/saveDisc()/deleteDisc()/setFilter()/setSort()/startDrag()+endDrag().
// CSV export/import (Phase 7) is wired in via CsvExportModal/CsvImportModal below.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { FlatList } from 'react-native-gesture-handler';
import { router, useFocusEffect } from 'expo-router';
import ArcDetailModal from '../../src/components/ArcDetailModal';
import BagReportModal from '../../src/components/BagReportModal';
import CsvExportModal from '../../src/components/CsvExportModal';
import CsvImportModal from '../../src/components/CsvImportModal';
import DiscCard from '../../src/components/DiscCard';
import DiscFormModal from '../../src/components/DiscFormModal';
import DiscLibraryModal from '../../src/components/DiscLibraryModal';
import FieldView from '../../src/components/FieldView';
import FilterPillRow from '../../src/components/FilterPill';
import GradientButton from '../../src/components/GradientButton';
import Icon from '../../src/components/Icon';
import SegmentedControl from '../../src/components/SegmentedControl';
import EmptyStateIcon from '../../src/components/EmptyStateIcon';
import { useToast } from '../../src/components/Toast';
import { colors, tints } from '../../src/theme';
import {
  getDiscs,
  getMeta,
  getOrCreateDefaultUser,
  saveDiscs,
  setMeta,
  setDiscInBag,
  clearTodaysBag,
  deleteDisc,
  insertDisc,
  updateDisc,
  reorderDiscs,
  getCustomDiscs,
  addCustomDisc,
  deleteCustomDisc,
} from '../../src/db/db';
import { discType, stab, STAB_META, type Disc, type DiscType, type Stability } from '../../src/utils/disc';
import type { LibraryDisc, CustomMasterDisc } from '../../src/utils/masterLibrary';

type StabFilter = 'all' | Stability;
type TypeFilterKey = 'all' | DiscType;
type SortMode = 'speed-desc' | 'speed-asc' | 'name' | 'mfr' | 'custom';
type ArcView = 'RHBH' | 'RHFH' | 'LHBH' | 'LHFH';

const STAB_PILLS: { key: StabFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'overstable', label: 'OS' },
  { key: 'stable', label: 'ST' },
  { key: 'understable', label: 'US' },
];
const TYPE_PILLS: { key: TypeFilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'putter', label: 'Putter' },
  { key: 'mid', label: 'Mid' },
  { key: 'fairway', label: 'Fairway' },
  { key: 'driver', label: 'Driver' },
];
const SORT_OPTIONS: { key: SortMode; label: string }[] = [
  { key: 'speed-desc', label: 'Speed ↓' },
  { key: 'speed-asc', label: 'Speed ↑' },
  { key: 'name', label: 'Name' },
  { key: 'mfr', label: 'Mfr' },
  { key: 'custom', label: 'Custom' },
];
const ARC_VIEWS: ArcView[] = ['RHBH', 'RHFH', 'LHBH', 'LHFH'];
// Stability legend for the arc/badge color language, mirroring index.html's toolbar legend.
const STAB_LEGEND: { label: string; color: string }[] = [
  { label: 'Overstable', color: STAB_META.overstable.color },
  { label: 'Stable', color: STAB_META.stable.color },
  { label: 'Understable', color: STAB_META.understable.color },
];

function blankDisc(): Disc {
  return { mfr: '', mold: '', plastic: '', weight: '', speed: 7, glide: 4, turn: 0, fade: 2, use: '', thr: 'RHBH', notes: '', color: '' };
}

export default function BagScreen() {
  const toast = useToast();
  const [userId, setUserId] = useState<number | null>(null);
  const [discs, setDiscs] = useState<Disc[]>([]);
  const [loading, setLoading] = useState(true);
  const [stabFilter, setStabFilter] = useState<StabFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilterKey>('all');
  const [sortMode, setSortMode] = useState<SortMode>('speed-desc');
  // Arc-view for the per-card flight thumbnails, mirroring the persisted default throw view
  // (set on Settings / Flight Shaper). Loaded on mount and re-read on focus since Settings
  // can change it while this screen stays mounted.
  const [arcView, setArcView] = useState<ArcView>('RHBH');
  // Marshall Street reference-image opt-in (Settings). Off by default; re-read on focus like
  // arcView since Settings can toggle it while this screen stays mounted.
  const [msRefEnabled, setMsRefEnabled] = useState(false);
  const [search, setSearch] = useState('');
  // B2 Bag/Collection IA split. 'today' = the discs you've marked in-bag (the primary view —
  // small, fast, Field-view-able: "what am I throwing today"); 'collection' = the full archive
  // (all discs, browse/manage/add). Component state, default 'today' each launch — a fresh
  // session should open on today's bag, not wherever you last left the archive.
  const [bagScope, setBagScope] = useState<'today' | 'collection'>('today');
  // B2 pagination: current page index for large collections (see PAGE_SIZE below).
  const [page, setPage] = useState(0);
  // 'list' = card list; 'field' = all arcs overlaid on one field (website's viewMode).
  const [viewMode, setViewMode] = useState<'list' | 'field'>('list');
  // B2: Field view scopes to today's-bag by default; the Settings toggle lets it draw the whole
  // (filtered) set instead, but only while small enough to stay legible. Persisted in user_meta.
  const [fieldShowAll, setFieldShowAll] = useState(false);
  // B-polish: stability/type/sort pills + arc-view + legend live behind a Filters expander so the
  // most-used screen opens on search + cards, not six stacked control rows. Collapsed by default.
  const [showFilters, setShowFilters] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const resumeForm = useRef(false);
  const flightFromForm = useRef(false);
  const bagWrites = useRef(new Set<number>());
  const revealDisc = useRef<number | null>(null);
  const listRef = useRef<FlatList<Disc>>(null);
  const [formIsNew, setFormIsNew] = useState(true);
  const [formInitial, setFormInitial] = useState<Disc>(blankDisc());
  // Bumped on every openAdd/openEdit/library-pick so DiscFormModal's `key` always
  // changes and remounts with fresh state — formIsNew alone isn't enough to key on,
  // since a blank add and a library-prefilled add are both formIsNew=true.
  const [formSession, setFormSession] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  // The user's personal custom disc library (custom_discs) — surfaced in the Autofill-from-library
  // search alongside the downloaded catalog, if any. Loaded with the bag; refreshed on focus (Settings restore).
  const [customDiscs, setCustomDiscs] = useState<CustomMasterDisc[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [detailDisc, setDetailDisc] = useState<Disc | null>(null);
  // B1 overflow sheet — every bag action that isn't "+ Add disc" or the Field view toggle.
  const [overflowOpen, setOverflowOpen] = useState(false);
  // Guards the focus refetch so it only runs after the initial mount load below (which the
  // Settings tab's import/reset can invalidate — same useFocusEffect pattern the plan flags).
  const didInitialLoad = useRef(false);

  useEffect(() => {
    (async () => {
      const uid = await getOrCreateDefaultUser();
      const [loadedDiscs, meta, custom] = await Promise.all([getDiscs(uid), getMeta(uid), getCustomDiscs(uid)]);
      setUserId(uid);
      setDiscs(loadedDiscs);
      setCustomDiscs(custom);
      setSortMode((meta.sortMode as SortMode) || 'speed-desc');
      setArcView((meta.arcView as ArcView) || 'RHBH');
      setMsRefEnabled(meta.msRefEnabled);
      setFieldShowAll(meta.fieldShowAll);
      didInitialLoad.current = true;
      setLoading(false);
    })();
  }, []);

  // Refetch the bag whenever the tab regains focus — the Settings tab can import discs or
  // delete them all, and this screen stays mounted, so a mount-only load would go stale.
  useFocusEffect(
    useCallback(() => {
      if (!didInitialLoad.current || userId == null) return;
      (async () => {
        const [d, meta, custom] = await Promise.all([getDiscs(userId), getMeta(userId), getCustomDiscs(userId)]);
        setDiscs(d);
        setCustomDiscs(custom);
        if (resumeForm.current) { resumeForm.current = false; setFormOpen(true); }
        setArcView((meta.arcView as ArcView) || 'RHBH');
        setMsRefEnabled(meta.msRefEnabled);
        setFieldShowAll(meta.fieldShowAll);
      })();
    }, [userId])
  );

  const persist = useCallback(
    async (next: Disc[]) => {
      if (userId == null) return;
      await saveDiscs(userId, next);
    },
    [userId]
  );

  const persistSortMode = useCallback(
    async (mode: SortMode) => {
      setSortMode(mode);
      if (userId != null) await setMeta(userId, { sortMode: mode });
    },
    [userId]
  );

  // Arc view is a single shared preference (also set on Settings / Flight Shaper) — persist to
  // meta so the change follows the disc everywhere, matching the website's global arcView.
  const changeArcView = useCallback(
    async (v: ArcView) => {
      setArcView(v);
      if (userId != null) await setMeta(userId, { arcView: v });
    },
    [userId]
  );

  const filteredSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = discs.filter((d) => {
      const matchS = stabFilter === 'all' || stab(d) === stabFilter;
      const matchT = typeFilter === 'all' || discType(d) === typeFilter;
      const matchQ = !q || (d.mfr + d.mold + (d.plastic ?? '') + (d.use ?? '') + (d.notes ?? '')).toLowerCase().includes(q);
      const matchScope = bagScope === 'collection' || d.inBag;
      return matchS && matchT && matchQ && matchScope;
    });
    if (sortMode === 'speed-desc') rows = [...rows].sort((a, b) => b.speed - a.speed);
    else if (sortMode === 'speed-asc') rows = [...rows].sort((a, b) => a.speed - b.speed);
    else if (sortMode === 'name') rows = [...rows].sort((a, b) => a.mold.localeCompare(b.mold));
    else if (sortMode === 'mfr') rows = [...rows].sort((a, b) => (a.mfr + a.mold).localeCompare(b.mfr + b.mold));
    // 'custom' — leave in array order
    return rows;
  }, [discs, stabFilter, typeFilter, search, sortMode, bagScope]);

  // B2: which discs the field overlay draws. Default = today's-bag only (the full library is
  // ~1200 SVG nodes in one <Svg> and visually unreadable — b2-spike.md). With the Settings opt-in
  // on, draw the whole filtered set, but only while it's small enough to stay legible.
  const FIELD_SMALL_MAX = 25;
  const fieldDiscs = useMemo(() => {
    if (fieldShowAll && filteredSorted.length <= FIELD_SMALL_MAX) return filteredSorted;
    return filteredSorted.filter((d) => d.inBag);
  }, [fieldShowAll, filteredSorted]);

  // B2 pagination: keep the whole-list drag experience for normal-sized collections (a bag fits
  // on one page → drag freely, like the website), but page big collections so only PAGE_SIZE cards
  // ever mount — the size-independent fix for the mount-bound scroll cliff (b2-spike.md). Cross-page
  // reordering is done with the per-card "Move to top" button instead of drag (drag can't cross pages).
  const PAGE_SIZE = 30;
  const paginated = filteredSorted.length > PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(filteredSorted.length / PAGE_SIZE));
  const clampedPage = Math.min(page, pageCount - 1);
  const pageItems = useMemo(
    () => (paginated ? filteredSorted.slice(clampedPage * PAGE_SIZE, (clampedPage + 1) * PAGE_SIZE) : filteredSorted),
    [paginated, filteredSorted, clampedPage]
  );

  // Any change to what's shown resets to the first page (a stale page index would show nothing).
  useEffect(() => {
    setPage(0);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [stabFilter, typeFilter, search, sortMode, bagScope]);

  useEffect(() => {
    const id = revealDisc.current;
    if (id == null) return;
    const index = filteredSorted.findIndex((d) => d.id === id);
    if (index < 0) return;
    revealDisc.current = null;
    setPage(Math.floor(index / PAGE_SIZE));
    const frame = requestAnimationFrame(() => {
      listRef.current?.scrollToIndex({ index: index % PAGE_SIZE, animated: false, viewPosition: 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [filteredSorted]);

  // Reordering (⤒/↑/↓ arrows on each card) replaces drag-reorder — on-device drag was unreliable
  // (long-press latency + cards visually stacking). Only makes sense on the full, unfiltered,
  // custom-sorted Collection: a filtered/scoped view is a subset, so a swap wouldn't map to real
  // array positions. Works with or without pagination (arrows cross page boundaries fine).
  const reorderable =
    bagScope === 'collection' && sortMode === 'custom' && stabFilter === 'all' && typeFilter === 'all' && !search.trim();

  const persistOrder = useCallback(
    async (reordered: Disc[]) => {
      if (userId == null) return;
      setDiscs(reordered);
      await reorderDiscs(userId, reordered.map((d) => d.id ?? 0));
    },
    [userId]
  );
  const moveToTop = useCallback(
    (id: number) => {
      const target = discs.find((d) => d.id === id);
      if (!target) return;
      setPage(0); // jump to the top so the move is visible
      persistOrder([target, ...discs.filter((d) => d.id !== id)]);
    },
    [discs, persistOrder]
  );
  const moveBy = useCallback(
    (id: number, delta: -1 | 1) => {
      const i = discs.findIndex((d) => d.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= discs.length) return;
      const next = [...discs];
      [next[i], next[j]] = [next[j], next[i]];
      persistOrder(next);
    },
    [discs, persistOrder]
  );
  const moveUp = useCallback((id: number) => moveBy(id, -1), [moveBy]);
  const moveDown = useCallback((id: number) => moveBy(id, 1), [moveBy]);

  const filtersActive = stabFilter !== 'all' || typeFilter !== 'all' || !!search.trim();
  const clearFilters = () => {
    setStabFilter('all');
    setTypeFilter('all');
    setSearch('');
  };

  // Switching scope: leaving Collection for Today's Bag drops out of any field/list interplay
  // cleanly; entering Collection exits field view (a 200-arc field is the whole cliff we scoped
  // away). Field view stays a Today's-Bag affordance.
  const changeScope = (scope: 'today' | 'collection') => {
    setBagScope(scope);
    if (scope === 'collection') setViewMode('list');
    setSelectedDiscs(null); // don't carry a selection across scopes (different visible set)
  };

  const openAdd = () => {
    setFormIsNew(true);
    setFormInitial({ ...blankDisc(), inBag: bagScope === 'today', thr: arcView });
    setFormSession((n) => n + 1);
    setFormOpen(true);
  };

  // Stable (only stable setters inside) so DiscCard's React.memo can skip unchanged cards.
  const openEdit = useCallback((d: Disc) => {
    setFormIsNew(false);
    setFormInitial(d);
    setFormSession((n) => n + 1);
    setFormOpen(true);
  }, []);

  const handleSave = async (saved: Disc, keepOpen: boolean) => {
    if (userId == null) throw new Error('Bag is not ready');
    if (formIsNew) {
      const nextId = (discs.reduce((max, d) => Math.max(max, d.id ?? 0), 0) || 100) + 1;
      const added = { ...saved, id: nextId, inBag: !!saved.inBag };
      await insertDisc(userId, added);
      revealDisc.current = added.id;
      setDiscs((prev) => [...prev, added]);
      // Reveal successful additions even when the old search or filters hid the new disc.
      clearFilters();
      setPage(0);
      setBagScope(added.inBag ? 'today' : 'collection');
      setViewMode('list');
      if (!keepOpen) { setFormOpen(false); toast(`${saved.mold} added`); }
    } else {
      const updated = { ...saved, inBag: discs.find((d) => d.id === saved.id)?.inBag ?? saved.inBag };
      await updateDisc(userId, updated);
      setDiscs((prev) => prev.map((d) => d.id === saved.id ? { ...updated, inBag: d.inBag } : d));
      setFormOpen(false);
      toast(`${saved.mold} updated`);
    }
  };

  const handleDelete = async (id: number) => {
    if (userId == null) return;
    const removed = discs.find((d) => d.id === id);
    setDiscs(discs.filter((d) => d.id !== id));
    setFormOpen(false);
    toast(`${removed?.mold ?? 'Disc'} removed`);
    await deleteDisc(userId, id); // single DELETE
  };

  const handleAddCustom = async (d: { mfr: string; name: string; speed: number; glide: number; turn: number; fade: number }) => {
    if (userId == null) throw new Error('no user');
    const created = await addCustomDisc(userId, d);
    setCustomDiscs((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    return created;
  };

  const handleDeleteCustom = async (id: number) => {
    if (userId == null) return;
    setCustomDiscs((prev) => prev.filter((d) => d.id !== id));
    await deleteCustomDisc(userId, id);
  };

  const handlePickFromLibrary = (m: LibraryDisc) => {
    setLibraryOpen(false);
    setFormIsNew(true);
    setFormInitial({
      mfr: m.mfr,
      mold: m.name,
      plastic: '',
      weight: '',
      speed: m.speed,
      glide: m.glide,
      turn: m.turn,
      fade: m.fade,
      use: '',
      thr: 'RHBH',
      notes: '',
      color: '',
      inBag: bagScope === 'today',
    });
    setFormSession((n) => n + 1);
    setFormOpen(true);
  };

  // Today's bag: flip a single disc's inBag flag and persist. Matches the website's
  // toggleBagged(). The card supplies nextInBag, so this reads no state → stable (useCallback)
  // + stale-safe (functional setDiscs), which lets DiscCard's React.memo hold during scroll.
  const toggleBag = useCallback(
    async (id: number, nextInBag: boolean) => {
      if (userId == null || bagWrites.current.has(id)) return;
      bagWrites.current.add(id);
      try {
        await setDiscInBag(userId, id, nextInBag);
        setDiscs((prev) => prev.map((d) => d.id === id ? { ...d, inBag: nextInBag } : d));
        if (!nextInBag) {
          toast('Removed from bag', { label: 'Undo', onPress: () => {
            if (bagWrites.current.has(id)) return;
            bagWrites.current.add(id);
            setDiscInBag(userId, id, true).then(() => {
              setDiscs((prev) => prev.map((d) => d.id === id ? { ...d, inBag: true } : d));
            }).catch(() => toast('Could not restore bag membership. Try again.'))
              .finally(() => bagWrites.current.delete(id));
          } });
        }
      } catch {
        toast('Could not change bag membership. Try again.');
      } finally {
        bagWrites.current.delete(id);
      }
    },
    [userId, toast]
  );

  // Multiselect (long-press a card to enter). Bulk-delete lives here — the discoverable answer to
  // "I deleted them all by hand". null = off; array (possibly empty) = selection mode on.
  const [selectedDiscs, setSelectedDiscs] = useState<number[] | null>(null);
  const selectingDiscs = selectedDiscs !== null;
  // Ref mirror so the (stable) card-press handler can branch toggle-vs-edit without landing in
  // renderCard's deps — keeps React.memo holding during normal scroll (selectedDiscs stays null).
  const selectingRef = useRef(false);
  selectingRef.current = selectingDiscs;

  const startDiscSelection = useCallback((d: Disc) => {
    if (d.id != null) setSelectedDiscs([d.id]);
  }, []);
  const toggleDiscSelect = useCallback((d: Disc) => {
    if (d.id == null) return;
    setSelectedDiscs((cur) => {
      if (cur == null) return [d.id!];
      return cur.includes(d.id!) ? cur.filter((x) => x !== d.id) : [...cur, d.id!];
    });
  }, []);
  const exitDiscSelection = useCallback(() => setSelectedDiscs(null), []);
  const onCardPress = useCallback(
    (d: Disc) => {
      if (selectingRef.current) toggleDiscSelect(d);
      else openEdit(d);
    },
    [toggleDiscSelect, openEdit]
  );

  const deleteSelectedDiscs = () => {
    if (userId == null || !selectedDiscs || selectedDiscs.length === 0) return;
    const ids = selectedDiscs;
    Alert.alert(
      `Delete ${ids.length} disc${ids.length === 1 ? '' : 's'}?`,
      'This permanently removes them from your collection.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDiscs(discs.filter((d) => d.id == null || !ids.includes(d.id)));
            exitDiscSelection();
            for (const id of ids) await deleteDisc(userId, id); // serialized single DELETEs
            toast(`${ids.length} disc${ids.length === 1 ? '' : 's'} deleted`);
          },
        },
      ]
    );
  };

  // Stable renderItem — all handlers stable, so memoized DiscCards only re-render when their own
  // disc, a handler identity, or their selection state actually changes.
  const firstId = reorderable ? discs[0]?.id : undefined;
  const lastId = reorderable ? discs[discs.length - 1]?.id : undefined;
  const renderCard = useCallback(
    ({ item }: { item: Disc }) => (
      <DiscCard
        disc={item}
        onPress={onCardPress}
        onToggleBag={toggleBag}
        onLongPress={startDiscSelection}
        selecting={selectingDiscs}
        checked={item.id != null && (selectedDiscs?.includes(item.id) ?? false)}
        onMoveToTop={reorderable ? moveToTop : undefined}
        onMoveUp={reorderable ? moveUp : undefined}
        onMoveDown={reorderable ? moveDown : undefined}
        canMoveUp={reorderable && item.id !== firstId}
        canMoveDown={reorderable && item.id !== lastId}
      />
    ),
    [onCardPress, toggleBag, startDiscSelection, selectingDiscs, selectedDiscs, reorderable, moveToTop, moveUp, moveDown, firstId, lastId]
  );

  const clearBag = () => {
    Alert.alert("Clear today's bag?", 'This unmarks every disc as in-bag. Your discs are not deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear bag',
        style: 'destructive',
        onPress: async () => {
          if (userId == null) return;
          setDiscs(discs.map((d) => (d.inBag ? { ...d, inBag: false } : d)));
          toast("Today's bag cleared");
          await clearTodaysBag(userId); // single UPDATE ... WHERE in_bag = 1
        },
      },
    ]);
  };

  // Same id-assignment scheme as handleSave's new-disc path — append-only, matches the
  // website's doImport() (assigns new ids, pushes onto the existing bag, never clears it).
  const handleImportDiscs = async (imported: Disc[]) => {
    let nextId = (discs.reduce((max, d) => Math.max(max, d.id ?? 0), 0) || 100) + 1;
    const withIds = imported.map((d) => ({ ...d, id: nextId++ }));
    const next = [...discs, ...withIds];
    setDiscs(next);
    setImportOpen(false);
    toast(`${withIds.length} disc${withIds.length === 1 ? '' : 's'} imported`);
    await persist(next);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const typeCounts: Record<TypeFilterKey, number> = { all: discs.length, putter: 0, mid: 0, fairway: 0, driver: 0 };
  discs.forEach((d) => typeCounts[discType(d)]++);
  const stabCounts: Record<StabFilter, number> = { all: discs.length, overstable: 0, stable: 0, understable: 0 };
  discs.forEach((d) => stabCounts[stab(d)]++);
  const bagCount = discs.filter((d) => d.inBag).length;
  const activeFilterCount = (stabFilter !== 'all' ? 1 : 0) + (typeFilter !== 'all' ? 1 : 0);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Bag</Text>
          <Text style={styles.substat}>
            {discs.length} disc{discs.length === 1 ? '' : 's'}
            {bagCount > 0 ? ` · ${bagCount} in bag` : ''}
          </Text>
        </View>
        <GradientButton testID="bag-add-disc" style={styles.addBtn} textStyle={styles.addBtnText} onPress={openAdd} label="+ Add disc" accessibilityLabel="Add a disc" />
        {/* UX_AUDIT.md B1: the actions row was one primary + up to five ghost buttons wrapping
            onto a second line. Everything except "+ Add disc" (and Field view, which is a view
            mode, not an action) moves in here. */}
        <Pressable
          testID="bag-overflow"
          style={styles.overflowBtn}
          onPress={() => setOverflowOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="More bag actions"
        >
          <Icon name="more-vertical" color={colors.accent} size={22} strokeWidth={2.4} />
        </Pressable>
      </View>

      {selectingDiscs && (
        <View style={styles.selBar}>
          <Pressable style={styles.selBarBtn} hitSlop={10} onPress={exitDiscSelection} accessibilityRole="button" accessibilityLabel="Cancel selection">
            <Text style={styles.selBarCancel}>Cancel</Text>
          </Pressable>
          <Text style={styles.selBarCount}>{selectedDiscs?.length ?? 0} selected</Text>
          <View style={styles.selBarActions}>
            <Pressable
              style={styles.selBarBtn}
              hitSlop={10}
              onPress={() => setSelectedDiscs(pageItems.map((d) => d.id).filter((id): id is number => id != null))}
              accessibilityRole="button"
              accessibilityLabel="Select all on this page"
            >
              <Text style={styles.selBarCancel}>All</Text>
            </Pressable>
            <Pressable
              style={styles.selBarBtn}
              hitSlop={10}
              disabled={(selectedDiscs?.length ?? 0) === 0}
              onPress={deleteSelectedDiscs}
              accessibilityRole="button"
              accessibilityLabel="Delete selected discs"
            >
              <Text style={[styles.selBarDelete, (selectedDiscs?.length ?? 0) === 0 && styles.selBarDisabled]}>Delete</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* B2 IA split: Today's Bag (in-bag subset — the primary view) vs. Collection (full archive). */}
      <SegmentedControl
        style={styles.scopeSegment}
        testIDPrefix="bag-scope"
        wrapLabels
        accessibilityLabel="Bag scope"
        value={bagScope}
        onChange={changeScope}
        options={[
          { key: 'today' as const, label: `Bag (${bagCount})` },
          { key: 'collection' as const, label: `All discs (${discs.length})` },
        ]}
      />

      <View style={styles.searchRow}>
        <TextInput
          testID="bag-search"
          style={[styles.search, { flex: 1 }]}
          value={search}
          onChangeText={setSearch}
          placeholder={bagScope === 'today' ? 'Search bag' : 'Search all discs'}
          accessibilityLabel={bagScope === 'today' ? 'Search bag' : 'Search all discs'}
          placeholderTextColor={colors.muted}
        />
        <Pressable style={styles.filterToggle} onPress={() => setShowFilters((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showFilters }} accessibilityLabel="Filters and sort">
          <Text style={styles.filterToggleText}>Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}</Text>
          <Icon name={showFilters ? 'chevron-up' : 'chevron-down'} color={colors.muted} size={18} />
        </Pressable>
      </View>
      {filtersActive && <Pressable style={styles.clearSearch} onPress={clearFilters} accessibilityRole="button"><Text style={styles.ghostBtnText}>Clear search & filters</Text></Pressable>}
      {showFilters && (
        <View style={styles.filterPanel}>
          <Text style={styles.filterGroupLabel}>STABILITY</Text>
          <FilterPillRow items={STAB_PILLS} active={stabFilter} counts={stabCounts} onPress={setStabFilter} />
          <Text style={styles.filterGroupLabel}>TYPE</Text>
          <FilterPillRow items={TYPE_PILLS} active={typeFilter} counts={typeCounts} onPress={setTypeFilter} />
          <Text style={styles.filterGroupLabel}>SORT</Text>
          {/* Single-select, so a SegmentedControl rather than the filter pills above it — the
              two rows above genuinely narrow a list, this one picks an order. Widest use of
              this control in the app at five segments. */}
          <SegmentedControl
            style={styles.sortSegment}
            value={sortMode}
            onChange={(m) => persistSortMode(m as SortMode)}
            options={SORT_OPTIONS}
            accessibilityLabel="Sort order"
          />
          <View style={styles.filterDivider} />
          <View style={styles.arcBar}>
            <View style={styles.legend}>
              {STAB_LEGEND.map((l) => (
                <View key={l.label} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: l.color }]} />
                  <Text style={styles.legendText}>{l.label}</Text>
                </View>
              ))}
            </View>
            {/* Was four 10sp pills needing hitSlop={11} to clear 44dp (UX_AUDIT.md A2/C1). */}
            <SegmentedControl
              value={arcView}
              onChange={changeArcView}
              options={ARC_VIEWS.map((v) => ({ key: v, label: v }))}
              accessibilityLabel="Arc view"
            />
          </View>
        </View>
      )}

      {bagScope === 'collection' && sortMode === 'custom' && (
        <Text style={styles.dragHint}>
          {reorderable ? 'use the arrow buttons on a card to reorder' : 'clear search/filters to reorder'}
        </Text>
      )}

      {filteredSorted.length === 0 ? (
        <View style={styles.emptyWrap}>
          {discs.length === 0 ? (
            // Truly empty bag — doubles as a first-run welcome (the app deliberately has no
            // separate welcome modal; see punch-list P2-4).
            <>
              <EmptyStateIcon name="bag" />
              <Text style={styles.emptyTitle}>Your bag is empty</Text>
              <Text style={styles.emptyBody}>
                Add a disc or import a CSV backup to get started. Everything stays on this device — no
                account, no cloud.
              </Text>
              <View style={styles.emptyActions}>
                <GradientButton style={styles.addBtn} textStyle={styles.addBtnText} onPress={openAdd} label="+ Add disc" accessibilityLabel="Add a disc" />
                <Pressable style={styles.ghostBtn} hitSlop={6} onPress={() => setImportOpen(true)} accessibilityRole="button" accessibilityLabel="Import discs from CSV">
                  <Text style={styles.ghostBtnText}>Import CSV</Text>
                </Pressable>
              </View>
            </>
          ) : bagScope === 'today' && !filtersActive ? (
            // Collection has discs but none are marked in-bag yet.
            <>
              <EmptyStateIcon name="bag" />
              <Text style={styles.emptyTitle}>Today&apos;s bag is empty</Text>
              <Text style={styles.emptyBody}>
                Choose from All discs and tap In bag. Removing a disc from your bag keeps it in your collection.
              </Text>
              <GradientButton
                style={styles.addBtn}
                textStyle={styles.addBtnText}
                onPress={() => changeScope('collection')}
                label="Choose from all discs"
                accessibilityLabel="Open the collection"
              />
            </>
          ) : (
            <>
              <Text style={styles.emptyTitle}>No discs match</Text>
              <Text style={styles.emptyBody}>Nothing fits your current filters or search.</Text>
              {filtersActive && (
                <Pressable style={styles.ghostBtn} hitSlop={6} onPress={clearFilters} accessibilityRole="button" accessibilityLabel="Clear filters and search">
                  <Text style={styles.ghostBtnText}>Clear filters</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      ) : viewMode === 'field' ? (
        <ScrollView contentContainerStyle={styles.listContent}>
          {fieldDiscs.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>Nothing to plot</Text>
              <Text style={styles.emptyBody}>
                {fieldShowAll
                  ? `Field view draws today's bag, or your whole filtered set when it's ${FIELD_SMALL_MAX} discs or fewer. Mark some discs as "in bag", or narrow your filters.`
                  : 'Field view shows the discs in today’s bag. Mark some discs as “in bag” to see them here.'}
              </Text>
            </View>
          ) : (
            <>
              <FieldView discs={fieldDiscs} arcView={arcView} onSelectDisc={setDetailDisc} />
              <Text style={styles.fieldScopeNote}>
                {fieldShowAll && filteredSorted.length <= FIELD_SMALL_MAX
                  ? `Showing all ${fieldDiscs.length} filtered ${fieldDiscs.length === 1 ? 'disc' : 'discs'}`
                  : `Showing today's bag (${fieldDiscs.length})`}
              </Text>
            </>
          )}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          onScrollToIndexFailed={({ index, averageItemLength }) => listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })}
          data={pageItems}
          keyExtractor={(d) => String(d.id)}
          contentContainerStyle={styles.listContent}
          renderItem={renderCard}
          // B2 scroll-perf tuning (b2-spike.md): render fewer cards per batch/window. With
          // pagination on, a page is only PAGE_SIZE cards so this rarely bites, but it keeps a
          // sub-PAGE_SIZE list (e.g. today's bag) smooth too.
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
          ListFooterComponent={
            paginated ? (
              <View style={styles.pager}>
                <Pressable
                  style={[styles.pagerBtn, clampedPage === 0 && styles.pagerBtnDisabled]}
                  onPress={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={clampedPage === 0}
                  accessibilityRole="button"
                  accessibilityLabel="Previous page"
                >
                  <Text style={[styles.pagerBtnText, clampedPage === 0 && styles.pagerBtnTextDisabled]}>‹ Prev</Text>
                </Pressable>
                <Text style={styles.pagerLabel}>
                  Page {clampedPage + 1} of {pageCount}
                </Text>
                <Pressable
                  style={[styles.pagerBtn, clampedPage >= pageCount - 1 && styles.pagerBtnDisabled]}
                  onPress={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  disabled={clampedPage >= pageCount - 1}
                  accessibilityRole="button"
                  accessibilityLabel="Next page"
                >
                  <Text style={[styles.pagerBtnText, clampedPage >= pageCount - 1 && styles.pagerBtnTextDisabled]}>Next ›</Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      )}

      <DiscFormModal
        key={formSession}
        visible={formOpen}
        isNew={formIsNew}
        initial={formInitial}
        onCancel={() => setFormOpen(false)}
        onSave={handleSave}
        onSetupCatalog={() => {
          resumeForm.current = true;
          setFormOpen(false);
          router.push({ pathname: '/(tabs)/settings', params: { section: 'catalog' } });
        }}
        onViewFlight={(d) => { flightFromForm.current = true; setFormOpen(false); setDetailDisc(d); }}
        onDelete={handleDelete}
        customDiscs={customDiscs}
        onAddCustom={handleAddCustom}
      />
      <ArcDetailModal
        disc={detailDisc}
        arcView={arcView}
        msRefEnabled={msRefEnabled}
        onClose={() => { setDetailDisc(null); if (flightFromForm.current) { flightFromForm.current = false; setFormOpen(true); } }}
        onEdit={() => {
          const d = detailDisc;
          setDetailDisc(null);
          if (flightFromForm.current) { flightFromForm.current = false; setFormOpen(true); }
          else if (d) openEdit(d);
        }}
      />
      <DiscLibraryModal
        visible={libraryOpen}
        customDiscs={customDiscs}
        onCancel={() => setLibraryOpen(false)}
        onPick={handlePickFromLibrary}
        onAddCustom={handleAddCustom}
        onDeleteCustom={handleDeleteCustom}
      />
      <CsvExportModal visible={exportOpen} discs={discs} onCancel={() => setExportOpen(false)} />
      <BagReportModal visible={reportOpen} discs={discs.filter((d) => d.inBag)} onCancel={() => setReportOpen(false)} />
      {/* B1 overflow sheet. Same transparent bottom-sheet vocabulary as every other modal in
          this app (CsvExportModal et al) rather than an anchored popover — this codebase has no
          popover precedent, and a sheet keeps the 44dp row targets for free. Each row just
          fires the handler the old ghost button did; nothing about the actions themselves
          changed. */}
      <Modal visible={overflowOpen} animationType="slide" transparent onRequestClose={() => setOverflowOpen(false)}>
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOverflowOpen(false)} accessibilityRole="button" accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Bag actions</Text>
            {bagScope === 'today' && <SheetRow label={viewMode === 'field' ? 'List view' : 'Field view'} onPress={() => { setOverflowOpen(false); setViewMode((v) => v === 'field' ? 'list' : 'field'); }} />}
            <SheetRow label="Select discs" onPress={() => { setOverflowOpen(false); setSelectedDiscs([]); }} />
            <SheetRow testID="bag-import" label="Import CSV" onPress={() => { setOverflowOpen(false); setImportOpen(true); }} />
            <SheetRow testID="bag-export" label="Export CSV" onPress={() => { setOverflowOpen(false); setExportOpen(true); }} />
            <SheetRow testID="bag-share-report" label="Share bag report" onPress={() => { setOverflowOpen(false); setReportOpen(true); }} />
            {customDiscs.length > 0 && (
              <SheetRow label={`My library (${customDiscs.length})`} onPress={() => { setOverflowOpen(false); setLibraryOpen(true); }} />
            )}
            {bagScope === 'today' && bagCount > 0 && (
              <>
                <View style={styles.sheetDivider} />
                <SheetRow label="Clear today's bag" danger onPress={() => { setOverflowOpen(false); clearBag(); }} />
              </>
            )}
          </View>
        </View>
      </Modal>

      <CsvImportModal visible={importOpen} existingDiscs={discs} onCancel={() => setImportOpen(false)} onImport={handleImportDiscs} />
    </View>
  );
}

function SheetRow({ label, onPress, danger, testID }: { label: string; onPress: () => void; danger?: boolean; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      style={styles.sheetRow}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[styles.sheetRowText, danger && styles.sheetRowDanger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingTop: 56, paddingHorizontal: 14 },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 },
  headerText: { flex: 1 },
  overflowBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tints.accentTint },
  selBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.cardHover },
  selBarBtn: { paddingVertical: 4, paddingHorizontal: 4 },
  selBarCount: { color: colors.text, fontSize: 14, fontWeight: '700', flex: 1, textAlign: 'center' },
  selBarActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  selBarCancel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  selBarDelete: { color: colors.danger, fontSize: 14, fontWeight: '700' },
  selBarDisabled: { opacity: 0.35 },
  title: { color: colors.text, fontSize: 26, fontWeight: '800' },
  substat: { color: colors.muted, fontSize: 12, marginTop: 2 },
  // Bag/Collection segmented control (B2)
  scopeSegment: { marginBottom: 10 },
  sortSegment: { marginBottom: 6 },
  search: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 48,
    color: colors.text,
    marginBottom: 8,
  },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  clearSearch: { minHeight: 48, justifyContent: 'center', marginBottom: 4 },
  // Filters expander
  filterRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  fieldViewBtn: { justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, marginBottom: 8 },
  fieldViewBtnActive: { borderColor: colors.accent, backgroundColor: tints.accentTint },
  fieldViewText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  fieldViewTextActive: { color: colors.accent },
  filterToggle: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
  },
  filterToggleText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  filterBadge: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  filterBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  filterPanel: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, marginBottom: 8 },
  filterGroupLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  filterDivider: { height: 1, backgroundColor: colors.border, marginVertical: 10 },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 28 },
  sheetTitle: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 4 },
  sheetRow: { minHeight: 48, justifyContent: 'center' },
  sheetRowText: { color: colors.text, fontSize: 16 },
  sheetRowDanger: { color: colors.danger },
  sheetDivider: { height: 1, backgroundColor: colors.border, marginVertical: 6 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  addBtn: { backgroundColor: colors.accent, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 8 },
  addBtnText: { color: '#fff', fontWeight: '700' },
  ghostBtn: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  ghostBtnText: { color: colors.muted, fontWeight: '600', fontSize: 13 },
  dragHint: { color: colors.muted, fontSize: 12, flexShrink: 1, marginBottom: 6 },
  // Was a wrapping row (legend | four small arc pills). Now that the arc-view control is a
  // full-width SegmentedControl it never shares a line anyway, and leaving them as flex
  // siblings squeezed the legend into an untidy 2-then-1 wrap. Explicit column instead: the
  // legend gets the full width (fits on one line) and the control sits beneath it.
  arcBar: { gap: 8, marginBottom: 8 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { color: colors.muted, fontSize: 11 },
  emptyWrap: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 56, gap: 10 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  emptyBody: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  fieldScopeNote: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 10 },
  // B2 pagination footer
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, paddingHorizontal: 4 },
  pagerBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  pagerBtnDisabled: { opacity: 0.4 },
  pagerBtnText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  pagerBtnTextDisabled: { color: colors.muted },
  pagerLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  listContent: { paddingBottom: 24 },
});
