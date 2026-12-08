import { createGraze, type Graze, type GrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { SpawnPose } from '../sdf1';
import { CITY, type CityLayout } from './layout';

/**
 * Where the city run starts: over the boulevard at the far end from the
 * window wall, well above the roofs, flying toward the glass and the battle.
 * `?at=` picks a debug pose, like the space run's: `street` down in the
 * boulevard's lanes at Guardian height, `window` on the esplanade facing the
 * window wall, `roofs` (the default) over the roofs.
 */
export function citySpawn(layout: CityLayout, search = ''): SpawnPose {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	const boulevard = layout.streets.find((s) => s.median > 0)!;
	// +90 degrees about +Y: the nose (+Z) points down +X.
	const half = Math.SQRT1_2;
	const orientation = { x: 0, y: half, z: 0, w: half };
	if (at === 'street') {
		const lane = boulevard.at + boulevard.median / 2 + (boulevard.width - boulevard.median) / 4;
		return { position: { x: CITY.x0 + 260, y: 16, z: lane }, orientation };
	}
	if (at === 'window') {
		// Down the boulevard, the window wall filling the end of it.
		return { position: { x: CITY.x1 - CITY.esplanade - 160, y: 40, z: boulevard.at }, orientation };
	}
	return { position: { x: CITY.x0 + 120, y: 230, z: boulevard.at }, orientation };
}

const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

/**
 * Collision boxes for the city: every building part (a cylinder or a wedge by
 * its bounding box), the walkways, and the hold itself (street, ceiling at the
 * girders' underside, the four walls). Props are too small to graze.
 */
export function cityProxies(layout: CityLayout): Box[] {
	const out: Box[] = [];
	for (const b of layout.buildings)
		for (const p of b.parts) out.push(span(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1));
	for (const b of layout.bridges) out.push(span(b.x0, b.x1, b.y - 1, b.y + 1.5, b.z0, b.z1));
	const t = 60;
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	out.push(span(x0 - t, x1 + t, -t, 0, z0 - t, z1 + t));
	out.push(span(x0 - t, x1 + t, ceiling - girderDepth, ceiling + t, z0 - t, z1 + t));
	out.push(span(x0 - t, x0, 0, ceiling, z0 - t, z1 + t));
	out.push(span(x1, x1 + t, 0, ceiling, z0 - t, z1 + t));
	out.push(span(x0, x1, 0, ceiling, z0 - t, z0));
	out.push(span(x0, x1, 0, ceiling, z1, z1 + t));
	return out;
}

const CELL = 100;

/**
 * The SDF-1's graze, against the city. Hundreds of boxes are too many to
 * sweep every step, so a grid hands each step only the boxes near its path.
 */
export function createCityGraze(layout: CityLayout, tuning: GrazeTuning): Graze {
	const proxies = cityProxies(layout);
	const grid = new Map<string, Box[]>();
	const key = (i: number, k: number) => `${i},${k}`;
	const cells = (xa: number, xb: number, za: number, zb: number, visit: (k: string) => void) => {
		for (let i = Math.floor(xa / CELL); i <= Math.floor(xb / CELL); i++)
			for (let k = Math.floor(za / CELL); k <= Math.floor(zb / CELL); k++) visit(key(i, k));
	};
	// The hold's six slabs are huge: they are checked every step, not gridded.
	const hold = proxies.slice(-6);
	for (const p of proxies.slice(0, -6)) {
		cells(
			p.center.x - p.half.x,
			p.center.x + p.half.x,
			p.center.z - p.half.z,
			p.center.z + p.half.z,
			(k) => {
				const list = grid.get(k);
				if (list) list.push(p);
				else grid.set(k, [p]);
			}
		);
	}
	return (previous, next, dtMs) => {
		const a = previous.position;
		const b = next.position;
		const r = tuning.radius + 1;
		const near = new Set<Box>(hold);
		cells(
			Math.min(a.x, b.x) - r,
			Math.max(a.x, b.x) + r,
			Math.min(a.z, b.z) - r,
			Math.max(a.z, b.z) + r,
			(k) => {
				for (const p of grid.get(k) ?? []) near.add(p);
			}
		);
		return createGraze([...near], tuning)(previous, next, dtMs);
	};
}
