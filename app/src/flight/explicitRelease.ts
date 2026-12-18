// Experimental inputs beside the baseline mapping. No changes to the reference solver.
import type { ResolvedShot } from './trajectory';

export interface ExplicitRelease {
  speedMps: number;
  spinRpm: number;
  elevationDeg: number;
  heightM: number;
  densityKgM3: number;
}
// UI exploration limits, not a claim that the coefficient data is validated throughout.
export const RELEASE_FIELDS = [
  { key: 'speedMps', label: 'Launch speed', unit: 'm/s', min: 4, max: 40 },
  { key: 'spinRpm', label: 'Spin', unit: 'rpm', min: 60, max: 2400 },
  { key: 'elevationDeg', label: 'Launch elevation', unit: '°', min: -10, max: 45 },
  { key: 'heightM', label: 'Release height', unit: 'm', min: 0.3, max: 3 },
  { key: 'densityKgM3', label: 'Air density', unit: 'kg/m³', min: 0.8, max: 1.4 },
] as const;

export function releaseError(input: ExplicitRelease): string | null {
  for (const field of RELEASE_FIELDS) {
    const value = input[field.key];
    if (!Number.isFinite(value) || value < field.min || value > field.max) {
      return `${field.label}: enter ${field.min}–${field.max} ${field.unit}.`;
    }
  }
  return null;
}

export function explicitFromShot(shot: ResolvedShot): ExplicitRelease {
  return { speedMps: shot.release.speedMps, spinRpm: shot.release.spinRadS * 60 / (2 * Math.PI),
    elevationDeg: shot.release.elevationDeg, heightM: shot.release.positionM[2], densityKgM3: shot.environment.rho };
}

export function withExplicitRelease(baseline: ResolvedShot, input: ExplicitRelease): ResolvedShot {
  const error = releaseError(input);
  if (error) throw new Error(error);
  return {
    ...baseline,
    release: { ...baseline.release, speedMps: input.speedMps, spinRadS: input.spinRpm * 2 * Math.PI / 60,
      elevationDeg: input.elevationDeg, positionM: [baseline.release.positionM[0], baseline.release.positionM[1], input.heightM] },
    environment: { ...baseline.environment, winddir: [...baseline.environment.winddir], rho: input.densityKgM3 },
    assumptions: [baseline.assumptions[0], ...baseline.assumptions.filter((s) => s.startsWith('Mass ')),
      'Explicit launch inputs supplied by user; not verified measurements', 'Nose angle is relative to launch elevation',
      `Manual air density ${input.densityKgM3} kg/m³; no weather lookup`],
  };
}
