// Rendering and playback only. Engines run in the parent; camera and animation never integrate physics.
import { Component, lazy, Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import { colors, tints } from '../theme';
import { sampleFlight, type Flight, type PathPoint } from '../flight/trajectory';
import type { PlaybackClock } from './FlightGpuScene';
const FlightGpuScene = lazy(() => Promise.resolve(import('./FlightGpuScene')));
import { boundCamera, DEFAULT_CAMERA, fitProjection, type Camera, type FlightView } from '../flight/projection';

export interface VisualFlight { key: string; label: string; color: string; flight: Flight }
interface Props { flights: VisualFlight[]; reference?: Flight; onEnable3D: () => void }
class RendererBoundary extends Component<{ children: React.ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const W = 360, H = 260;
const pathString = (points: PathPoint[]) => 'M ' + points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' L ');

function buildScene(flights: VisualFlight[], reference: Flight | undefined, view: FlightView, camera: Camera) {
  const all = [...flights.map((f) => f.flight), ...(reference ? [reference] : [])];
  const points: (PathPoint & { z?: number })[] = all.flatMap((f) => f.samples.map((p) => ({ x: p.x, y: p.y, z: 'z' in p ? p.z : undefined })));
  const forward = Math.max(1, ...points.map((p) => p.x));
  const lateral = Math.max(5, forward * 0.15, ...points.map((p) => Math.abs(p.y) * 1.1));
  const corners = [{ x: 0, y: -lateral, z: 0 }, { x: 0, y: lateral, z: 0 }, { x: forward, y: -lateral, z: 0 }, { x: forward, y: lateral, z: 0 }];
  const project = fitProjection([...points, ...corners], view, W, H, camera);
  const grid: string[] = [];
  for (let i = 0; i <= 5; i++) {
    grid.push(pathString([project({ x: forward * i / 5, y: -lateral, z: 0 }), project({ x: forward * i / 5, y: lateral, z: 0 })]));
    grid.push(pathString([project({ x: 0, y: -lateral + 2 * lateral * i / 5, z: 0 }), project({ x: forward, y: -lateral + 2 * lateral * i / 5, z: 0 })]));
  }
  return { project, grid, tee: project({ x: 0, y: 0, z: 0 }),
    reference: reference ? pathString(reference.samples.map(project)) : null,
    paths: flights.map((f) => ({ key: f.key, color: f.color, path: pathString(f.flight.samples.map(project)), end: project(f.flight.samples[f.flight.samples.length - 1]) })),
  };
}
type Scene = ReturnType<typeof buildScene>;
const StaticScene = memo(function StaticScene({ scene }: { scene: Scene }) {
  return <G>
    {scene.grid.map((d, i) => <Path key={i} d={d} stroke={colors.border} strokeWidth={0.7} fill="none" />)}
    {scene.reference && <Path d={scene.reference} stroke={colors.muted} strokeDasharray="2 5" strokeWidth={1.5} fill="none" />}
    {scene.paths.map((p, i) => <G key={p.key}>
      <Path d={p.path} fill="none" stroke={p.color} strokeWidth={2.7} strokeDasharray={i ? '7 5' : undefined} />
      <Circle cx={p.end.x} cy={p.end.y} r={3} fill={colors.bg} stroke={p.color} strokeWidth={1.5} />
    </G>)}
    <Circle cx={scene.tee.x} cy={scene.tee.y} r={3} fill={colors.text} />
    <SvgText x={scene.tee.x + 6} y={scene.tee.y + 13} fill={colors.muted} fontSize={10}>Tee</SvgText>
  </G>;
});

export default function FlightVisualizer({ flights, reference, onEnable3D }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const physical = flights.length > 0 && flights.every((f) => f.flight.kind === 'physical');
  const [view, setView] = useState<FlightView>('top');
  const [gpuFailed, setGpuFailed] = useState(false);
  const useGpu = physical && !gpuFailed;
  const clock = useRef<PlaybackClock>({ progress: 0, playing: false, durationS: 4, lastFrame: null });
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [trackWidth, setTrackWidth] = useState(1);
  const progressRef = useRef(0);
  const focused = useRef(true);
  const appActive = useRef(AppState.currentState === 'active');
  const previousPhysical = useRef(physical);
  const duration = physical ? Math.max(...flights.map((f) => f.flight.kind === 'physical' ? f.flight.durationS : 0)) : 4;
  const activeView = physical ? view : 'top';
  const scene = useMemo(() => useGpu ? null : buildScene(flights, reference, activeView, camera), [flights, reference, activeView, camera, useGpu]);
  const setPosition = useCallback((p: number) => { const clamped = Math.max(0, Math.min(1, p)); progressRef.current = clamped; clock.current.progress = clamped; setProgress(clamped); }, []);
  useEffect(() => { clock.current.playing = false; setPlaying(false); setPosition(0); }, [flights, setPosition]);
  useEffect(() => {
    if (physical && !previousPhysical.current) setView('3d');
    if (!physical) setView('top');
    previousPhysical.current = physical;
  }, [physical]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; clock.current.playing = false; setPlaying(false); };
  }, []));
  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => { appActive.current = state === 'active'; if (state !== 'active') { clock.current.playing = false; setPlaying(false); } });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduced) => { if (reduced) setPlaying(false); });
    return () => { app.remove(); motion.remove(); };
  }, []);
  useEffect(() => {
    clock.current.playing = playing && focused.current && appActive.current;
    clock.current.durationS = duration;
    clock.current.lastFrame = null;
    if (!playing || useGpu || !focused.current || !appActive.current) return;
    let frame = 0, last: number | null = null;
    const tick = (now: number) => {
      if (!focused.current || !appActive.current) return;
      const next = progressRef.current + (last == null ? 0 : (now - last) / (duration * 1000));
      last = now;
      setPosition(next);
      if (next >= 1) setPlaying(false); else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration, setPosition, useGpu]);

  const cameraStart = useRef(DEFAULT_CAMERA);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const pinchStart = useRef(0);
  const gestures = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => activeView === '3d',
    onStartShouldSetPanResponderCapture: () => activeView === '3d',
    onMoveShouldSetPanResponder: () => activeView === '3d',
    onPanResponderGrant: (e) => {
      cameraStart.current = cameraRef.current;
      const ts = e.nativeEvent.touches;
      pinchStart.current = ts.length > 1 ? Math.hypot(ts[0].pageX - ts[1].pageX, ts[0].pageY - ts[1].pageY) : 0;
    },
    onPanResponderMove: (e, g) => {
      const ts = e.nativeEvent.touches;
      if (ts.length > 1) {
        const distance = Math.hypot(ts[0].pageX - ts[1].pageX, ts[0].pageY - ts[1].pageY);
        if (!pinchStart.current) { pinchStart.current = distance; cameraStart.current = cameraRef.current; }
        else setCamera(boundCamera({ ...cameraStart.current, zoom: cameraStart.current.zoom * distance / pinchStart.current }));
      } else {
        setCamera(boundCamera({ ...cameraStart.current, yaw: cameraStart.current.yaw + g.dx * 0.008, elevation: cameraStart.current.elevation - g.dy * 0.005 }));
      }
    },
    onPanResponderTerminationRequest: () => false,
  }), [activeView]);
  const seek = (x: number) => { setPlaying(false); setPosition(x / trackWidth); };
  const controls = (expanded: boolean) => <>
    {physical ? <View style={styles.buttons}>
      {(['top', 'side', '3d'] as const).map((v) => <Action key={v} label={v === '3d' ? '3D' : v === 'top' ? 'Top' : 'Side'} selected={activeView === v} onPress={() => setView(v)} />)}
      <Action label="Reset view" onPress={() => setCamera(DEFAULT_CAMERA)} />
    </View> : <View style={styles.buttons}><Text style={[styles.hint, { flex: 1 }]}>Illustrative flight · estimated scale</Text><Action label="3D simulation preview" onPress={onEnable3D} /></View>}
    <View
      {...gestures.panHandlers}
      style={[styles.canvas, { height: expanded ? Math.max(200, height * 0.5) : Math.max(120, Math.min(170, height * 0.22)) }]}
      accessible accessibilityRole="image" accessibilityLabel={`${activeView} flight view for ${flights.map((f) => f.label).join(' and ')}${physical ? ', simulated height and time' : ', illustrative top view'}`}
    >
      {useGpu ? <RendererBoundary onError={() => { setPlaying(false); setGpuFailed(true); setView('top'); }}><Suspense fallback={<Text style={styles.hint}>Preparing 3D scene…</Text>}><FlightGpuScene flights={flights} view={activeView} camera={camera} clock={clock} playing={playing} progress={progress} onProgress={setPosition} onFinished={() => setPlaying(false)} onError={() => { setPlaying(false); setGpuFailed(true); setView('top'); }} /></Suspense></RendererBoundary> : <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        <StaticScene scene={scene!} />
        {flights.map((f, i) => {
          const point = sampleFlight(f.flight, progress, physical ? duration : undefined);
          const pos = scene!.project(point), shadow = scene!.project({ ...point, z: 0 });
          return <G key={f.key}>
            {physical && activeView !== 'top' && <>
              <Circle cx={shadow.x} cy={shadow.y} r={3} fill={colors.muted} />
              <Line x1={pos.x} y1={pos.y} x2={shadow.x} y2={shadow.y} stroke={f.color} strokeDasharray="2 4" strokeWidth={1} />
            </>}
            <Circle cx={pos.x} cy={pos.y} r={i ? 4 : 5} fill={f.color} stroke={colors.bg} strokeWidth={1.5} />
          </G>;
        })}
      </Svg>}
    </View>
    <View style={styles.buttons}>
      <Action label={playing ? 'Pause' : 'Play'} onPress={() => { if (!playing && progressRef.current >= 1) setPosition(0); setPlaying((v) => !v); }} />
      <Action label="Replay" onPress={() => { setPosition(0); setPlaying(true); }} />
      <Action label={expanded ? 'Close full screen' : 'Full screen'} onPress={() => setFullScreen(!expanded)} />
    <View
      testID="flight-scrubber" style={styles.scrubber}
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => seek(e.nativeEvent.locationX)} onResponderMove={(e) => seek(e.nativeEvent.locationX)}
      accessibilityRole="adjustable" accessibilityLabel={physical ? 'Simulation playback' : 'Flight progress'}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
      accessibilityActions={[{ name: 'increment', label: 'Advance flight' }, { name: 'decrement', label: 'Rewind flight' }]}
      onAccessibilityAction={(e) => { setPlaying(false); setPosition(progressRef.current + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05)); }}
    >
      <View pointerEvents="none" style={styles.track}><View style={[styles.fill, { width: `${progress * 100}%` }]} /></View>
      <View pointerEvents="none" style={[styles.thumb, { left: `${progress * 100}%` }]} />
    </View>
    </View>
    <Text style={styles.hint}>{physical ? `Simulated time ${(progress * duration).toFixed(1)} / ${duration.toFixed(1)} s` : `Flight progress ${Math.round(progress * 100)}%`}</Text>
    {flights.map((f, i) => {
      const data = f.flight;
      return <Text key={f.key} style={styles.legend}>
        <Text style={{ color: f.color }}>{i ? '┄' : '━'} {f.label}</Text>{' · '}
        {data.kind === 'illustrative' ? `~${Math.round(data.estimatedCarryM / 0.3048)} ft estimated` : `${data.samples[data.samples.length - 1].x.toFixed(0)}m downrange · ${Math.max(...data.samples.map((p) => p.z)).toFixed(0)}m peak · simulated`}
      </Text>;
    })}
    {!!reference && <Text style={styles.hint}>Dotted line: neutral release</Text>}
    {physical && <Text style={styles.hint}>Experimental · driver archetype approximation</Text>}
    {gpuFailed && <Text style={styles.hint}>GPU graphics could not start; the projected view is available.</Text>}
    {expanded && physical && <Text style={styles.hint}>Disc marker enlarged; orientation illustrative</Text>}
    {physical && activeView === '3d' && <Text style={styles.hint}>Drag to rotate · pinch to zoom</Text>}
  </>;
  return <View>
    {!fullScreen ? controls(false) : <Action label="Return to full screen" onPress={() => setFullScreen(true)} />}
    <Modal visible={fullScreen} animationType="slide" onRequestClose={() => setFullScreen(false)}>
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 16 }}>
        {fullScreen && controls(true)}
      </ScrollView>
    </Modal>
  </View>;
}

function Action({ label, onPress, selected }: { label: string; onPress: () => void; selected?: boolean }) {
  return <Pressable style={[styles.action, selected && styles.selected]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected == null ? undefined : { selected }}><Text style={[styles.actionText, selected && { color: colors.accent }]}>{label}</Text></Pressable>;
}
const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.bg, borderRadius: 10, overflow: 'hidden', marginVertical: 4 },
  buttons: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  action: { minHeight: 48, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center', borderRadius: 8 },
  selected: { backgroundColor: tints.accentTint },
  actionText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 11, marginVertical: 3 },
  legend: { color: colors.muted, fontSize: 12, marginTop: 4 },
  scrubber: { height: 48, flex: 1, minWidth: 90, justifyContent: 'center', marginHorizontal: 10 },
  track: { height: 4, backgroundColor: colors.border, overflow: 'hidden', borderRadius: 2 },
  fill: { height: 4, backgroundColor: colors.accent },
  thumb: { position: 'absolute', width: 16, height: 16, borderRadius: 8, marginLeft: -8, backgroundColor: colors.accent },
});
