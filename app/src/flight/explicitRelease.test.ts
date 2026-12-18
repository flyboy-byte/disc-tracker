import { explicitFromShot, RELEASE_FIELDS, releaseError, withExplicitRelease, type ExplicitRelease } from './explicitRelease';
import { physicalFlight, resolveBaselineShot } from './trajectory';

const shot = () => resolveBaselineShot({ archetype: 'dd2', pdgaSpeed: 12, armSpeed: 100, spin: 100,
  hyzer: 0, nose: 0, wind: 0, crosswind: 0, arcView: 'RHBH', weightG: 175 });
const input: ExplicitRelease = { speedMps: 22, spinRpm: 1000, elevationDeg: 15, heightM: 1.3, densityKgM3: 1.225 };

test('equivalent explicit inputs preserve baseline trajectory to numerical tolerance', () => {
  const baseline = shot();
  const explicit = withExplicitRelease(baseline, explicitFromShot(baseline));
  const a = physicalFlight(baseline), b = physicalFlight(explicit);
  expect(a.durationS).toBeCloseTo(b.durationS, 10);
  a.samples.forEach((p, i) => {
    expect(p.x).toBeCloseTo(b.samples[i].x, 8);
    expect(p.y).toBeCloseTo(b.samples[i].y, 8);
    expect(p.z).toBeCloseTo(b.samples[i].z, 8);
  });
});

test('rpm conversion and launch elevation are independent of nose and roll', () => {
  const baseline = shot();
  baseline.release.noseDeg = -4; baseline.release.rollDeg = 12;
  const before = JSON.stringify(baseline);
  const explicit = withExplicitRelease(baseline, { ...input, elevationDeg: 25, heightM: 1.8 });
  expect(explicit.release).toMatchObject({ noseDeg: -4, rollDeg: 12, elevationDeg: 25, positionM: [0, 0, 1.8] });
  expect(explicit.release.spinRadS).toBeCloseTo(1000 * Math.PI / 30, 12);
  expect(JSON.stringify(baseline)).toBe(before);
  expect(explicit.assumptions.join(' ')).not.toContain('estimated from ratings');
});

test('only explicit fields change; wind and compared release stay shared', () => {
  const baseline = shot(); baseline.environment.Uref = 3; baseline.environment.winddir = [0, 1, 0];
  const explicit = withExplicitRelease(baseline, { ...input, densityKgM3: 1 });
  const comparison = { ...explicit, profile: { archetype: 'fd2' as const, massKg: 0.17 } };
  expect(comparison.release).toBe(explicit.release);
  expect(comparison.environment).toBe(explicit.environment);
  expect(explicit.environment).toMatchObject({ Uref: 3, winddir: [0, 1, 0], rho: 1 });
  expect(baseline.environment.rho).toBe(1.225);
});

test('rejects nonfinite and out-of-range inputs without silently clamping', () => {
  for (const field of RELEASE_FIELDS) {
    for (const value of [NaN, Infinity, field.min - 0.001, field.max + 0.001]) {
      const invalid = { ...input, [field.key]: value };
      expect(releaseError(invalid)).toContain(field.label);
      expect(() => withExplicitRelease(shot(), invalid)).toThrow();
    }
    expect(releaseError({ ...input, [field.key]: field.min })).toBeNull();
    expect(releaseError({ ...input, [field.key]: field.max })).toBeNull();
  }
});

test('declared one-variable sensitivity cases produce finite ground-terminated trajectories', () => {
  const cases: Partial<ExplicitRelease>[] = [{}, { speedMps: 18 }, { speedMps: 26 }, { spinRpm: 700 }, { spinRpm: 1300 },
    { elevationDeg: 5 }, { elevationDeg: 25 }, { heightM: 0.8 }, { heightM: 1.8 }, { densityKgM3: 1 }, { densityKgM3: 1.4 }];
  for (const change of cases) {
    const flight = physicalFlight(withExplicitRelease(shot(), { ...input, ...change }));
    expect(flight.termination).toBe('ground-contact');
    expect(flight.samples.every((p) => [p.x, p.y, p.z, p.t].every(Number.isFinite))).toBe(true);
  }
});
