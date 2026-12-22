// Every plan x room use x archetype (#1313, the city upgrade's slice 7 tests):
// a floor furnished as each office use in turn (`planOfficeFloor`'s forced
// use) still lets every door reach the stair, and nothing stands in a doorway,
// the lift's landing, the stair's door or a street door. Shared by the seeded
// sample (floorUses.test.ts) and every building of a city (floorUses.sweep.test.ts).
// Plain checks gathered into a list, one expect each at the end (#472).
// A flat's own uses (living, kitchen, bedroom) are core/city/rooms', swept by rooms.sweep.
import type { Placement } from './dressing';
import { SKIN, type Interior, type XZ } from './interior';
import type { Archetype, CityLayout } from './layout';
import { itemSize } from './kits';
import { planOfficeFloor, siteOf, type RoomUse } from './office';
import { obstacle, walkable } from './walkable.checks';

/** The office's room uses: each is forced on every room of a floor in turn. */
export const OFFICE_USES: readonly RoomUse[] = [
	'desks',
	'private',
	'meeting',
	'break',
	'storage',
	'cleared',
	'lobby'
];

/** What the checks saw, so a test can hold that they covered every plan, use and archetype. */
export interface UseTally {
	readonly combos: Set<string>;
	doors: number;
}

export const newUseTally = (): UseTally => ({ combos: new Set(), doors: 0 });

/** A building's floors `floors`, each furnished as every one of `uses` in turn; problems pushed onto `bad`. */
export function checkFloorUses(
	layout: CityLayout,
	inside: Interior,
	archetype: Archetype,
	bad: string[],
	tally: UseTally,
	floors: readonly number[],
	uses: readonly RoomUse[] = OFFICE_USES
): void {
	for (const k of floors) {
		const floor = inside.floors[k];
		if (!floor) continue;
		const bare = walkable(inside, k, []);
		const start = bare.near(inside.stair.door);
		if (start < 0) continue;
		const bareSeen = bare.reach(start);
		const doors = doorways(inside, k).filter((d) => {
			const b = bare.near(d);
			// Only what the bare floor reaches: the skeleton is #217's to hold.
			return b >= 0 && bareSeen[b] === 1;
		});
		const site = siteOf(inside, floor);
		for (const use of uses) {
			const at = `seed ${layout.seed} building ${inside.id} (${archetype}) floor ${k} (${floor.plan}) as ${use}`;
			tally.combos.add(`${floor.plan}|${use}|${archetype}`);
			const { placements } = planOfficeFloor(inside, k, use);
			const solid = placements.filter(
				(p) => obstacle(p, floor) && !p.item.startsWith('office/wall-')
			);
			for (const p of solid) {
				const f = footprint(p);
				for (const d of site.discs)
					if (discReach(f, d.c) < d.r - 0.1)
						bad.push(`${at}: ${p.item} in the ${d.r.toFixed(1)} m room round a door`);
			}
			const full = walkable(inside, k, placements);
			const fullSeen = full.reach(full.near(inside.stair.door));
			for (const d of doors) {
				tally.doors++;
				const f = full.near(d);
				if (!(f >= 0 && fullSeen[f] === 1)) bad.push(`${at}: door at ${d} cut off from the stair`);
			}
		}
	}
}

/** A placement's footprint on plan: centre, its width's axis, half sizes. */
function footprint(p: Placement) {
	const [w, , d] = itemSize(p.item);
	return {
		c: [p.x, p.z] as XZ,
		u: [Math.cos(p.yaw), -Math.sin(p.yaw)] as XZ,
		hw: (w * p.scale) / 2,
		hd: (d * p.scale) / 2
	};
}

/** How far a point lies outside a footprint (0 inside it). */
function discReach(f: ReturnType<typeof footprint>, c: XZ): number {
	const q: XZ = [c[0] - f.c[0], c[1] - f.c[1]];
	const n: XZ = [-f.u[1], f.u[0]];
	const qx = Math.max(0, Math.abs(q[0] * f.u[0] + q[1] * f.u[1]) - f.hw),
		qz = Math.max(0, Math.abs(q[0] * n[0] + q[1] * n[1]) - f.hd);
	return Math.hypot(qx, qz);
}

/** Every doorway on a floor, as the point just each side of it (a street door's, inside). */
export function doorways(inside: Interior, k: number): XZ[] {
	const floor = inside.floors[k]!;
	const site = siteOf(inside, floor);
	const mid: XZ = [
		floor.outline.reduce((s, q) => s + q[0], 0) / floor.outline.length,
		floor.outline.reduce((s, q) => s + q[1], 0) / floor.outline.length
	];
	const out: XZ[] = [];
	for (const w of site.walls) {
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		if (!l) continue;
		const u: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
		const n: XZ = [-u[1], u[0]];
		for (const g of w.gaps) {
			const m = (g.from + g.to) / 2;
			const c: XZ = [w.a[0] + u[0] * m, w.a[1] + u[1] * m];
			if (w.kind === 'outer') {
				const sgn = Math.sign((mid[0] - c[0]) * n[0] + (mid[1] - c[1]) * n[1]);
				out.push([c[0] + n[0] * sgn * (SKIN + 0.5), c[1] + n[1] * sgn * (SKIN + 0.5)]);
				continue;
			}
			const off = w.thickness / 2 + 0.45;
			for (const s of [1, -1]) out.push([c[0] + n[0] * off * s, c[1] + n[1] * off * s]);
		}
	}
	return out;
}

/** The floors to sweep: up to `each` of every archetype x plan the city's first `upTo` buildings have. */
export function byArchetype(
	layout: CityLayout,
	interior: (id: number) => Interior,
	each: number,
	upTo = Infinity
): { id: number; archetype: Archetype; k: number }[] {
	const seen = new Map<string, number>();
	const out: { id: number; archetype: Archetype; k: number }[] = [];
	for (let id = 0; id < Math.min(layout.buildings.length, upTo); id++) {
		const b = layout.buildings[id]!;
		if (b.depot) continue;
		interior(id).floors.forEach((floor, k) => {
			const key = `${b.archetype}|${floor.plan}`;
			const n = seen.get(key) ?? 0;
			if (n >= each) return;
			seen.set(key, n + 1);
			out.push({ id, archetype: b.archetype, k });
		});
	}
	return out;
}
