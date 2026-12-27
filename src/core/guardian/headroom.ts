/**
 * Room for the whole machine (#865). David found his Veritech parked in
 * Guardian on an office floor, its top half through the ceiling. The way in
 * was the transform: a fighter skims a roof closer than Guardian's legs are
 * long (its own shape lets it, #721), the press puts the soles under the roof,
 * and the ground under the soles was looked for from inside the roof's box,
 * which is never ground (core/gear heightAbove), so the street below the
 * building was. Nothing stopped it on the way down: from inside, the graze's
 * sphere leaves through the roof (and up is ignored) and the legs, deeper in
 * than their own reach, are not shoved.
 *
 * Three rules close it, engine-free, for every box a Guardian or Battloid
 * stands on:
 * - Buried legs stand on what they are buried in (`buriedTop`): a press low
 *   over a roof lands on the roof.
 * - A landing needs head-room for the machine's whole height (`roofOver`).
 * - A machine found inside (`insideAny`), or landed without head-room, is
 *   put on the nearest open ground outside (`openSpot`): the street, as a rule.
 *
 * A box is solid only up to its real top over a point (`topAt`), as the ground
 * query has it (collision/floor): a slanted roof (#3079) is ground at its
 * slant, never a ceiling over the machine standing on it.
 */
import { pastChamfer, topOn, type Box } from '../collision/proxy';
import { heightAbove } from '../gear/gear';
import { rotateVector, type Vec3 } from '../math';

/** The machine's height (m) over its soles: the pivot is the model's centre, so twice the pivot's height. */
export const bodyHeight = (footHeight: number): number => 2 * footHeight;

/** A box's footprint, and its vertical span, in the terms the checks below need. */
interface Plan {
	/** Its offset from the box's centre, along its own axes on plan (yaw only), or the world's for any other tilt. */
	local(x: number, z: number): { x: number; z: number };
	readonly hx: number;
	readonly hz: number;
	/** Whether an offset `local` gave is past its angled corners (#3353), their faces `grow` m out. */
	past(l: { x: number; z: number }, grow: number): boolean;
	readonly y0: number;
	/** Its highest top anywhere: over one point, ask `topAt`. */
	readonly y1: number;
	/** Its top over an offset `local` gave, slant and cuts and all; null where its cuts leave nothing. */
	top(l: { x: number; z: number }): number | null;
}

function plan(b: Box): Plan {
	const q = b.orientation;
	if (Math.abs(q.x) < 1e-9 && Math.abs(q.z) < 1e-9) {
		const yaw = 2 * Math.atan2(q.y, q.w);
		const c = Math.cos(yaw),
			s = Math.sin(yaw);
		return {
			local: (x, z) => {
				const dx = x - b.center.x,
					dz = z - b.center.z;
				return { x: dx * c - dz * s, z: dx * s + dz * c };
			},
			hx: b.half.x,
			hz: b.half.z,
			past: (l, grow) => pastChamfer(b, l.x, l.z, grow),
			y0: b.center.y - b.half.y,
			y1: b.center.y + b.half.y,
			top: (l) => {
				const t = topOn(b, l.x, l.z);
				return t === null ? null : b.center.y + t;
			}
		};
	}
	// Any other tilt: its world-aligned extent, generous (as heightAbove).
	const along = (v: Vec3) => {
		const r = rotateVector(q, v);
		return { x: Math.abs(r.x), y: Math.abs(r.y), z: Math.abs(r.z) };
	};
	const ax = along({ x: b.half.x, y: 0, z: 0 });
	const ay = along({ x: 0, y: b.half.y, z: 0 });
	const az = along({ x: 0, y: 0, z: b.half.z });
	const ry = ax.y + ay.y + az.y;
	return {
		local: (x, z) => ({ x: x - b.center.x, z: z - b.center.z }),
		hx: ax.x + ay.x + az.x,
		hz: ax.z + ay.z + az.z,
		past: () => false,
		y0: b.center.y - ry,
		y1: b.center.y + ry,
		top: () => b.center.y + ry
	};
}

