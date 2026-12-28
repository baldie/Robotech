/**
 * The Earth town's homes as buildings (#2912): each worn house of ./homePlans
 * as a walk-in pre-built building (core/city/prefabs `Prefab`), so its model,
 * its solids, its ruin and its fall are the city's own code. Its walls' box is
 * its last part, the one its inside fills (./homeInterior); its roof's slants,
 * porch and garage are parts of their own, less what a hurt one has lost.
 *
 * In the pack's frame, at our scale. Data and arithmetic only.
 */
import { KERB } from '../city/ground';
import type { Prefab, PrefabBox } from '../city/prefabs';
import type { Rect } from '../city/layout';
import {
	HOME_HOLES,
	HOME_IDS,
	HOME_PLANS,
	HOME_SCALE,
	footOf,
	kindOf,
	solidsOf,
	type HomeId
} from './homePlans';

const IDS: ReadonlySet<string> = new Set(HOME_IDS);
/** Whether a pre-built building's `id` is a home's (#2912). */
export const isHomeId = (id: string): id is HomeId => IDS.has(id);

/** Our ground floor's top (core/city/interior GROUND): a hand over the paving's. Asked for, not kept: ./ground and this load each other. */
const floorTop = () => KERB + 0.05;
/** Over a top storey's ceiling, the slab its walls rise to (core/city/interior SLAB). */
const LID = 0.3;

const mm = (v: number) => Math.round(v * 1000) / 1000;
/** A rect of the plan, at our scale. */
export const scaled = (r: Rect): Rect => ({
	x0: mm(r.x0 * HOME_SCALE),
	x1: mm(r.x1 * HOME_SCALE),
	z0: mm(r.z0 * HOME_SCALE),
	z1: mm(r.z1 * HOME_SCALE)
});

/** How high the model's y = 0 stands, so its ground floor is at ours. */
export const homeSeat = (id: HomeId): number =>
	mm(floorTop() - HOME_PLANS[kindOf(id)].storeys[0]!.y * HOME_SCALE);

function make(id: HomeId): Prefab {
	const plan = HOME_PLANS[kindOf(id)];
	const seat = homeSeat(id);
	/** A height of the plan over the seat, never under the ground. */
	const up = (y: number) => mm(Math.max(-seat, y * HOME_SCALE));
	const parts = solidsOf(id).map((s): PrefabBox => ({
		...scaled(s),
		y0: up(s.y0),
		y1: up(s.y1),
		solidOnly: true,
		...(s.outlying ? { outlying: true as const } : {}),
		...(s.slope ? { slope: { side: s.slope.side, drop: mm(s.slope.drop * HOME_SCALE) } } : {})
	}));
	const body: PrefabBox = {
		...scaled(plan.body),
		y0: -seat,
		y1: mm(plan.storeys.at(-1)!.ceiling * HOME_SCALE + LID)
	};
	return {
		foot: scaled(footOf(id)),
		// What stands on the ground first, as every building's.
		parts: [...parts.sort((p, q) => p.y0 - q.y0), body],
		color: 2,
		inset: 0.3,
		slack: { along: 0, deep: 0 },
		// Nothing of the city's is drawn for it, near or far: its windows are see-through.
		standIn: [],
		enter: { scale: HOME_SCALE, doors: [] },
		seat
	};
}

const made = new Map<HomeId, Prefab>();
/** Home `id` as the city builds it. */
export function homePrefab(id: HomeId): Prefab {
	let p = made.get(id);
	if (!p) made.set(id, (p = make(id)));
	return p;
}

/** What is open over a hurt home's top storey, at our scale, or null. */
export const homeHole = (id: HomeId): Rect | null => {
	const r = HOME_HOLES[id];
	return r ? scaled(r) : null;
};
