/**
 * The passage from a depot's bunker room down to its hangar's hall (#1773).
 * David, 2026-12-16: "include a connecting hall from the depot to the bunker.
 * This hallway is also instanced because it is attached to the bunker. It has
 * a door that behaves similar to the lift only opening for the current player."
 *
 * The back way into the base: a heavy door in the bunker room's side wall,
 * near its far end (the wall the room's pipes run along, core/city/bunkerDress),
 * then a short corridor at the room's floor, a stairwell of two flights and one
 * landing (#2337) down through the slab, and a flat service passage that comes out through the
 * hall's front wall onto its floor. All of it is dug out of the hold's floor
 * slab, as the room and the hall are (`passageHoles`): its walls, floors and
 * ceilings are the slab itself. The well's landings and the spine between its
 * two lanes are the only boxes it adds (`passageSolids`); its flights are city
 * flights (core/world/structure cityFlights), which the pilot walks as one
 * smooth surface (core/world/flight).
 *
 * The well stands outside the hall on plan, between the room and the hall's
 * front wall (the lift behind the room) or under the street in front of the
 * depot (the lift beside the blockhouse, its hall under the room), its corridor
 * clear of the shaft. A depot whose passage cannot keep the hangar's clearance
 * from the tunnel and the hold's walls (`SPACY.clear`) gets none.
 *
 * The passage is part of its hangar as a place (core/city/spacyHangar
 * inSpacyPlace): no shooting, sealed from the world, the player's own
 * instance from the door's threshold on. Its door's state is per player, on
 * the lift's record (core/spacy/passage).
 *
 * Engine-free and pure. Sizes are pacing and silhouette guesses (Taste.md), not
 * yet seen by David.
 */
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Flight } from '../world/flight';
import { BUNKER, rectBox, type Bunker, type Volume } from './bunker';
import { CITY, type CityLayout, type Rect } from './layout';
import { SKIN, type XZ } from './stairFrame';
import { tunnelPlan } from './tunnel';

/** The passage's sizes, metres. Taste guesses (pacing, silhouettes), not yet seen by David. */
export const PASSAGE = {
	/** The door: the blast door's size (BUNKER.door). */
	door: BUNKER.door,
	/** Kept between the door and the room's far wall's inside face. */
	doorGap: 0.4,
	/** The door's middle never nearer the room's start than this past the blockhouse's back (the valve loop, #1214). */
	doorFrom: 4,
	/** The corridors' height and the well's headroom over its top landing. */
	height: 3,
	/** From the room's wall to the well: where the door slides, and a step. */
	vestibule: 1.6,
	/** Each of the well's two lanes, and the spine between them. */
	lane: 1.3,
	spine: 0.2,
	/**
	 * Two flights down the well and one landing between them, the pilot turning
	 * 180° there once (#2337, as the tram stairs' switchback, #932): risers a
	 * flight (about 0.22 m each, a step the pilot takes), a tread's run.
	 */
	flights: 2,
	risers: 62,
	tread: 0.28,
	/** The landings: at the door's end (the corridor and the exit meet them), at the other end. */
	nearLanding: 2.6,
	farLanding: 1.4,
	/** A landing's slab, and each flight's (open underneath). */
	slab: 0.3,
	/** Slab kept between the well and the hall's front wall. */
	wall: 0.6,
	/** Kept between the passage and the lift's shaft. */
	shaftGap: 1.5,
	/** A lamp about this often along a corridor. */
	lampEvery: 5,
	/**
	 * The guard wall (#2421): floor to ceiling across the second flight's lane
	 * at the top landing's edge, this thick, so no one jumps or drops from the
	 * top onto that flight and skips the landing.
	 */
	guard: 0.25,
	/**
	 * The cable runs (#2421): this far off their wall, this far over the
	 * flights' pitch line and the landings (headroom over the pilot's 1.75 m).
	 */
	cable: { off: 0.12, over: 2.5 }
} as const;

export type PassageTuning = typeof PASSAGE;

