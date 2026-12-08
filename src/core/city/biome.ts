import type { Vec3 } from '../math';
import { createGraze, type Graze, type GrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { SpawnPose } from '../sdf1';
import { CITY, PILASTER, pilasters, WINDOW_DEPTH, type CityLayout } from './layout';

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
 * its bounding box), the walkways, the pilasters down the long walls, and last
 * the hold's six slabs (street, ceiling at the girders' underside, the walls;
 * the window end's stands at the frame's face). Props are too small to graze.
 */
export function cityProxies(layout: CityLayout): Box[] {
	const out: Box[] = [];
	for (const b of layout.buildings)
		for (const p of b.parts) out.push(span(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1));
	for (const b of layout.bridges) out.push(span(b.x0, b.x1, b.y - 1, b.y + 1.5, b.z0, b.z1));
	const { z0, z1, ceiling } = CITY;
	for (const x of pilasters()) {
		out.push(span(x - PILASTER.half, x + PILASTER.half, 0, ceiling, z0, z0 + PILASTER.depth));
		out.push(span(x - PILASTER.half, x + PILASTER.half, 0, ceiling, z1 - PILASTER.depth, z1));
	}
	out.push(...holdSlabs());
	return out;
}

const SLAB = 60;
function holdSlabs(): Box[] {
	const t = SLAB;
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	const end = x1 - WINDOW_DEPTH;
	return [
		span(x0 - t, x1 + t, -t, 0, z0 - t, z1 + t),
		span(x0 - t, x1 + t, ceiling - girderDepth, ceiling + t, z0 - t, z1 + t),
		span(x0 - t, x0, 0, ceiling, z0 - t, z1 + t),
		span(end, end + t, 0, ceiling, z0 - t, z1 + t),
		span(x0, end, 0, ceiling, z0 - t, z0),
		span(x0, end, 0, ceiling, z1, z1 + t)
	];
}

const CELL = 100;
/**
 * How far past its cell a cell's graze reaches: the craft's radius and more
 * than a step at boost (320 m/s is about 5 m a step). A longer step (a
 * teleport, a reset) falls back to sweeping everything.
 */
const REACH = 30;

export interface CityCollider {
	/** The graze for the grid cell `p` stands in, built once and kept. */
	near(p: Vec3): Graze;
	readonly graze: Graze;
}

/**
 * The SDF-1's graze, against the city. Hundreds of boxes are too many to
 * sweep every step, so each grid cell gets its own graze over the boxes
 * within reach of it, made the first time a craft is there and kept. The
 * hold's slabs enclose everything, so they would defeat any early-out: they
 * are their own graze, run only when the craft is near a wall, floor or
 * ceiling.
 */
export function cityCollider(layout: CityLayout, tuning: GrazeTuning): CityCollider {
	const proxies = cityProxies(layout);
	const slabs = proxies.length - 6;
	const solids = proxies.slice(0, slabs);
	const hold = createGraze(proxies.slice(slabs), tuning);
	const everything = createGraze(solids, tuning);
	const cells = new Map<number, Graze>();
	const cellOf = (x: number, z: number) =>
		(Math.floor(x / CELL) + 1000) * 4096 + (Math.floor(z / CELL) + 1000);
	const near = (p: Vec3): Graze => {
		const key = cellOf(p.x, p.z);
		let graze = cells.get(key);
		if (!graze) {
			const cx = Math.floor(p.x / CELL) * CELL;
			const cz = Math.floor(p.z / CELL) * CELL;
			const mine = solids.filter(
				(b) =>
					b.center.x + b.half.x >= cx - REACH &&
					b.center.x - b.half.x <= cx + CELL + REACH &&
					b.center.z + b.half.z >= cz - REACH &&
					b.center.z - b.half.z <= cz + CELL + REACH
			);
			graze = createGraze(mine, tuning);
			cells.set(key, graze);
		}
		return graze;
	};
	// Inside this box (by the craft's radius and a margin) no slab can touch it.
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	const clear = (p: Vec3, r: number) =>
		p.x > x0 + r &&
		p.x < x1 - WINDOW_DEPTH - r &&
		p.z > z0 + r &&
		p.z < z1 - r &&
		p.y > r &&
		p.y < ceiling - girderDepth - r;
	const graze: Graze = (previous, next, dtMs) => {
		const a = previous.position;
		const b = next.position;
		const step = Math.hypot(b.x - a.x, b.z - a.z);
		const solid = step < REACH - tuning.radius - 1 ? near(a) : everything;
		const first = solid(previous, next, dtMs);
		const r = tuning.radius + 1;
		if (clear(a, r) && clear(first.state.position, r)) return first;
		const walls = hold(previous, first.state, dtMs);
		return walls.contact ? walls : first;
	};
	return { near, graze };
}

export function createCityGraze(layout: CityLayout, tuning: GrazeTuning): Graze {
	return cityCollider(layout, tuning).graze;
}
