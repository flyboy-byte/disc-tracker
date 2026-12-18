import { boundCamera, DEFAULT_CAMERA, fitProjection } from './projection';

test('top and side projections use one shared metric scale for both paths', () => {
  const tee = { x: 0, y: 0, z: 1 }, short = { x: 20, y: 0, z: 0 }, long = { x: 40, y: 0, z: 0 };
  const top = fitProjection([tee, short, long], 'top', 360, 260);
  expect(Math.abs(top(short).y - top(tee).y) * 2).toBeCloseTo(Math.abs(top(long).y - top(tee).y));
  const side = fitProjection([tee, short, long], 'side', 360, 260);
  expect(Math.abs(side(short).x - side(tee).x) * 2).toBeCloseTo(Math.abs(side(long).x - side(tee).x));
});

test('camera changes only projection; height and shadow remain distinct in 3D and side view', () => {
  const points = [{ x: 0, y: 0, z: 1.3 }, { x: 25, y: 4, z: 12 }, { x: 50, y: -8, z: 0 }];
  const before = JSON.stringify(points);
  for (const view of ['top', 'side', '3d'] as const) {
    const project = fitProjection(points, view, 360, 260);
    for (const p of points) expect(Object.values(project(p)).every(Number.isFinite)).toBe(true);
    const p = points[1], shadow = { ...p, z: 0 };
    if (view === 'top') expect(project(p)).toEqual(project(shadow));
    else expect(project(p).y).not.toBe(project(shadow).y);
    expect(project(points[2])).toEqual(project({ x: 50, y: -8, z: 0 }));
  }
  const a = fitProjection(points, '3d', 360, 260, DEFAULT_CAMERA);
  const b = fitProjection(points, '3d', 360, 260, { ...DEFAULT_CAMERA, yaw: 1 });
  expect(a(points[1])).not.toEqual(b(points[1]));
  expect(JSON.stringify(points)).toBe(before);
});

test('bounded camera and degenerate paths never produce infinite screen coordinates', () => {
  const c = boundCamera({ yaw: NaN, elevation: -100, zoom: 100 });
  expect(c.elevation).toBe(0.12); expect(c.zoom).toBe(2.5);
  const project = fitProjection([{ x: 0, y: 0, z: 0 }], '3d', 360, 260, c);
  expect(Object.values(project({ x: 0, y: 0, z: 0 })).every(Number.isFinite)).toBe(true);
  expect(() => fitProjection([{ x: NaN, y: 0 }], 'top', 360, 260)).toThrow();
});
