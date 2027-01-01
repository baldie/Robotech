/**
 * What has become of a town since a map of it was made (#4470): whether all that has happened
 * is that some props have left it, so those can be taken out of the map, or something else has
 * (a house down, a garage door open, a wall sunk, a prop back for a new run) and it has to be
 * made from nothing. Engine-free, no clock: it goes by what the world holds, and nothing else.
 */
import type { World, WorldBox } from '../world/world';

/** A town as it stood when something was made of it. */
export interface TownMark {
	/** The buildings that were down, in order. */
	readonly down: readonly number[];
	/** What had left it (`World.gone` is one set that each run fills afresh). */
	readonly gone: ReadonlySet<unknown>;
	/** Which look at its boxes it was (`lookAt`). */
	readonly look: number;
}

/** How each box of a world stood when last looked at, and the look that found it there. */
interface Looks {
	readonly stood: Float64Array;
	readonly since: Int32Array;
	last: number;
}
const looks = new WeakMap<World, Looks>();
const EACH = 10;

/** Looks over every box of `world`, for any that has moved, turned or changed size since the last look. Gives this look's number. */
export function lookAt(world: World): number {
	const { boxes } = world;
	let had = looks.get(world);
	const first = !had;
	if (!had)
		looks.set(
			world,
			(had = {
				stood: new Float64Array(boxes.length * EACH),
				since: new Int32Array(boxes.length),
				last: 0
			})
		);
	const { stood, since } = had;
	const look = had.last + 1;
	let moved = false;
	for (let k = 0, i = 0; k < boxes.length; k++, i += EACH) {
		const { center: c, half: h, orientation: q } = boxes[k]!.box;
		if (
			!first &&
			stood[i] === c.x &&
			stood[i + 1] === c.y &&
			stood[i + 2] === c.z &&
			stood[i + 3] === h.x &&
			stood[i + 4] === h.y &&
			stood[i + 5] === h.z &&
			stood[i + 6] === q.x &&
			stood[i + 7] === q.y &&
			stood[i + 8] === q.z &&
			stood[i + 9] === q.w
		)
			continue;
		stood[i] = c.x;
		stood[i + 1] = c.y;
		stood[i + 2] = c.z;
		stood[i + 3] = h.x;
		stood[i + 4] = h.y;
		stood[i + 5] = h.z;
		stood[i + 6] = q.x;
		stood[i + 7] = q.y;
		stood[i + 8] = q.z;
		stood[i + 9] = q.w;
		since[k] = look;
		moved = true;
	}
	if (moved) had.last = look;
	return had.last;
}

/** `world` as it stands, with the buildings `down`. */
export const markOf = (world: World, down: readonly number[]): TownMark => ({
	down,
	gone: new Set(world.gone),
	look: lookAt(world)
});

const byProp = new WeakMap<World, ReadonlyMap<unknown, readonly WorldBox[]>>();
/** `world`'s boxes by the prop they are of, found once. */
function propBoxes(world: World): ReadonlyMap<unknown, readonly WorldBox[]> {
	let found = byProp.get(world);
	if (!found) {
		const all = new Map<unknown, WorldBox[]>();
		for (const e of world.boxes) {
			if (!e.placement) continue;
			const had = all.get(e.placement);
			if (had) had.push(e);
			else all.set(e.placement, [e]);
		}
		byProp.set(world, (found = all));
	}
	return found;
}

/**
 * The boxes that have left `world` between `was` and `now`, when that is all that has happened
 * to it. Null when anything else has: a building down or back up, a prop back, or a box that
 * is still there (a fallen building's are not) not where it was or as it was.
 */
export function wentSince(world: World, was: TownMark, now: TownMark): readonly WorldBox[] | null {
	const { down } = now;
	if (down.length !== was.down.length || down.some((id, k) => id !== was.down[k])) return null;
	for (const p of was.gone) if (!now.gone.has(p)) return null;
	if (now.look > was.look) {
		const { since } = looks.get(world)!;
		for (let k = 0; k < since.length; k++) {
			if (since[k]! <= was.look) continue;
			const { building, placement } = world.boxes[k]!;
			if (building !== undefined && down.includes(building)) continue;
			if (!placement || !now.gone.has(placement)) return null;
		}
	}
	const props = propBoxes(world);
	const went: WorldBox[] = [];
	for (const p of now.gone) if (!was.gone.has(p)) went.push(...(props.get(p) ?? []));
	return went;
}

/** A prop's box on its own, and no part of a house or of a rock: what can be taken out of a map by itself. */
export const standsAlone = (e: WorldBox): boolean =>
	!!e.placement && e.building === undefined && !e.plan;
