// Compact owned-disc row. Flight details and advanced fields live in the editor.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon, { type IconName } from './Icon';
import { colors, tints } from '../theme';
import type { Disc } from '../utils/disc';

const HEX6 = /^#[0-9A-Fa-f]{6}$/;

interface Props {
  disc: Disc;
  // Callbacks receive the disc / new value so the parent can pass STABLE top-level handlers
  // (not per-item arrows). That's what lets React.memo below actually skip re-renders while
  // scrolling a large list — the B2 scroll-jank fix (b2-spike.md).
  onPress: (d: Disc) => void;
  onToggleBag?: (id: number, nextInBag: boolean) => void;
  // Reorder controls (custom sort, unfiltered Collection). Replaces drag-reorder, which was
  // unreliable on-device (long-press latency + cards stacking). ⤒ top / ↑ up / ↓ down, keyed by id;
  // canMoveUp/Down disable the arrows at the ends of the list.
  onMoveToTop?: (id: number) => void;
  onMoveUp?: (id: number) => void;
  onMoveDown?: (id: number) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  // Multiselect (long-press to enter). While `selecting`, the card tap toggles selection instead
  // of opening the editor, the inner bag/arc controls go inert, and a checkbox shows on the left.
  onLongPress?: (d: Disc) => void;
  selecting?: boolean;
  checked?: boolean;
}

function DiscCardBase({ disc: d, onPress, onToggleBag, onMoveToTop, onMoveUp, onMoveDown, canMoveUp, canMoveDown, onLongPress, selecting, checked }: Props) {
  const safeColor = d.color && HEX6.test(d.color) ? d.color : null;
  const meta = [d.mfr, d.plastic, d.weight].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, checked && styles.selected]}>
      <Pressable
        testID={`disc-card-${d.id ?? d.mold}`}
        style={styles.identity}
        onPress={() => onPress(d)}
        onLongPress={onLongPress ? () => onLongPress(d) : undefined}
        delayLongPress={300}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: !!checked } : undefined}
        accessibilityLabel={`${d.mold}${meta ? `, ${meta}` : ''}, speed ${d.speed}, glide ${d.glide}, turn ${d.turn}, fade ${d.fade}`}
      >
        {selecting
          ? <View style={[styles.checkbox, checked && styles.checkboxOn]}>{checked && <Icon name="check" color={colors.text} size={14} />}</View>
          : <View style={[styles.swatch, safeColor ? { backgroundColor: safeColor } : null]} />}
        <View style={styles.names}>
          <View style={styles.nameRow}>
            <Text style={styles.mold}>{d.mold}</Text>
            <Text style={styles.numbers}>{d.speed} / {d.glide} / {d.turn} / {d.fade}</Text>
          </View>
          {!!meta && <Text style={styles.meta}>{meta}</Text>}
        </View>
      </Pressable>
      {onToggleBag && d.id != null && !selecting && (
        <Pressable
          testID={`disc-card-toggle-bag-${d.id}`}
          style={[styles.bag, d.inBag && styles.bagOn]}
          onPress={() => onToggleBag(d.id!, !d.inBag)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!d.inBag }}
          accessibilityLabel={`${d.mold}, in bag`}
        >
          <View style={styles.membershipMark}>{d.inBag && <Icon name="check" color={colors.accent} size={16} />}</View>
          <Text style={[styles.bagText, d.inBag && styles.bagTextOn]}>In bag</Text>
        </Pressable>
      )}
      {onMoveToTop && d.id != null && !selecting && (
        <View style={styles.reorder}>
          <ReorderBtn icon="arrow-to-top" a11y={`Move ${d.mold} to top`} disabled={!canMoveUp} onPress={() => onMoveToTop(d.id!)} />
          <ReorderBtn icon="arrow-up" a11y={`Move ${d.mold} up`} disabled={!canMoveUp} onPress={() => onMoveUp?.(d.id!)} />
          <ReorderBtn icon="arrow-down" a11y={`Move ${d.mold} down`} disabled={!canMoveDown} onPress={() => onMoveDown?.(d.id!)} />
        </View>
      )}
    </View>
  );
}

export default React.memo(DiscCardBase);

function ReorderBtn({ icon, a11y, disabled, onPress }: { icon: IconName; a11y: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable style={[styles.reorderBtn, disabled && styles.disabled]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y}><Icon name={icon} color={colors.accent} size={18} /></Pressable>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', backgroundColor: colors.card, borderRadius: 10, marginBottom: 6, paddingRight: 8 },
  selected: { backgroundColor: colors.cardHover, borderWidth: 1, borderColor: colors.accent },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 140, minHeight: 64, paddingVertical: 8, paddingHorizontal: 10 },
  swatch: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: colors.muted },
  names: { flex: 1, gap: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  mold: { flexGrow: 1, flexShrink: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 11 },
  numbers: { color: colors.text, fontSize: 12, fontVariant: ['tabular-nums'] },
  membershipMark: { width: 18, height: 18, borderWidth: 1, borderColor: colors.muted, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  bag: { minHeight: 48, minWidth: 64, paddingHorizontal: 8, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 8, gap: 2 },
  bagOn: { backgroundColor: tints.accentTint },
  bagText: { color: colors.muted, fontSize: 11 },
  bagTextOn: { color: colors.accent, fontWeight: '600' },
  checkbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  reorder: { flexDirection: 'row', marginLeft: 'auto' },
  reorderBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
});
