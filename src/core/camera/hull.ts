/**
 * The camera kept inside the SDF-1's hold in Macross City (#954). David's
 * screenshot: the Veritech parked by a long wall, the seat swung toward it,
 * and a third of the frame was space and the Earth.
 *
 * Why the box clip of #864 let it through: the city's lens has its near plane
 * 2.5 m out (CAMERA_NEAR), but the boom stopped only 1.5 m short of a wall,
 * and that 1.5 m is measured along the boom, so at a grazing angle the eye
 * sat almost on the wall. Either way the near plane sliced the hull, and the
 * hull is drawn from inside only.
 *
 * So the hold is a volume, not boxes: `depth` is how far a point is inside it,
 * to the nearest wall, floor or ceiling. The camera keeps its lens's
 * clearance (the distance to the near plane's farthest corner, and a pad) from
 * every face, measured square to the face, not along the boom. Bounds-driven:
 * the shape comes from the layout's bounds and a corner radius, so a reshaped
 * hull (#672's rounded corners) only hands in a different `HullVolume`.
 *
 * Engine-free. main.ts uses it in the city only, never in space; it is off
 * with the boom clip's kill switch, `?camclip=off`.
 */
import type { BoomCast, ChaseView } from './chase';
import { CITY, type CityLayout } from '../city/layout';
import { TUNNEL, tunnelFloor, tunnelPlan, type Tunnel } from '../city/tunnel';
import type { Vec3 } from '../math';
import { bunkersOf, roomAir, type Bunker } from '../city/bunker';
import { hullFaces, wallDepth, type Hull, type HullWall } from '../city/hull';
import { CAMERA_FOV, CAMERA_NEAR } from '../sdf1';
import type { SpacyHangar } from '../city/spacyHangar';
import type { SpacyPassage } from '../city/spacyPassage';
import { localeOf, SDF1_HOLD, type Locale } from '../world/locale';

/** The near clip on foot (m, render/city/footStage): a wall at arm's length must still draw. */
export const FOOT_NEAR = 0.1;

/**
 * The near clip in Guardian/Battloid in the city (m, #4579): close enough that
 * a wall behind or beside the machine never slices into a building or forces a
 * wide fade band that hides the machine. Space keeps CAMERA_NEAR (2.5 m).
 */
export const CLOSE_NEAR = 0.5;

/** A closed interior: how far `p` is inside it, metres; negative outside. */
export interface HullVolume {
	/**
	 * Metres from `p` to the nearest face, positive inside. Never more than
	 * the true distance inside (the boom's march trusts it to step that far).
	 */
	depth(p: Vec3): number;
}

/** The hold's interior: a prism, a rounded rectangle on plan from floor to ceiling. */
export interface HoldShape {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly floor: number;
	/** Infinity over an open place: nothing to stop at. */
	readonly ceiling: number;
	/** The plan's corner radius, metres: 0 square (today's hold), #672 rounds them. */
	readonly corner: number;
}

/**
 * Macross City's hold as the craft meets it (core/city/biome holdSlabs): the
 * -x end wall, the window wall's sill and frame at +x, the long walls, the
 * street's slab and the ceiling girders' undersides. Another `place`
 * (core/world/locale) has its own ground's edges, and no ceiling without a shell.
 */
export function cityHold(corner = 0, place: Locale = SDF1_HOLD): HoldShape {
	const { ground, windowDepth, shell } = place;
	return {
		x0: ground.x0,
		x1: ground.x1 - windowDepth,
		z0: ground.z0,
		z1: ground.z1,
		floor: 0,
		ceiling: shell ? CITY.ceiling - CITY.girderDepth : Infinity,
		corner
	};
}

/** The hold as a volume: exact distance inside (a rounded box's), a bound outside. */
export function holdVolume(s: HoldShape): HullVolume {
	const cx = (s.x0 + s.x1) / 2;
	const cz = (s.z0 + s.z1) / 2;
	const hx = (s.x1 - s.x0) / 2;
	const hz = (s.z1 - s.z0) / 2;
	const r = Math.max(0, Math.min(s.corner, hx, hz));
	return {
		depth(p) {
			const qx = Math.abs(p.x - cx) - (hx - r);
			const qz = Math.abs(p.z - cz) - (hz - r);
			const out = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
			const plan = r - out;
			return Math.min(plan, p.y - s.floor, s.ceiling - p.y);
		}
	};
}

