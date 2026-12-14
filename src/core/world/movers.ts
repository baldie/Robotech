/**
 * Moving solids (#1016): world boxes that move, today the trams' cars
 * (core/city/trams). The one world (core/world/world) is built once and
 * stands still; a moving solid is the same kind of box, tagged with its
 * layers (LAYER.MOVING among them), placed afresh each fixed step from the
 * run's clock, so every system that meets the world meets it too: the
 * pilot's step (onfoot stepPilot, through the run's foot path), the contact
 * step's world (contact.ts `resolve`, its `movers`), and the camera's walls.
 *
 * Anything standing on a solid that `carries` (a car's floor or roof) is
 * carried with its mover, step by step: the pilot, a supply, an item put
 * down (`carried`). Engine-free.
 *
 * A mover with a room inside (a tram car) says so with its `cabins` (#1137):
 * anything inside one, on its feet or in the air, is carried with it, so a
 * pilot mid-air in a car is never left behind for its rear wall to sweep
 * into; and nobody aboard (in a cabin, or on a carrying top) may jump.
 */
import type { Box } from '../collision/proxy';
import { localTop } from '../collision/proxy';
import { rotateVector, type Vec3 } from '../math';
import type { WorldBox } from './world';

/** A box of a moving solid, placed for one moment. */
export interface MovingSolid extends WorldBox {
	/** Whatever stands on its top moves with it. */
	readonly carries: boolean;
	/** Which mover it belongs to: an index into its frame's `at`. */
	readonly mover: number;
}

/**
 * The room inside a mover (#1137): an upright box from its floor's top to its
 * ceiling, between its walls' inner faces. Its mover as `MovingSolid.mover`.
 */
export interface Cabin {
	readonly box: Box;
	readonly mover: number;
}

/** Every mover at one moment: where each is, and their solids (and rooms, if any) placed there. */
export interface MoverFrame {
	readonly at: readonly Vec3[];
	readonly solids: readonly MovingSolid[];
	readonly cabins?: readonly Cabin[];
}

/** No movers. */
export const NO_MOVERS: MoverFrame = { at: [], solids: [] };

/** How far (m) a body's base may be from a carrying top and still stand on it. */
export const STAND_ON = 0.06;

/** The top of `b` over world (x, z), if (x, z) is on its footprint. */
function topOver(b: Box, x: number, z: number): number | null {
	const q = b.orientation;
	const l = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{
			x: x - b.center.x,
			y: 0,
			z: z - b.center.z
		}
	);
	if (Math.abs(l.x) > b.half.x || Math.abs(l.z) > b.half.z) return null;
	return b.center.y + localTop(b, l.x, l.z);
}

/**
 * How far a body standing at `p` (its base: soles, or a supply's ground) is
 * carried from `was` to `now`: by its mover, if it stands on a carrying
 * solid of `was` (or is up to `reach` m over one: a pilot mid-jump in a car
 * keeps the car's way); else not at all.
 */
export function carried(was: MoverFrame, now: MoverFrame, p: Vec3, reach = 0): Vec3 | null {
	// Inside a cabin, at any height: its mover carries it (#1137).
	const room = cabinAt(was, p);
	if (room) return moved(was, now, room.mover);
	let best: MovingSolid | null = null;
	let gap = Infinity;
	for (const s of was.solids) {
		if (!s.carries) continue;
		const top = topOver(s.box, p.x, p.z);
		if (top === null) continue;
		const over = p.y - top;
		if (over < -STAND_ON || over > Math.max(STAND_ON, reach) || Math.abs(over) >= gap) continue;
		gap = Math.abs(over);
		best = s;
	}
	return best ? moved(was, now, best.mover) : null;
}

/** How far `mover` went from `was` to `now`; null for not at all. */
function moved(was: MoverFrame, now: MoverFrame, mover: number): Vec3 | null {
	const a = was.at[mover],
		b = now.at[mover];
	if (!a || !b) return null;
	const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
	return d.x === 0 && d.y === 0 && d.z === 0 ? null : d;
}

/** The cabin `p` (a body's base) is inside, soles on its floor or over it, or null (#1137). */
export function cabinAt(frame: MoverFrame, p: Vec3): Cabin | null {
	for (const c of frame.cabins ?? []) {
		const b = c.box;
		if (p.y < b.center.y - b.half.y - STAND_ON || p.y > b.center.y + b.half.y) continue;
		if (topOver(b, p.x, p.z) !== null) return c;
	}
	return null;
}

/**
 * Whether a body at `p` is aboard a mover (#1137): inside one of its cabins,
 * or standing on a top that carries. Aboard, the pilot does not jump.
 */
export function aboard(frame: MoverFrame, p: Vec3): boolean {
	if (cabinAt(frame, p)) return true;
	return frame.solids.some((s) => {
		if (!s.carries) return false;
		const top = topOver(s.box, p.x, p.z);
		return top !== null && Math.abs(p.y - top) <= STAND_ON;
	});
}

/** `p` carried from `was` to `now`, or `p` itself. */
export function carry<P extends Vec3>(was: MoverFrame, now: MoverFrame, p: P, reach = 0): P {
	const d = carried(was, now, p, reach);
	return d ? { ...p, x: p.x + d.x, y: p.y + d.y, z: p.z + d.z } : p;
}

/** The moving solids with any bit of `mask` within `reach` of (x, z) on plan, between y0 and y1. */
export function solidsNear(
	frame: MoverFrame,
	x: number,
	z: number,
	reach: number,
	mask: number,
	y0 = -Infinity,
	y1 = Infinity
): WorldBox[] {
	const out: WorldBox[] = [];
	for (const s of frame.solids) {
		if ((s.layers & mask) === 0) continue;
		const b = s.box;
		const hx = Math.abs(b.half.x) + Math.abs(b.half.z);
		if (Math.abs(b.center.x - x) > hx + reach || Math.abs(b.center.z - z) > hx + reach) continue;
		if (b.center.y + b.half.y < y0 || b.center.y - b.half.y > y1) continue;
		out.push(s);
	}
	return out;
}

/** `solidsNear`'s boxes. */
export function boxesOfMovers(
	frame: MoverFrame,
	x: number,
	z: number,
	reach: number,
	mask: number,
	y0?: number,
	y1?: number
): Box[] {
	return solidsNear(frame, x, z, reach, mask, y0, y1).map((e) => e.box);
}