/** One passage, laid out (`passagePlan`). */
export interface SpacyPassage {
	/** The depot building whose room it leaves. */
	readonly building: number;
	/** The door's two sides on the room wall's outer plane, its foot and head. */
	readonly door: {
		readonly a: XZ;
		readonly b: XZ;
		readonly y0: number;
		readonly y1: number;
		/** Unit out of the room, into the passage. */
		readonly out: XZ;
		/** Its middle, on the wall's middle plane, at its foot. */
		readonly at: Vec3;
	};
	/** The room's floor (the top landing) and the hall's floor (the bottom). */
	readonly top: number;
	readonly bottom: number;
	/**
	 * Its air, every volume a place of the hangar: the corridor (one or two
	 * runs) from the room wall's outer face, the well, the exit into the hall.
	 */
	readonly air: readonly Volume[];
	/** The door's slot through the room's wall: the room's, not the passage's. */
	readonly slot: Volume;
	/** The well's air alone. */
	readonly well: Volume;
	/** The exit's air: from the well to the hall's front wall. */
	readonly exit: Volume;
	/** The well's flights, top first. */
	readonly flights: readonly Flight[];
	/** The landings' slabs, top first (the bottom one is the slab under the well). */
	readonly landings: readonly Volume[];
	/** The wall between the two lanes. */
	readonly spine: Volume;
	/**
	 * The guard wall (#2421): at the top landing's edge across the second
	 * flight's lane, its slab's foot to the well's ceiling, so the second
	 * flight is reached only by the landing.
	 */
	readonly guard: Volume;
	/**
	 * The cable runs down the well (#2421), each a polyline of points on its
	 * axis: along each lane's outer wall over its flight and landings, the far
	 * corners' risers, the far wall at the turn, and up the wall under the
	 * guard. Drawn only (render/city/passageView): over the pilot's head and
	 * against the walls, never solid.
	 */
	readonly cables: readonly (readonly Vec3[])[];
	/** Lamps (ceiling or wall), and amber beacons at the turns. */
	readonly lamps: readonly Vec3[];
	readonly beacons: readonly Vec3[];
	/** The walk from the door to the hall's floor, as points: its length is the trip. */
	readonly route: readonly Vec3[];
}

type Frame = {
	/** Plan point of local (u, v): u across the front, v in from it. */
	P(u: number, v: number): XZ;
	/** Local (u, v) of a plan point. */
	uv(x: number, z: number): XZ;
	rect(u0: number, u1: number, v0: number, v1: number): Rect;
	s: XZ;
	o: XZ;
};

function frameOf(b: Bunker): Frame {
	const o = b.out;
	const s: XZ = [o[1], -o[0]];
	const f = b.foot;
	const onZ = o[0] === 0;
	const mid: XZ = onZ
		? [(f.x0 + f.x1) / 2, o[1] < 0 ? f.z0 : f.z1]
		: [o[0] < 0 ? f.x0 : f.x1, (f.z0 + f.z1) / 2];
	const P = (u: number, v: number): XZ => [
		mid[0] + s[0] * u - o[0] * v,
		mid[1] + s[1] * u - o[1] * v
	];
	const uv = (x: number, z: number): XZ => {
		const dx = x - mid[0],
			dz = z - mid[1];
		return [dx * s[0] + dz * s[1], -(dx * o[0] + dz * o[1])];
	};
	const rect = (u0: number, u1: number, v0: number, v1: number): Rect => {
		const a = P(u0, v0),
			c = P(u1, v1);
		return {
			x0: Math.min(a[0], c[0]),
			x1: Math.max(a[0], c[0]),
			z0: Math.min(a[1], c[1]),
			z1: Math.max(a[1], c[1])
		};
	};
	return { P, uv, rect, s, o };
}