/**
 * Flat open ground at `floor` with no walls and no ceiling (#4567): keeps a
 * flying camera above the ground plane everywhere on plan, past a locale's
 * horizontal ground bounds where no wall stands.
 */
export function floorVolume(floor = 0): HullVolume {
	return { depth: (p) => p.y - floor };
}

/** On along a face from where a search starts, and back. */
const WAYS = [1, -1] as const;

/**
 * The hold with the hull's rounded corners and bulges (#672) cut out of it
 * (#1401). David, 2026-12-14: "camera is still extending beyond sdf1 hull".
 * The hold's own shape has straight long walls, but since #672 a corner
 * rounds 150 m in and a bulge stands up to 120 m off its wall, each a face
 * drawn floor to ceiling from the city's side only (render/city/build): an
 * eye behind one kept the box's clearance and drew space through it.
 *
 * The faces are the polylines render/city/build draws (core/city/hull
 * hullFaces), so the volume is what is drawn: the depth is the nearer of the
 * hold's and the signed distance on plan to those polylines (exact, as the
 * faces stand floor to ceiling), negative behind a face. A face too far off
 * to matter is skipped by a cheap bound first, so mid-city costs no more.
 */
export function hullEdgeVolume(hold: HullVolume, hull: Hull | null | undefined): HullVolume {
	if (!hull) return hold;
	const faces = hullFaces(hull).map((f) => {
		const xs = f.points.map((q) => q.x);
		const ds = f.points.map((q) => q.depth);
		const rises = xs.every((x, i) => !i || x >= xs[i - 1]!);
		return {
			wall: f.wall as HullWall,
			xs,
			ds,
			/** Its points in the order of x: a search may start at the nearest of them. */
			rises,
			x0: Math.min(...xs),
			x1: Math.max(...xs),
			deepest: Math.max(...ds)
		};
	});
	return {
		depth(p) {
			let best = hold.depth(p);
			for (const f of faces) {
				const w = wallDepth(f.wall, p.z);
				const gapX = Math.max(f.x0 - p.x, 0, p.x - f.x1);
				// No point of the face is nearer than this; positive, the point is not behind it.
				const lower = Math.max(w - f.deepest, gapX);
				if (lower > 0 && (best <= 0 || lower >= best)) continue;
				let near = Infinity;
				let behind = false;
				const { xs, ds } = f;
				// From the piece at this x out both ways, to where none can be nearer (#4032): a face
				// has some hundred pieces, and the camera asks this for every step of its boom.
				let mid = 1;
				if (f.rises)
					for (let hi = xs.length - 1; mid < hi;) {
						const half = (mid + hi) >> 1;
						if (xs[half]! < p.x) mid = half + 1;
						else hi = half;
					}
				for (const step of WAYS)
					for (let i = step > 0 ? mid : mid - 1; i >= 1 && i < xs.length; i += step) {
						const ax = xs[i - 1]!,
							aw = ds[i - 1]!,
							bx = xs[i]!,
							bw = ds[i]!;
						if (Math.min(ax, bx) - p.x > near || p.x - Math.max(ax, bx) > near) {
							if (f.rises) break;
							continue;
						}
						const ex = bx - ax,
							ew = bw - aw;
						const l2 = ex * ex + ew * ew;
						const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - ax) * ex + (w - aw) * ew) / l2)) : 0;
						near = Math.min(near, Math.hypot(p.x - (ax + ex * t), w - (aw + ew * t)));
						// Behind the face: under the polyline where it spans this x.
						const lo = Math.min(ax, bx),
							hi = Math.max(ax, bx);
						if (p.x >= lo && p.x <= hi && hi > lo) {
							const face = aw + ((p.x - ax) / (bx - ax)) * (bw - aw);
							if (w < face) behind = true;
						}
					}
				best = Math.min(best, behind ? -near : near);
			}
			return best;
		}
	};
}

/**
 * The hold with the tunnel's air (#671, core/city/tunnel): inside either, by
 * the deeper of the two, which never overstates the union's depth. The
 * tunnel's air is wall to wall from its road up to the street, the whole
 * trench long; over the covered stretch its top is the roof's underside.
 */
