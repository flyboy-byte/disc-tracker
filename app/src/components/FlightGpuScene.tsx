// Native GPU scene. Trajectories arrive precomputed; playback moves meshes without React commits.
import { Component, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { colors } from '../theme';
import { sampleFlight } from '../flight/trajectory';
import type { Camera, FlightView } from '../flight/projection';
import type { VisualFlight } from './FlightVisualizer';

export interface PlaybackClock { progress: number; playing: boolean; durationS: number; lastFrame: number | null }
interface Props {
  flights: VisualFlight[];
  view: FlightView;
  camera: Camera;
  clock: React.MutableRefObject<PlaybackClock>;
  playing: boolean;
  progress: number;
  onProgress: (progress: number) => void;
  onFinished: () => void;
  onError: () => void;
}
const world = (p: { x: number; y: number; z?: number }) => new THREE.Vector3(p.y, p.z ?? 0, -p.x);

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

// Piecewise-linear interpolation retains the supplied samples without spline overshoot at landing.
class SampleCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private points: THREE.Vector3[]) { super(); }
  getPoint(t: number, target = new THREE.Vector3()) {
    const at = Math.max(0, Math.min(this.points.length - 1, t * (this.points.length - 1)));
    const i = Math.min(this.points.length - 2, Math.floor(at));
    return target.copy(this.points[i]).lerp(this.points[i + 1], at - i);
  }
}

function FlightLine({ item, comparison, scale }: { item: VisualFlight; comparison: boolean; scale: number }) {
  const geometry = useMemo(() => {
    const points = item.flight.samples.map(world);
    const line = new THREE.BufferGeometry().setFromPoints(points);
    const tube = new THREE.TubeGeometry(new SampleCurve(points), points.length - 1, scale * 0.0018, 5, false);
    return { line, tube };
  }, [item.flight, scale]);
  useEffect(() => () => { geometry.line.dispose(); geometry.tube.dispose(); }, [geometry]);
  const dashed = useMemo(() => {
    const line = new THREE.Line(geometry.line, new THREE.LineDashedMaterial({ color: item.color, dashSize: scale * 0.018, gapSize: scale * 0.012 }));
    line.computeLineDistances();
    return line;
  }, [geometry, item.color, scale]);
  useEffect(() => () => { dashed.material.dispose(); }, [dashed]);
  if (comparison) return <primitive object={dashed} dispose={null} />;
  return <mesh geometry={geometry.tube}><meshBasicMaterial color={item.color} /></mesh>;
}