/** A rect in the local frame: its u and v spans. */
function spans(F: Frame, r: Rect): { u0: number; u1: number; v0: number; v1: number } {
	const a = F.uv(r.x0, r.z0),
		c = F.uv(r.x1, r.z1);
	return {
		u0: Math.min(a[0], c[0]),
		u1: Math.max(a[0], c[0]),
		v0: Math.min(a[1], c[1]),
		v1: Math.max(a[1], c[1])
	};
}

const overlaps = (a: Rect, b: Rect, pad = 0) =>
	a.x0 - pad < b.x1 && b.x0 - pad < a.x1 && a.z0 - pad < b.z1 && b.z0 - pad < a.z1;
const inside = (a: Rect, b: Rect, pad = 0) =>
	a.x0 >= b.x0 + pad && a.x1 <= b.x1 - pad && a.z0 >= b.z0 + pad && a.z1 <= b.z1 - pad;

/** What the plan needs of the hangar (core/city/spacyHangar): its shaft, hall and floor. */
export interface PassageHangar {
	readonly pad: Rect;
	readonly hall: Rect;
	readonly floor: number;
}

/**
 * The passage from the room of the bunker `b` (building `building`) down to
 * its hangar's hall, or null if none keeps the hangar's clearances (`clear`,
 * SPACY.clear) from the tunnel and the hold's walls, the shaft's gap, and
 * every other depot's room.
 */