export function tunnelVolume(hold: HullVolume, tunnel: Tunnel | null | undefined): HullVolume {
	if (!tunnel) return hold;
	const plan = tunnelPlan(tunnel);
	const [w, e] = tunnel.mouths;
	// The roof's underside, under the street by the slab.
	const roof = -TUNNEL.roof;
	return {
		depth(p) {
			const inHold = hold.depth(p);
			const across = Math.min(p.z - plan.z0, plan.z1 - p.z);
			const along = Math.min(p.x - plan.x0, plan.x1 - p.x);
			// The roof (the street's slab over the covered stretch): how far off it, from any side.
			const dx = Math.max(w.portal - p.x, 0, p.x - e.portal);
			const dy = Math.max(roof - p.y, 0, p.y);
			const toRoof = dx > 0 || p.y > 0 ? Math.hypot(dx, dy) : roof - p.y;
			// The floor: the ramp's step over a mouth, the road under the roof.
			const floor = tunnelFloor(tunnel, p.x, p.z, p.y);
			const air = Math.min(across, along, p.y - floor, toRoof);
			return Math.max(inHold, air);
		}
	};
}

/**
 * The hold with the depots' bunkers' rooms (#1074, core/city/bunker): inside
 * either, by the deeper, as `tunnelVolume`. A room's air is its walls' insides
 * from its floor up to its ceiling, the street; over the stair's well the
 * ceiling is open into the blockhouse, so there it is how far to the well's
 * edge, never more than the true distance to the slab round it.
 */
export function bunkerVolume(hold: HullVolume, bunkers: readonly Bunker[]): HullVolume {
	if (!bunkers.length) return hold;
	const rooms = bunkers.map((b) => ({ b, air: roomAir(b) }));
	return {
		depth(p) {
			let best = hold.depth(p);
			for (const { b, air } of rooms) {
				const across = Math.min(p.x - air.x0, air.x1 - p.x, p.z - air.z0, air.z1 - p.z);
				if (across <= best) continue;
				const w = b.pit;
				const inWell = Math.min(p.x - w.x0, w.x1 - p.x, p.z - w.z0, w.z1 - p.z);
				const toCeiling =
					inWell > 0 ? Math.hypot(inWell, Math.max(0, b.ground - p.y)) : b.ground - p.y;
				best = Math.max(best, Math.min(across, p.y - b.deep, toCeiling));
			}
			return best;
		}
	};
}

/**
 * The hold with the U.N. Spacy hangar's shaft and hall (#1258, core/city/spacyHangar):
 * inside any, by the deepest, as `tunnelVolume`. The shaft is open at its head
 * to the hold and at its foot to the hall, so in it the depth is how far to
 * its walls; in the hall, under the shaft's opening, how far to the opening's edge.
 */
export function spacyVolume(
	hold: HullVolume,
	hangars: SpacyHangar | readonly SpacyHangar[] | null | undefined
): HullVolume {
	if (!hangars) return hold;
	if (Array.isArray(hangars))
		return (hangars as readonly SpacyHangar[]).reduce((v, h) => spacyVolume(v, h), hold);
	const h = hangars as SpacyHangar;
	const p = h.pad,
		r = h.hall;
	return {
		depth(q) {
			let best = hold.depth(q);
			const inShaft = Math.min(q.x - p.x0, p.x1 - q.x, q.z - p.z0, p.z1 - q.z);
			if (inShaft > best && q.y >= h.ceiling && q.y <= h.ground) best = inShaft;
			// Over the shaft's mouth (#2419) the street is a hole, not a floor: the
			// nearest of it is the lip's edge, as the hall's ceiling is under it. Near
			// the street only, and never past the hold's other faces there.
			const over = q.y - h.ground;
			if (inShaft > 0 && over > 0 && over < inShaft) {
				const lip = Math.hypot(inShaft, over);
				const rest = hold.depth({ x: q.x, y: h.ground + inShaft, z: q.z });
				best = Math.max(best, Math.min(lip, rest));
			}
			const across = Math.min(q.x - r.x0, r.x1 - q.x, q.z - r.z0, r.z1 - q.z);
			if (across > best && q.y < h.ceiling + 0.01) {
				const toCeiling =
					inShaft > 0 ? Math.hypot(inShaft, Math.max(0, h.ceiling - q.y)) : h.ceiling - q.y;
				best = Math.max(best, Math.min(across, q.y - h.floor, toCeiling));
			}
			return best;
		}
	};
}