function SceneContent({ flights, view, camera, clock, progress, onProgress, onFinished }: Omit<Props, 'playing' | 'onError'>) {
  const { camera: sceneCamera, size, invalidate } = useThree();
  const markers = useRef<(THREE.Group | null)[]>([]);
  const shadows = useRef<(THREE.Mesh | null)[]>([]);
  const lastReport = useRef(0);
  const bounds = useMemo(() => {
    const points = flights.flatMap((f) => f.flight.samples.map(world));
    const box = new THREE.Box3().setFromPoints([...points, new THREE.Vector3()]);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const size = box.getSize(new THREE.Vector3());
    const range = Math.max(10, size.z);
    return { center: sphere.center, radius: Math.max(3, sphere.radius), range, gridSize: Math.max(range * 1.4, size.x * 2, 20) };
  }, [flights]);
  const grid = useMemo(() => {
    const g = new THREE.GridHelper(bounds.gridSize, 14, colors.muted, colors.border);
    g.position.set(bounds.center.x, 0, bounds.center.z);
    const material = g.material as THREE.LineBasicMaterial;
    material.transparent = true; material.opacity = 0.55;
    return g;
  }, [bounds]);
  useEffect(() => () => { grid.geometry.dispose(); (grid.material as THREE.Material).dispose(); }, [grid]);
  useLayoutEffect(() => {
    if (size.width <= 0 || size.height <= 0) return;
    const cam = sceneCamera as THREE.PerspectiveCamera;
    cam.fov = 40;
    const aspect = size.width / Math.max(1, size.height);
    const distance = bounds.radius * 1.25 / (Math.sin(THREE.MathUtils.degToRad(20)) * Math.min(1, aspect)) / camera.zoom;
    const direction = view === 'top' ? new THREE.Vector3(0, 1, 0)
      : view === 'side' ? new THREE.Vector3(1, 0.08, 0)
      : new THREE.Vector3(Math.sin(camera.yaw) * Math.cos(camera.elevation), Math.sin(camera.elevation), Math.cos(camera.yaw) * Math.cos(camera.elevation));
    cam.up.set(0, view === 'top' ? 0 : 1, view === 'top' ? -1 : 0);
    cam.position.copy(bounds.center).addScaledVector(direction, distance);
    cam.near = 0.05; cam.far = Math.max(1000, distance * 8);
    cam.lookAt(bounds.center); cam.updateProjectionMatrix(); invalidate();
  }, [bounds, camera, view, size.width, size.height, sceneCamera, invalidate]);
  useEffect(() => { invalidate(); }, [progress, invalidate]);
  useFrame((_state, delta) => {
    const playback = clock.current;
    if (playback.playing) {
      playback.progress = Math.min(1, playback.progress + (playback.lastFrame == null ? 0 : delta) / playback.durationS);
      playback.lastFrame = performance.now();
      if (playback.progress >= 1) { playback.playing = false; onFinished(); }
      if (Date.now() - lastReport.current >= 100 || !playback.playing) {
        lastReport.current = Date.now(); onProgress(playback.progress);
      }
    }
    flights.forEach((item, i) => {
      const p = sampleFlight(item.flight, playback.progress, playback.durationS);
      markers.current[i]?.position.copy(world(p));
      shadows.current[i]?.position.set(p.y, 0.04, -p.x);
    });
  });
  const markerSize = Math.max(0.5, bounds.range * 0.012);
  return <>
    <color attach="background" args={[colors.bg]} />
    <ambientLight intensity={1.7} />
    <directionalLight position={[20, 60, 30]} intensity={2.5} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[bounds.center.x, -0.03, bounds.center.z]}>
      <planeGeometry args={[bounds.gridSize * 1.15, bounds.gridSize * 1.15]} />
      <meshStandardMaterial color={colors.card} roughness={0.95} />
    </mesh>
    <primitive object={grid} dispose={null} />
    <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[markerSize * 0.9, markerSize, 32]} /><meshBasicMaterial color={colors.text} /></mesh>
    {flights.map((item, i) => {
      const end = world(item.flight.samples[item.flight.samples.length - 1]); end.y = 0.06;
      return <group key={item.key}>
        <FlightLine item={item} comparison={i > 0} scale={bounds.range} />
        <mesh position={end} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[markerSize * 0.7, markerSize * 0.85, 32]} /><meshBasicMaterial color={item.color} />
        </mesh>
        <group ref={(value) => { markers.current[i] = value; }}>
          <mesh><cylinderGeometry args={[markerSize, markerSize * 0.94, markerSize * 0.16, 32]} /><meshStandardMaterial color={item.color} roughness={0.35} metalness={0.18} /></mesh>
          <mesh position={[0, markerSize * 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[markerSize * 0.55, markerSize * 0.64, 32]} /><meshBasicMaterial color={colors.text} /></mesh>
        </group>
        <mesh ref={(value) => { shadows.current[i] = value; }} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[markerSize * 1.2, 24]} /><meshBasicMaterial color="#000000" transparent opacity={0.25} depthWrite={false} />
        </mesh>
      </group>;
    })}
  </>;
}

export default function FlightGpuScene(props: Props) {
  return <SceneBoundary onError={props.onError}>
    <Canvas frameloop={props.playing ? 'always' : 'demand'} camera={{ fov: 40, near: 0.05, far: 2000 }} gl={{ antialias: true, alpha: false }}>
      <SceneContent {...props} />
    </Canvas>
  </SceneBoundary>;
}