export function passagePlan(
	layout: CityLayout,
	building: number,
	b: Bunker,
	h: PassageHangar,
	clear: number,
	t: PassageTuning = PASSAGE
): SpacyPassage | null {
	const F = frameOf(b);
	const room = spans(F, b.room);
	const hall = spans(F, h.hall);
	const pad = spans(F, h.pad);
	const halfRoom = BUNKER.houseWidth / 2;
	const far = room.v1;
	const dw = t.door.width / 2;
	const vdMax = far - SKIN - t.doorGap - dw;
	const vdMin = BUNKER.houseDepth + t.doorFrom;
	if (vdMin > vdMax + 1e-9) return null;
	const top = b.deep;
	const bottom = h.floor;
	const half = t.lane + t.spine / 2;
	// The well's middle line: as near the hall's front as its wall allows, never past the door's reach.
	const vw = Math.min(hall.v0 - t.wall - half, vdMax);
	const vd = Math.min(vdMax, Math.max(vdMin, vw));
	const straight = Math.abs(vd - vw) < 1e-9;
	const padMid = (pad.u0 + pad.u1) / 2;
	const sides: number[] = padMid > 1 ? [-1, 1] : padMid < -1 ? [1, -1] : [1, -1];
	const hold: Rect = { x0: CITY.x0, x1: CITY.x1, z0: CITY.z0, z1: CITY.z1 };
	const tunnel = layout.tunnel ? tunnelPlan(layout.tunnel) : null;
	const others = layout.buildings.flatMap((k, i) =>
		k.bunker && i !== building ? [k.bunker.room] : []
	);
	const wellLength = t.nearLanding + (t.risers - 1) * t.tread + t.farLanding;
	const dy = (top - bottom) / t.flights;
	// The well before the hall's front wall first; failing that, past the hall's end wall on the door's side.
	const tries = (['front', 'end'] as const).flatMap((mode) => sides.map((sg) => ({ mode, sg })));
	for (const { mode, sg } of tries) {
		const U = (a: number, c: number) =>
			[Math.min(sg * a, sg * c), Math.max(sg * a, sg * c)] as const;
		const vol = (
			u: readonly [number, number],
			v0: number,
			v1: number,
			y0: number,
			y1: number
		): Volume => ({
			...F.rect(u[0], u[1], Math.min(v0, v1), Math.max(v0, v1)),
			y0,
			y1
		});
		const end = mode === 'end';
		// The hall's end wall on this side, out from the room's middle.
		const hallEnd = sg > 0 ? hall.u1 : -hall.u0;
		const N = end ? hallEnd + t.wall : halfRoom + t.vestibule;
		if (N < halfRoom + t.vestibule - 1e-9) continue;
		const wv = end ? vdMax : vw;
		const dv = end ? vdMax : vd;
		const line = end || straight;
		if (end && (wv - half < hall.v0 + 1 || wv + half > hall.v1 - 1)) continue;
		const nearU = U(N, N + t.nearLanding);
		const exitV1 = hall.v0 + 0.05;
		if (!end && exitV1 - (wv + half) < t.wall - 1e-9) continue;
		const slot = vol(U(halfRoom - SKIN, halfRoom), dv - dw, dv + dw, top, top + t.door.height);
		const corridor: Volume[] = line
			? [vol(U(halfRoom, N), dv - dw, dv + dw, top, top + t.height)]
			: [
					vol(U(halfRoom, N + t.nearLanding - 0.1), dv - dw, dv + dw, top, top + t.height),
					vol(U(N + 0.1, N + t.nearLanding - 0.1), wv + half, dv + dw, top, top + t.height)
				];
		const well = vol(U(N, N + wellLength), wv - half, wv + half, bottom, top + t.height);
		const exit = end
			? vol(U(hallEnd - 0.05, N), wv - dw, wv + dw, bottom, bottom + t.height)
			: vol(nearU, wv + half, exitV1, bottom, bottom + t.height);
		const air = [...corridor, well, exit];
		// Clear of the tunnel and the hold's walls, the shaft and every other depot's room.
		const ok = air.every(
			(a) =>
				inside(a, hold, clear) &&
				!(tunnel && overlaps(a, tunnel, clear)) &&
				!overlaps(a, h.pad, t.shaftGap) &&
				!others.some((r) => overlaps(a, r, 1))
		);
		if (!ok) continue;
		// The exit opens onto the hall's floor inside its walls.
		const ex = spans(F, exit);
		if (!end && (ex.u0 < hall.u0 + 1 || ex.u1 > hall.u1 - 1)) continue;
		const laneA = wv - (t.spine + t.lane) / 2,
			laneB = wv + (t.spine + t.lane) / 2;
		const nearEdge = N + t.nearLanding;
		const farEdge = nearEdge + (t.risers - 1) * t.tread;
		const flights: Flight[] = [];
		const landings: Volume[] = [];
		for (let k = 0; k < t.flights; k++) {
			const y1 = top - k * dy,
				y0 = top - (k + 1) * dy;
			const out = k % 2 === 0;
			const lane = out ? laneA : laneB;
			const head = out ? nearEdge : farEdge;
			const foot = out ? farEdge : nearEdge;
			flights.push({
				from: F.P(sg * foot, lane),
				to: F.P(sg * head, lane),
				width: t.lane,
				y0,
				y1,
				steps: t.risers,
				slab: t.slab
			});
			// The landing the flight leaves: at the door's end on the way out, the other on the way back.
			landings.push(
				vol(out ? nearU : U(farEdge, N + wellLength), wv - half, wv + half, y1 - t.slab, y1)
			);
		}
		const spine = vol(
			U(nearEdge, farEdge),
			wv - t.spine / 2,
			wv + t.spine / 2,
			bottom,
			top + t.height
		);
		const P3 = (u: number, v: number, y: number): Vec3 => {
			const p = F.P(u, v);
			return { x: p[0], y, z: p[1] };
		};
		// The guard (#2421): across the second flight's lane at the top landing's edge.
		const guard = vol(
			U(nearEdge, nearEdge + t.guard),
			wv + t.spine / 2,
			wv + half,
			top - t.slab,
			top + t.height
		);
		// The cables (#2421): off each lane's outer wall, over its flight's pitch and its landings.
		const c = t.cable.off,
			over = t.cable.over;
		const mid = top - dy;
		const farEnd = N + wellLength - c;
		const vA = wv - half + c,
			vB = wv + half - c;
		const cables: Vec3[][] = [
			// Lane A: down from the ceiling over the top landing, along the first flight, to the far corner.
			[
				P3(sg * (N + 0.3), vA, top + t.height),
				P3(sg * (N + 0.3), vA, top + over),
				P3(sg * nearEdge, vA, top + over),
				P3(sg * farEdge, vA, mid + over),
				P3(sg * farEnd, vA, mid + over)
			],
			// Lane B: from the far corner, over the second flight, up the wall under the guard.
			[
				P3(sg * farEnd, vB, mid + over),
				P3(sg * farEdge, vB, mid + over),
				P3(
					sg * (nearEdge + t.guard / 2),
					vB,
					bottom + over + (t.guard / 2) * (dy / (farEdge - nearEdge))
				),
				P3(sg * (nearEdge + t.guard / 2), vB, top - t.slab)
			],
			// The far corners' risers, floor to ceiling, and across the far wall at the turn.
			[P3(sg * farEnd, vA, bottom), P3(sg * farEnd, vA, top + t.height)],
			[P3(sg * farEnd, vB, bottom), P3(sg * farEnd, vB, top + t.height)],
			[P3(sg * farEnd, vA, mid + over), P3(sg * farEnd, vB, mid + over)]
		];
		const lamps: Vec3[] = [];
		const beacons: Vec3[] = [];
		// The corridor's lamps, on its ceiling down its middle, one about every `lampEvery`.
		const cu0 = halfRoom + 0.5,
			cu1 = N;
		const nLamps = Math.max(1, Math.round((cu1 - cu0) / t.lampEvery));
		for (let k = 0; k < nLamps; k++)
			lamps.push(P3(sg * (cu0 + ((k + 0.5) * (cu1 - cu0)) / nLamps), dv, top + t.height - 0.05));
		if (!line)
			for (let v = dv - t.lampEvery; v > wv + half; v -= t.lampEvery)
				lamps.push(P3(sg * (N + t.nearLanding / 2), v, top + t.height - 0.05));
		// A lamp over each landing on the well's end walls; a beacon at each turn.
		for (let k = 0; k <= t.flights; k++) {
			const y = top - k * dy;
			const atNear = k % 2 === 0;
			const u = atNear ? N + 0.05 : N + wellLength - 0.05;
			lamps.push(P3(sg * u, wv, y + 2.4));
			beacons.push(P3(sg * u, atNear ? wv - half + 0.4 : wv + half - 0.4, y + 2.1));
		}
		// The exit's lamps, along its ceiling, and a beacon where it meets the hall.
		const eu = sg * (N + t.nearLanding / 2);
		if (end) beacons.push(P3(sg * (hallEnd + 0.3), wv + dw + 0.4, bottom + t.height - 0.3));
		else {
			for (let v = wv + half + t.lampEvery / 2; v < exitV1 - 1; v += t.lampEvery)
				lamps.push(P3(eu, v, bottom + t.height - 0.05));
			beacons.push(P3(eu, exitV1 - 0.5, bottom + t.height - 0.3));
		}
		// The walk: through the door, along the corridor, down every flight, out to the hall.
		const route: Vec3[] = [P3(sg * (halfRoom - SKIN - 0.5), dv, top)];
		route.push(P3(sg * (N + t.nearLanding / 2), dv, top));
		if (!line) route.push(P3(sg * (N + t.nearLanding / 2), wv + half, top));
		for (let k = 0; k < t.flights; k++) {
			const f = flights[k]!;
			const [hu, hv] = F.uv(f.to[0], f.to[1]);
			const [fu, fv] = F.uv(f.from[0], f.from[1]);
			route.push(P3(hu, hv, f.y1), P3(fu, fv, f.y0));
			// Across the landing at its foot, round the spine's end, to the next flight.
			if (k < t.flights - 1) {
				const lu = k % 2 === 0 ? farEdge + t.farLanding / 2 : N + t.nearLanding / 2;
				route.push(P3(sg * lu, wv, f.y0));
			}
		}
		if (end) route.push(P3(eu, wv, bottom), P3(sg * (hallEnd - 2), wv, bottom));
		else route.push(P3(eu, wv + half, bottom), P3(eu, hall.v0 + 2, bottom));
		const doorAt = F.P(sg * (halfRoom - SKIN / 2), dv);
		return {
			building,
			door: {
				a: F.P(sg * halfRoom, dv - dw),
				b: F.P(sg * halfRoom, dv + dw),
				y0: top,
				y1: top + t.door.height,
				out: [F.s[0] * sg, F.s[1] * sg],
				at: { x: doorAt[0], y: top, z: doorAt[1] }
			},
			top,
			bottom,
			air,
			slot,
			well,
			exit,
			flights,
			landings,
			spine,
			guard,
			cables,
			lamps,
			beacons,
			route
		};
	}
	return null;
}