/** On plan, `(x, z)` lies inside the box's footprint grown by `grow` m. */
function over(p: Plan, x: number, z: number, grow: number): boolean {
	const l = p.local(x, z);
	return Math.abs(l.x) < p.hx + grow && Math.abs(l.z) < p.hz + grow && !p.past(l, grow);
}

/** The box's top over `(x, z)`, its footprint grown by `grow` m; null off it. */
function topAt(p: Plan, x: number, z: number, grow = 0): number | null {
	return over(p, x, z, grow) ? p.top(p.local(x, z)) : null;
}

/**
 * The surface buried legs stand on: what `probe` (the soles' probe, a step
 * over them) is inside, if its top is still under the pivot `pivotY`, the
 * highest such; null when the probe is in nothing of the kind. A box over
 * the pivot too is no ground at all: the machine is inside it (`insideAny`).
 */
export function buriedTop(boxes: readonly Box[], probe: Vec3, pivotY: number): number | null {
	const top = pivotY - heightAbove(boxes, { x: probe.x, y: pivotY, z: probe.z });
	return Number.isFinite(top) && top > probe.y ? top : null;
}

/**
 * The underside of the lowest box over `(x, z)` that cuts into the space from
 * `from` up to `to` (m): a ceiling, a slab, a floor overhead. Null with clear
 * head-room.
 */
export function roofOver(
	boxes: readonly Box[],
	x: number,
	z: number,
	from: number,
	to: number
): number | null {
	let low: number | null = null;
	for (const b of boxes) {
		const p = plan(b);
		if (p.y1 <= from || p.y0 >= to) continue;
		const top = topAt(p, x, z);
		if (top === null || top <= from) continue;
		if (low === null || p.y0 < low) low = p.y0;
	}
	return low;
}

/** How far inside (m) a pivot must be for the machine to count as in a box, not grazing it. */
const INSIDE = 0.25;

/** Whether `p` lies inside any box, by more than INSIDE on plan: the machine's centre is in a solid. */
export function insideAny(boxes: readonly Box[], p: Vec3): boolean {
	for (const b of boxes) {
		const q = plan(b);
		if (p.y <= q.y0 || p.y >= q.y1) continue;
		const top = topAt(q, p.x, p.z, -INSIDE);
		if (top !== null && p.y < top) return true;
	}
	return false;
}

/** The search for open ground: rings this far apart (m), out to this far, this many spots a ring. */
const RING = 2;
const SEARCH = 400;
const SPOTS = 32;

/**
 * The nearest open ground to `(x, z)` (#865): a spot whose ground (the highest
 * surface under `floor` plus a step, `step`) has the machine's whole height
 * clear over it, `reach` m around it on plan (the legs'). Searched in rings
 * outward; null if there is none within SEARCH m.
 */
export function openSpot(
	boxes: readonly Box[],
	x: number,
	z: number,
	floor: number,
	step: number,
	height: number,
	reach: number
): { x: number; z: number; ground: number } | null {
	// Only what could stand in the way: boxes within the search on plan.
	const nearBoxes = boxes.filter((b) => over(plan(b), x, z, SEARCH + reach));
	const near = nearBoxes.map(plan);
	const probeY = floor + step;
	const open = (cx: number, cz: number) => {
		const g = probeY - heightAbove(nearBoxes, { x: cx, y: probeY, z: cz });
		if (!Number.isFinite(g)) return null;
		for (const p of near) {
			if (p.y1 <= g + step || p.y0 >= g + height) continue;
			if (!over(p, cx, cz, reach)) continue;
			// Over its own slant (#3079) it is what the spot stands on, or under it.
			const top = topAt(p, cx, cz);
			if (top !== null && top <= g + step) continue;
			return null;
		}
		return g;
	};
	for (let r = 0; r <= SEARCH; r += RING) {
		const n = r === 0 ? 1 : SPOTS;
		for (let k = 0; k < n; k++) {
			const a = (k / n) * 2 * Math.PI;
			const cx = x + r * Math.cos(a),
				cz = z + r * Math.sin(a);
			const g = open(cx, cz);
			if (g !== null) return { x: cx, z: cz, ground: g };
		}
	}
	return null;
}
