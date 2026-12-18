// Adapters around the frozen reference models. Coordinates: x forward, y right, z up, metres.
// Legacy metres are estimated drawing scale; they are never simulated height or physical time.
import { applyModifiers, arcPoints, estimateDist, type BaseDisc, type SliderValues } from '../utils/legacyPhysics';
import { DiscGolfDisc } from '../physics/sim/discGolfDisc';
import { defaultEnvironment, type Environment } from '../physics/sim/environment';
import { shoot, type SimInput } from '../physics/sim/simulateShot';
import type { Archetype } from '../physics/sim/coeffs';

export type ThrowStyle = 'RHBH' | 'RHFH' | 'LHBH' | 'LHFH';
export interface PathPoint { x: number; y: number }
export interface SpacePoint extends PathPoint { z: number }
export interface IllustrativeFlight {
  kind: 'illustrative';
  model: 'legacy-v1';
  samples: (PathPoint & { progress: number })[];
  estimatedCarryM: number;
  assumptions: readonly string[];
}
export interface PhysicalFlight {
  kind: 'physical';
  model: 'shotshaper-v1';
  profile: Archetype;
  samples: (SpacePoint & { t: number })[];
  durationS: number;
  termination: 'ground-contact' | 'solver-ended';
  assumptions: readonly string[];
}
export type Flight = IllustrativeFlight | PhysicalFlight;

// Physical launch inputs are independent of profile choice. Units are explicit at this boundary.
export interface Release {
  speedMps: number;
  spinRadS: number;
  elevationDeg: number;
  noseDeg: number;
  rollDeg: number;
  positionM: [number, number, number];
}
export interface DiscProfile { archetype: Archetype; massKg: number }
export interface ResolvedShot {
  release: Release;
  profile: DiscProfile;
  environment: Environment;
  assumptions: readonly string[];
}

const finite = (values: number[]) => values.every(Number.isFinite);
export function legacyFlight(base: BaseDisc, sliders: SliderValues, style: ThrowStyle): IllustrativeFlight {
  if (!finite([base.speed ?? 7, base.glide ?? 5, base.turn, base.fade, ...Object.values(sliders)])) {
    throw new Error('Invalid flight inputs');
  }
  const adjusted = applyModifiers(base, sliders);
  const p = arcPoints(adjusted, 280, 420, style);
  const carry = estimateDist(base, sliders.armSpeed, sliders.wind, adjusted.glide ?? 5, sliders.nose, sliders.hyzer) * 0.3048;
  if (!(carry > 0)) throw new Error('No usable estimated flight');
  const quadratic = (a: number, b: number, c: number, t: number) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c;
  const points: PathPoint[] = [];
  for (let i = 0; i <= 160; i++) {
    const first = i <= 80;
    const t = first ? i / 80 : (i - 80) / 80;
    const px = first ? quadratic(p.sx, p.q0x, p.mx, t) : quadratic(p.mx, p.q2x, p.endX, t);
    const py = first ? quadratic(p.sy, p.q0y, p.my, t) : quadratic(p.my, p.q2y, p.ey, t);
    points.push({ x: (p.sy - py) / (p.sy - p.ey) * carry, y: (px - p.cx) / (p.sy - p.ey) * carry });
  }
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  return {
    kind: 'illustrative', model: 'legacy-v1', estimatedCarryM: carry,
    samples: points.map((p, i) => ({ ...p, progress: lengths[i] / lengths[lengths.length - 1] })),
    assumptions: ['Flight-number curve', 'Estimated distance scale', 'No modeled height or flight time'],
  };
}

