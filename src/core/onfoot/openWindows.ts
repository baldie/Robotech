/**
 * Broken windows as ways in (#2896, the Earth town; #3389, Macross City too):
 * the pilot climbs through one, and the hand blaster's round flies through it.
 * A building's outer wall is solid across its windows (core/city/interior: only
 * doors are cut), so the opening is cut here, from the panes the run holds
 * broken (`Run.broken`).
 *
 * A home of the Earth town has no glass to break: its broken windows are open
 * from the start (`Pane.open`, #3493), its boarded ones are no pane at all.
 *
 * Only where the rules hand over the panes (`RunRules.windows`).
 */
import type { Pane } from '../city/glass';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { FootSurroundings } from './exit';

export const OPENING = {
	/**
	 * The opening runs this far (m) over the glass: a house's window is a hand
	 * lower than the pilot's headroom, and the helmet may brush its head.
	 */
	over: 0.15,
	/** A wall is no thicker than this either side of its middle (m): never a whole building's shell. */
	thin: 0.3,
	/** A pane stands within this (m) of the wall it is cut in. */
	onWall: 0.1,
	/**
	 * A sill this high (m) over the foot of its wall is jumped onto, never strolled over
	 * (`PILOT.stepUp`): whoever stands on it means to go through, however far down it is
	 * outside (`Box.sill`, #4506). Under it, a pane down to the floor keeps its edge.
	 */
	climbed: 0.5
} as const;

/** A hole in a building's roof (#3544): on plan, and how high the flat top of its shell is there. */
export interface RoofHole {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly y: number;
}

/** The panes a place's broken windows open, looked up on plan. */
export interface PaneIndex {
	readonly all: readonly Pane[];
	/**
	 * Doorways with no door in them (#3498, the Earth town's homes): a round from
	 * out in the street goes in at one, where the building is still its shell to
	 * it. The pilot needs none: near enough to walk in, its inside stands there.
	 */
	readonly doors?: readonly Pane[];
	/** The holes in its roofs (#3544, the Earth town's hurt homes), for a round from out there as `doors` are. */
	readonly roofs?: readonly RoofHole[];
	/** The panes any of whose glass may be within `reach` of (x, z). */
	near(x: number, z: number, reach: number): readonly Pane[];
}

/** Whether somebody, or a round, can go through `pane`: its glass is among the `broken`, or it never had any. */
export const standsOpen = (pane: Pane, broken: ReadonlySet<string> | null): boolean =>
	!!pane.open || !!broken?.has(pane.id);

/** Grid cell (m) the panes are kept in on plan. */
const CELL = 8;

export function paneIndex(all: readonly Pane[]): PaneIndex {
	const grid = new Map<string, Pane[]>();
	const cell = (v: number) => Math.floor(v / CELL);
	let widest = 0;
	for (const p of all) {
		widest = Math.max(widest, p.width);
		const key = `${cell(p.x)},${cell(p.z)}`;
		const list = grid.get(key);
		if (list) list.push(p);
		else grid.set(key, [p]);
	}
	return {
		all,
		near(x, z, reach) {
			const r = reach + widest / 2;
			const out: Pane[] = [];
			for (let cx = cell(x - r); cx <= cell(x + r); cx++)
				for (let cz = cell(z - r); cz <= cell(z + r); cz++)
					for (const p of grid.get(`${cx},${cz}`) ?? [])
						if (Math.hypot(p.x - x, p.z - z) <= reach + p.width / 2) out.push(p);
			return out;
		}
	};
}

/**
 * `paneIndex` over a whole city (#3389), whose panes are too many to find
 * ahead: a building's are found the first time somebody is near its `lots`
 * rect, and kept. `panesOf`: a building's panes, by its index there.
 */
export function lazyPaneIndex(
	lots: readonly {
		readonly x0: number;
		readonly x1: number;
		readonly z0: number;
		readonly z1: number;
	}[],
	panesOf: (building: number) => readonly Pane[]
): PaneIndex {
	const made = new Map<number, PaneIndex>();
	const of = (id: number): PaneIndex => {
		let index = made.get(id);
		if (!index) made.set(id, (index = paneIndex(panesOf(id))));
		return index;
	};
	return {
		get all() {
			return lots.flatMap((_, id) => of(id).all);
		},
		near(x, z, reach) {
			const out: Pane[] = [];
			lots.forEach((l, id) => {
				if (x > l.x0 - reach && x < l.x1 + reach && z > l.z0 - reach && z < l.z1 + reach)
					out.push(...of(id).near(x, z, reach));
			});
			return out;
		}
	};
}