const within = (v: Volume, p: Vec3, pad = 0) =>
	p.x >= v.x0 - pad &&
	p.x <= v.x1 + pad &&
	p.z >= v.z0 - pad &&
	p.z <= v.z1 + pad &&
	p.y >= v.y0 - 1 &&
	p.y < v.y1;

/**
 * Whether soles at `at` are in the passage (#1773): its corridor from the
 * room wall's outer face (the door's threshold), its well, or its exit, up to
 * the hall's front wall. The door's slot through the room's wall is the
 * room's.
 */
export function inPassage(p: SpacyPassage | null | undefined, at: Vec3): boolean {
	return !!p && p.air.some((v) => within(v, at));
}

/** What is dug out of the hold's floor for the passage: the door's slot, the corridor, the well, the exit. */
export function passageHoles(p: SpacyPassage | null | undefined): Volume[] {
	return p ? [p.slot, ...p.air] : [];
}

/**
 * What the passage adds to the city's box set, solid: the well's landings, the
 * spine between its lanes, and the guard at the top landing's edge (#2421).
 */
export function passageSolids(p: SpacyPassage | null | undefined): Box[] {
	if (!p) return [];
	return [...p.landings, p.spine, p.guard].map((v) => rectBox(v, v.y0, v.y1));
}

/** The passage's air as boxes (#295's bounds, the camera's volume). */
export function passageAir(p: SpacyPassage): { min: Vec3; max: Vec3 }[] {
	return [p.slot, ...p.air].map((v) => ({
		min: { x: v.x0, y: v.y0, z: v.z0 },
		max: { x: v.x1, y: v.y1, z: v.z1 }
	}));
}

