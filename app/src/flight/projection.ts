import type { PathPoint, SpacePoint } from './trajectory';
export type FlightView = 'top' | 'side' | '3d';
export interface Camera { yaw: number; elevation: number; zoom: number }
export const DEFAULT_CAMERA: Camera = { yaw: -0.55, elevation: 0.48, zoom: 1 };
export const boundCamera = (c: Camera): Camera => ({
  yaw: Number.isFinite(c.yaw) ? c.yaw : DEFAULT_CAMERA.yaw,
  elevation: Math.max(0.12, Math.min(1.35, Number.isFinite(c.elevation) ? c.elevation : DEFAULT_CAMERA.elevation)),
  zoom: Math.max(0.65, Math.min(2.5, Number.isFinite(c.zoom) ? c.zoom : 1)),
});
export function fitProjection(points: (PathPoint & { z?: number })[], view: FlightView, width: number, height: number, camera = DEFAULT_CAMERA) {
  if (!points.length || points.some((p) => ![p.x, p.y, p.z ?? 0].every(Number.isFinite)) || width <= 0 || height <= 0) throw new Error('Invalid projection');
  const xs = [0, ...points.map((p) => p.x)], ys = [0, ...points.map((p) => p.y)], zs = [0, ...points.map((p) => p.z ?? 0)];
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys), maxZ = Math.max(...zs);
  const center: SpacePoint = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: maxZ / 2 };
  const c = boundCamera(camera);
  if (view !== '3d') {
    const horizontalMin = view === 'top' ? minY : minX, horizontalMax = view === 'top' ? maxY : maxX;
    const verticalMin = view === 'top' ? -maxX : -maxZ, verticalMax = view === 'top' ? -minX : 0;
    const scale = Math.min((width - 44) / Math.max(1, horizontalMax - horizontalMin), (height - 44) / Math.max(1, verticalMax - verticalMin));
    return (p: PathPoint & { z?: number }): PathPoint => ({
      x: width / 2 + ((view === 'top' ? p.y : p.x) - (horizontalMin + horizontalMax) / 2) * scale,
      y: height / 2 + ((view === 'top' ? -p.x : -(p.z ?? 0)) - (verticalMin + verticalMax) / 2) * scale,
    });
  }
  const radius = Math.max(1, ...points.map((p) => Math.hypot(p.x - center.x, p.y - center.y, (p.z ?? 0) - center.z)), Math.hypot(center.x, center.y, center.z));
  const scale = Math.min(width - 44, height - 44) / (radius * 2.6) * c.zoom;
  const cos = Math.cos(c.yaw), sin = Math.sin(c.yaw), ce = Math.cos(c.elevation), se = Math.sin(c.elevation);
  return (p: PathPoint & { z?: number }): PathPoint => {
    const dx = p.x - center.x, dy = p.y - center.y, dz = (p.z ?? 0) - center.z;
    const horizontal = dy * cos + dx * sin, depth = dx * cos - dy * sin;
    const perspective = 1 + (depth * ce - dz * se) / (radius * 4);
    return { x: width / 2 + horizontal * scale / perspective, y: height / 2 - (dz * ce + depth * se) * scale / perspective };
  };
}