// Keep this mapping in lockstep with simulateShot; server-fixture tests enforce it independently.
export function resolveBaselineShot(input: SimInput): ResolvedShot {
  if (!finite([input.pdgaSpeed, input.hyzer, input.nose, input.wind, input.crosswind, input.armSpeed, input.spin])) {
    throw new Error('Invalid simulation inputs');
  }
  const mirror = input.arcView === 'RHFH' || input.arcView === 'LHBH' ? -1 : 1;
  const speed = Math.max(4, (6 + input.pdgaSpeed * 1.3) * input.armSpeed / 100);
  const weight = typeof input.weightG === 'number' && Number.isFinite(input.weightG) ? input.weightG : 175;
  const mass = Math.max(0.14, Math.min(0.2, weight / 1000));
  const env = defaultEnvironment();
  const disc = new DiscGolfDisc(input.archetype, mass, env);
  const vx = Math.abs(input.wind) * 0.45 * (input.wind <= 0 ? 1 : -1);
  const vy = Math.abs(input.crosswind) * 0.45 * mirror * (input.crosswind >= 0 ? 1 : -1);
  env.Uref = Math.hypot(vx, vy);
  const n = env.Uref || 1;
  env.winddir = [vx / n, vy / n, 0];
  return {
    release: { speedMps: speed, spinRadS: Math.max(disc.empiricalSpin(speed) * input.spin / 100, 1), elevationDeg: 15, noseDeg: input.nose, rollDeg: mirror * input.hyzer, positionM: [0, 0, 1.3] },
    profile: { archetype: input.archetype, massKg: mass }, environment: env,
    assumptions: ['Driver archetype approximation', 'Launch speed and spin estimated from ratings/effort', 'Release elevation 15°; height 1.3m', `Mass ${Math.round(mass * 1000)}g${input.weightG == null ? ' (default)' : weight / 1000 !== mass ? ' (clamped)' : ''}`],
  };
}

export function physicalFlight(shot: ResolvedShot): PhysicalFlight {
  const { release: r, profile, environment } = shot;
  if (!finite([r.speedMps, r.spinRadS, r.elevationDeg, r.noseDeg, r.rollDeg, ...r.positionM, profile.massKg,
    environment.rho, environment.g, environment.Uref, ...environment.winddir, environment.z0, environment.zref, environment.kappa])
    || r.speedMps <= 0 || r.spinRadS <= 0 || r.positionM[2] <= 0 || profile.massKg <= 0
    || environment.rho <= 0 || environment.z0 <= 0 || environment.zref <= 0 || environment.kappa <= 0) {
    throw new Error('Invalid resolved throw');
  }
  const result = shoot(new DiscGolfDisc(profile.archetype, profile.massKg, environment), {
    speed: r.speedMps, omega: r.spinRadS, pitch: r.elevationDeg, nose_angle: r.noseDeg, roll_angle: r.rollDeg, position: [...r.positionM],
  });
  const samples = result.x.map((x, i) => ({ t: result.tEnd * i / (result.x.length - 1), x, y: result.y[i], z: result.z[i] }));
  if (samples.length < 2 || !(result.tEnd > 0) || samples.some((p) => !finite([p.t, p.x, p.y, p.z]))) throw new Error('No usable simulation');
  return {
    kind: 'physical', model: 'shotshaper-v1', profile: profile.archetype, samples, durationS: result.tEnd,
    termination: Math.abs(samples[samples.length - 1].z) < 1e-4 ? 'ground-contact' : 'solver-ended', assumptions: [...shot.assumptions],
  };
}

// Common playback time holds a shorter physical trajectory at its terminal sample.
export function sampleFlight(flight: Flight, progress: number, sharedDurationS?: number): PathPoint & { z?: number } {
  const u = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const nodes = flight.samples;
  if (nodes.length < 2) throw new Error('Missing trajectory samples');
  const target = flight.kind === 'physical' ? Math.min(flight.durationS, u * (sharedDurationS ?? flight.durationS)) : u;
  const axis = (i: number) => flight.kind === 'physical' ? flight.samples[i].t : flight.samples[i].progress;
  let lo = 0, hi = nodes.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (axis(m) <= target) lo = m; else hi = m; }
  const frac = Math.max(0, Math.min(1, (target - axis(lo)) / (axis(hi) - axis(lo) || 1)));
  const a = nodes[lo], b = nodes[hi];
  return { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac,
    ...(flight.kind === 'physical' ? { z: flight.samples[lo].z + (flight.samples[hi].z - flight.samples[lo].z) * frac } : {}),
  };
}