/**
 * The floor under (x, z) for a thing at height y in a passage (as
 * core/city/bunker bunkerFloor): in its air, the highest of its levels (the
 * landings, the room's floor, the hall's) not over y; anywhere else `otherwise`.
 */
export function passageFloor(
	passages: readonly SpacyPassage[],
	otherwise: (x: number, z: number, y?: number) => number
): (x: number, z: number, y?: number) => number {
	if (!passages.length) return otherwise;
	return (x, z, y = -Infinity) => {
		for (const p of passages)
			for (const v of [p.slot, ...p.air])
				if (x > v.x0 && x < v.x1 && z > v.z0 && z < v.z1 && y >= v.y0 - 0.5 && y < v.y1) {
					if (v === p.well) {
						const step = (p.top - p.bottom) / PASSAGE.flights;
						const k = Math.min(PASSAGE.flights, Math.max(0, Math.ceil((p.top - y - 0.25) / step)));
						return p.top - k * step;
					}
					return v.y0;
				}
		return otherwise(x, z, y);
	};
}

/** The door's leaf, shut, as a box in its slot: what a pilot it has not opened for walks into. */
export function doorBox(p: SpacyPassage): Box {
	const d = p.door;
	const alongX = Math.abs(d.out[0]) < 0.5;
	const w = PASSAGE.door.width / 2;
	return box(
		{ x: d.at.x, y: (d.y0 + d.y1) / 2, z: d.at.z },
		{ x: alongX ? w : SKIN / 2, y: (d.y1 - d.y0) / 2, z: alongX ? SKIN / 2 : w }
	);
}
