import { legacyFlight, physicalFlight, resolveBaselineShot, sampleFlight, type PhysicalFlight } from './trajectory';
import { arcPoints, type SliderValues } from '../utils/legacyPhysics';
import { simulateShot, type SimInput } from '../physics/sim/simulateShot';
import fixtures from '../physics/sim/__fixtures__/server.json';

const sliders: SliderValues = { hyzer: 0, nose: 0, wind: 0, armSpeed: 100, spin: 100 };
const base = { speed: 7, glide: 5, turn: -2, fade: 1 };

describe('full simulation adapter preserves the reference model', () => {
  for (const [name, entry] of Object.entries(fixtures)) {
    test(name, () => {
      const input = entry.params as SimInput;
      const shot = resolveBaselineShot(input);
      const before = JSON.stringify(shot);
      const flight = physicalFlight(shot);
      const reference = simulateShot(input);
      expect(flight.samples).toHaveLength(reference.points.length);
      flight.samples.forEach((p, i) => {
        expect(Math.round(p.x * 100) / 100).toBeCloseTo(reference.points[i][0], 9);
        expect(Math.round(p.y * 100) / 100).toBeCloseTo(reference.points[i][1], 9);
        expect(Number.isFinite(p.z)).toBe(true);
        if (i) expect(p.t).toBeGreaterThan(flight.samples[i - 1].t);
      });
      expect(flight.samples[0].z).toBe(1.3);
      expect(flight.samples.at(-1)!.t).toBe(flight.durationS);
      expect(flight.termination).toBe('ground-contact');
      expect(JSON.stringify(shot)).toBe(before);
    });
  }
});

test('legacy adapter retains its two-quadratic join and endpoints without inventing time/height', () => {
  const flight = legacyFlight(base, sliders, 'RHBH');
  const reference = arcPoints(base, 280, 420, 'RHBH');
  const scale = flight.estimatedCarryM / (reference.sy - reference.ey);
  expect(flight.samples[0]).toEqual({ x: 0, y: 0, progress: 0 });
  expect(flight.samples[80].x).toBeCloseTo((reference.sy - reference.my) * scale, 8);
  expect(flight.samples[80].y).toBeCloseTo((reference.mx - reference.cx) * scale, 8);
  expect(flight.samples.at(-1)!.x).toBeCloseTo(flight.estimatedCarryM, 8);
  expect(flight.samples.at(-1)!.y).toBeCloseTo((reference.endX - reference.cx) * scale, 8);
  expect(flight.samples.at(-1)!.progress).toBe(1);
  expect(sampleFlight(flight, 0.5)).not.toHaveProperty('z');
  expect(flight).not.toHaveProperty('durationS');
});

test('changing legacy carry changes shared drawing coordinates, rather than normalizing every disc to the same length', () => {
  const short = legacyFlight({ ...base, speed: 3 }, sliders, 'RHBH');
  const long = legacyFlight({ ...base, speed: 12 }, sliders, 'RHBH');
  expect(long.samples.at(-1)!.x).toBeGreaterThan(short.samples.at(-1)!.x);
});

test('mirroring a legacy throw retains carry and reverses lateral displacement', () => {
  const rh = legacyFlight(base, sliders, 'RHBH');
  const lh = legacyFlight(base, sliders, 'LHBH');
  rh.samples.forEach((p, i) => {
    expect(p.x).toBeCloseTo(lh.samples[i].x, 5);
    expect(p.y).toBeCloseTo(-lh.samples[i].y, 5);
  });
});

test('comparison profiles can share one physical release without changing the primary throw', () => {
  const input = Object.values(fixtures)[0].params as SimInput;
  const shot = resolveBaselineShot(input);
  const changed = { ...shot, profile: { ...shot.profile, archetype: 'cd1' as const } };
  const first = physicalFlight(shot), second = physicalFlight(changed);
  expect(changed.release).toBe(shot.release);
  expect(first.samples).not.toEqual(second.samples);
  expect(first.samples[0]).toEqual(second.samples[0]);
});

test('physical playback shares time and holds the shorter flight at landing', () => {
  const short: PhysicalFlight = { kind: 'physical', model: 'shotshaper-v1', profile: 'dd2', durationS: 2, termination: 'ground-contact', assumptions: [], samples: [{ t: 0, x: 0, y: 0, z: 1 }, { t: 2, x: 20, y: 4, z: 0 }] };
  expect(sampleFlight(short, 0.25, 4)).toEqual({ x: 10, y: 2, z: 0.5 });
  expect(sampleFlight(short, 0.75, 4)).toEqual({ x: 20, y: 4, z: 0 });
  expect(sampleFlight(short, -1, 4)).toEqual({ x: 0, y: 0, z: 1 });
  expect(sampleFlight(short, 2, 4)).toEqual({ x: 20, y: 4, z: 0 });
});

test('invalid inputs are rejected before the solver or renderer receives them', () => {
  expect(() => legacyFlight({ ...base, turn: NaN }, sliders, 'RHBH')).toThrow();
  const shot = resolveBaselineShot(Object.values(fixtures)[0].params as SimInput);
  expect(() => physicalFlight({ ...shot, release: { ...shot.release, spinRadS: 0 } })).toThrow();
  expect(() => physicalFlight({ ...shot, environment: { ...shot.environment, rho: NaN } })).toThrow();
});