/**
 * A city's whole hold as the camera meets it: its place's (core/world/locale), less its hull's
 * corners and bulges (#672, #1401), its tunnel's air (#671), its depots'
 * bunkers' rooms (#1074) and the U.N. Spacy hangar (#1258).
 * render/city/biome hands main.ts this; the cutscenes' checks (#1126) build the same.
 */
export function cityVolume(layout: CityLayout): HullVolume {
	return passageVolume(
		spacyVolume(
			bunkerVolume(
				tunnelVolume(
					hullEdgeVolume(holdVolume(cityHold(0, localeOf(layout))), layout.hull),
					layout.tunnel
				),
				bunkersOf(layout).map((e) => e.bunker)
			),
			layout.spacyHangars
		),
		(layout.spacyHangars ?? []).flatMap((h) => (h.passage ? [h.passage] : []))
	);
}

/**
 * The hold with each passage down to its hangar (#1773, core/city/spacyPassage):
 * inside any of its volumes (the door's slot, the corridor, the well, the
 * exit) by how far to that volume's walls, as `tunnelVolume` takes the deeper.
 * Where two volumes meet this understates the depth, never overstates it.
 */
export function passageVolume(hold: HullVolume, passages: readonly SpacyPassage[]): HullVolume {
	if (!passages.length) return hold;
	const vols = passages.flatMap((p) => [p.slot, ...p.air]);
	return {
		depth(q) {
			let best = hold.depth(q);
			for (const v of vols) {
				const d = Math.min(q.x - v.x0, v.x1 - q.x, q.z - v.z0, v.z1 - q.z, q.y - v.y0, v.y1 - q.y);
				if (d > best) best = d;
			}
			return best;
		}
	};
}

/** The widest screen the clearance allows for, width over height (or height over width). */
export const LENS_ASPECT = 2.4;

/**
 * How far the eye must keep off a face so the near plane never reaches it:
 * the distance to the near plane's corner at the widest screen, and `pad`.
 * `fov` is the narrower side's field of view, radians.
 */
export function lensClearance(near: number, fov: number, aspect = LENS_ASPECT, pad = 0.5): number {
	const t = Math.tan(fov / 2);
	const a = Math.max(aspect, 1 / aspect);
	return near * Math.sqrt(1 + t * t * (1 + a * a)) + pad;
}

/** How far the city's eye keeps off the hold's faces, metres: flying (and parked), walker/close, and on foot. */
export const HOLD_CLEARANCE = {
	craft: lensClearance(CAMERA_NEAR, CAMERA_FOV),
	close: lensClearance(CLOSE_NEAR, CAMERA_FOV),
	foot: lensClearance(FOOT_NEAR, CAMERA_FOV)
} as const;

const MARCH_STEPS = 64;
const SETTLED = 1e-4;

/**
 * A BoomCast against the hold (#954): how far along the ray the eye still
 * keeps `clearance` off every face, marching by the volume's own depth, so it
 * finds the first face the ray nears, wall, floor, ceiling or corner. Null
 * when the whole ray keeps it; 0 when `origin` is outside the hold.
 *
 * An origin inside but nearer a face than the clearance (a fighter landed on
 * its gear sits 2.55 m over the street, #1841) is lifted off it first, square to
 * the face, and the march starts there, as keepInHull does (#1478): else every
 * boom from a craft on the floor read 0 and the eye sat on the pivot.
 */
export function hullCast(volume: HullVolume, clearance: number): BoomCast {
	return (origin, direction, maxDistance) => {
		const depth = volume.depth(origin);
		const from = depth > 0 && depth < clearance ? pushIn(volume, origin, clearance) : origin;
		let t = 0;
		for (let i = 0; i < MARCH_STEPS; i++) {
			const room =
				volume.depth({
					x: from.x + direction.x * t,
					y: from.y + direction.y * t,
					z: from.z + direction.z * t
				}) - clearance;
			if (room <= SETTLED) return t;
			t += room;
			if (t >= maxDistance) return null;
		}
		return t;
	};
}