/** `box` with `pane`'s opening cut through it: what is left either side, under and over; null if it is not its wall. */
function cutOne(box: Box, pane: Pane, over: number): Box[] | null {
	const { center: c, half, orientation: q } = box;
	if (Math.abs(q.x) > 1e-9 || Math.abs(q.z) > 1e-9) return null;
	// The box's own x on plan (Babylon's yaw: x to (cos, -sin), z to (sin, cos)).
	const cos = q.w * q.w - q.y * q.y,
		sin = 2 * q.w * q.y;
	const [ux, uz] = pane.along;
	const byX = Math.abs(ux * cos - uz * sin) > 0.999;
	if (!byX && Math.abs(ux * sin + uz * cos) < 0.999) return null;
	const long = byX ? half.x : half.z;
	const thick = byX ? half.z : half.x;
	if (thick > OPENING.thin) return null;
	const dx = pane.x - c.x,
		dz = pane.z - c.z;
	if (Math.abs(dx * pane.out[0] + dz * pane.out[1]) > thick + OPENING.onWall) return null;
	// Along the wall and up it, from the box's middle.
	const u = dx * ux + dz * uz;
	const u0 = Math.max(-long, u - pane.width / 2),
		u1 = Math.min(long, u + pane.width / 2);
	const y0 = Math.max(-half.y, pane.y - pane.height / 2 - c.y),
		y1 = Math.min(half.y, pane.y + pane.height / 2 + over - c.y);
	if (u1 - u0 < 1e-6 || y1 - y0 < 1e-6) return null;
	const out: Box[] = [];
	const piece = (a0: number, a1: number, b0: number, b1: number, sill = false) => {
		if (a1 - a0 < 1e-6 || b1 - b0 < 1e-6) return;
		const a = (a0 + a1) / 2,
			h = (a1 - a0) / 2;
		out.push({
			center: { x: c.x + ux * a, y: c.y + (b0 + b1) / 2, z: c.z + uz * a },
			half: { x: byX ? h : half.x, y: (b1 - b0) / 2, z: byX ? half.z : h },
			orientation: q,
			...(sill ? { sill: true as const } : {})
		});
	};
	piece(-long, u0, -half.y, half.y);
	piece(u1, long, -half.y, half.y);
	piece(u0, u1, -half.y, y0, y0 + half.y > OPENING.climbed);
	piece(u0, u1, y1, half.y);
	return out;
}

/** `boxes` with an opening cut through each wall one of `open` stands in. The same list with none. */
export function cutOpenings(
	boxes: readonly Box[],
	open: readonly Pane[],
	over: number = OPENING.over
): readonly Box[] {
	let out = boxes;
	for (const pane of open) out = out.flatMap((b) => cutOne(b, pane, over) ?? [b]);
	return out;
}

/** `world` with its broken windows open: itself with none broken. */
export function openWindows(
	world: FootSurroundings,
	index: PaneIndex,
	broken: ReadonlySet<string> | null
): FootSurroundings {
	if (!broken?.size) return world;
	return {
		near(x, z, reach, y0, y1) {
			const open = index.near(x, z, reach).filter((p) => standsOpen(p, broken));
			return cutOpenings(world.near(x, z, reach, y0, y1), open);
		}
	};
}

/** Where the line from `from` along unit `dir` passes through `pane`'s glass (m), or null. */
export function crossesPane(pane: Pane, from: Vec3, dir: Vec3): number | null {
	const [ox, oz] = pane.out;
	const toward = dir.x * ox + dir.z * oz;
	if (Math.abs(toward) < 1e-6) return null;
	const t = ((pane.x - from.x) * ox + (pane.z - from.z) * oz) / toward;
	if (t < 0) return null;
	const u =
		(from.x + dir.x * t - pane.x) * pane.along[0] + (from.z + dir.z * t - pane.z) * pane.along[1];
	if (Math.abs(u) > pane.width / 2) return null;
	return Math.abs(from.y + dir.y * t - pane.y) > pane.height / 2 ? null : t;
}

/** Whether `at`, on a building's shell, is at one of the holes in its roof. */
export const atRoofHole = (roofs: readonly RoofHole[], at: Vec3): boolean =>
	roofs.some(
		(r) => Math.abs(at.y - r.y) < 1e-3 && at.x > r.x0 && at.x < r.x1 && at.z > r.z0 && at.z < r.z1
	);