/** The nearer of several casts' hits. */
export function nearestCast(...casts: readonly BoomCast[]): BoomCast {
	return (origin, direction, maxDistance) => {
		let best: number | null = null;
		for (const cast of casts) {
			const hit = cast(origin, direction, best ?? maxDistance);
			if (hit !== null && (best === null || hit < best)) best = hit;
		}
		return best;
	};
}

const PUSH_STEPS = 32;
const GRADIENT_STEP = 0.01;

/** `p` moved square to the nearest face until it has `clearance` inside (a hard floor). */
function pushIn(volume: HullVolume, p: Vec3, clearance: number): Vec3 {
	let q = p;
	for (let i = 0; i < PUSH_STEPS; i++) {
		const d = volume.depth(q);
		if (d >= clearance) return q;
		// Square to the nearest face; where two faces meet (a square corner) the
		// slope runs between them and a few more steps settle it.
		const h = GRADIENT_STEP;
		const gx = volume.depth({ ...q, x: q.x + h }) - volume.depth({ ...q, x: q.x - h });
		const gy = volume.depth({ ...q, y: q.y + h }) - volume.depth({ ...q, y: q.y - h });
		const gz = volume.depth({ ...q, z: q.z + h }) - volume.depth({ ...q, z: q.z - h });
		const g = Math.hypot(gx, gy, gz);
		if (g < 1e-12) return q;
		const step = clearance - d + 1e-3;
		q = { x: q.x + (gx / g) * step, y: q.y + (gy / g) * step, z: q.z + (gz / g) * step };
	}
	return q;
}

/**
 * The hard guarantee (#954): the eye with `clearance` inside the hold, every
 * frame, whatever the seat, the boom's easing or its nearest reach asked.
 * With the eye already clear it is untouched. Otherwise it comes in along
 * the boom, from its pivot (the target when the view names none) toward the
 * eye, to the first spot that keeps the clearance; when the pivot itself
 * stands closer to a face than that (a machine against the wall), the eye is
 * pushed square off the face instead. The target and up are the seat's own.
 *
 * Why the pivot and not the target (#1152): on foot the target is an aim
 * point 12 m ahead. In a bunker's room, looking up at its far wall, that point
 * is through the wall and over the street, in the hold: marching in from
 * there put the eye over the street too, and the frame showed space. The
 * pivot (the pilot's head) is in the room, so the march never leaves it.
 *
 * Why a pivot too near a face is pushed in, not skipped (#1478): a machine on
 * the U.N. Spacy hall's floor has its pivot 2 m off it, inside the clearance.
 * The eye, outside the hall's wall, was then pushed square off the nearest
 * face it could find from out there, and under the street that is the street:
 * it rose through the slab into the hold, the hall drawn from inside only went
 * unseen, and the frame was space. Pushed off the floor in the hall, the pivot
 * keeps the march in the hall.
 */
export function keepInHull(view: ChaseView, volume: HullVolume, clearance: number): ChaseView {
	if (volume.depth(view.eye) >= clearance) return view;
	const pivot = view.pivot ?? view.target;
	// A pivot inside but nearer a face than the clearance (a machine on the floor) is
	// lifted off it first, in its own room, and the march starts there (#1478).
	const from = volume.depth(pivot) > 0 ? pushIn(volume, pivot, clearance) : pivot;
	const dx = view.eye.x - from.x;
	const dy = view.eye.y - from.y;
	const dz = view.eye.z - from.z;
	const full = Math.hypot(dx, dy, dz);
	let eye: Vec3 | null = null;
	if (full > 1e-6 && volume.depth(from) >= clearance) {
		const direction = { x: dx / full, y: dy / full, z: dz / full };
		const reach = hullCast(volume, clearance)(from, direction, full) ?? full;
		const t = Math.max(0, Math.min(full, reach));
		eye = { x: from.x + direction.x * t, y: from.y + direction.y * t, z: from.z + direction.z * t };
	}
	return { ...view, eye: pushIn(volume, eye ?? view.eye, clearance) };
}
