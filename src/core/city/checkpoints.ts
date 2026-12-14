/**
 * UN Spacy evacuation checkpoints (#1211, the city upgrade's slice N2, spec
 * section G). The city was emptied in a rush before the fight reached the
 * hold (Canon.md, #331), and every road that meets its walls ends at a sealed
 * bulkhead (#863). In front of each of those doors, and at each mouth of the
 * road tunnel (#671), the army left a checkpoint across the road: a guard
 * booth, a boom gate, a chain-link gate, a run of jersey and water barriers
 * between two T-walls, a CHECKPOINT sign, a floodlight on its trailer and a
 * few cones and barrels. Built from EH98's Military Checkpoint pack (the
 * `checkpoint` kit; nothing zombie, no quarantine, no barbed wire).
 *
 * The line closes the road to traffic, never to the pilot: beside the booth
 * it leaves `CHECKPOINT.gap` open, a way past on foot. Every piece is street
 * furniture to the world (core/city/solids kitSolidity: LAYER.DRESSING), so
 * the pilot walks round it and a machine steps over it, as over a bench.
 *
 * Where: a line `standoff` in front of each end door's leaves (endDoors, the
 * walls core/world/city seals), on the highway's deck for its doors; and on
 * the street across each tunnel mouth, just short of its ramp's top, until
 * the player can drive (#1246, David: "when the player can drive, lets remove
 * the barriers preventing them from going in the tunnel"). With `driving` on,
 * the mouths stand open and the tunnel is a road through town; the end doors'
 * lines stay, as those roads end at a sealed bulkhead anyway. A piece
 * that would stand in anything already there (a car, a tree, a kerb, a
 * gantry's post, the deck's barrier) or off level ground is left out, so a
 * checkpoint never moves anything else in the city.
 *
 * Seeded on its own stream (`seed * 53 + 1211`): the booth's side and the
 * barriers' run; the city is the same with it on or off.
 *
 * Engine-free: render/city/biome draws the placements with the street's other
 * kit props. Standard; `?checkpoints=off` the kill switch (`sim`: the pieces
 * are solid to the pilot). Its look is a silhouettes guess, not yet seen by
 * David (Taste.md).
 */
import { box, type Box } from '../collision/proxy';
import { seeded } from '../breach/random';
import type { CityWorld } from '../world/city';
import { FOOT, LAYER } from '../world/layers';
import { overlapDepth, near } from '../world/placement';
import { view } from '../world/world';
import type { Placement } from './dressing';
import { END_DOOR, endDoors } from './endDoors';
import { groundTop } from './ground';
import { holdWalls } from './holdDress';
import { itemSize, itemTriangles, type ItemRef } from './kits';
import type { CityLayout } from './layout';
import type { Tunnel } from './tunnel';

/** The tuning, one place. Silhouettes and pacing guesses, not yet seen by David (Taste.md). */
export const CHECKPOINT = {
	/** The line's distance in front of an end door's wall, metres: clear of the door's frame. */
	standoff: 6,
	/** On the street, how far short of a tunnel ramp's top the line stands. */
	mouthOff: 1.6,
	/** The way past on foot, beside the booth (m): a pilot is 0.8 m across. */
	gap: 1.8,
	/** Kept off each kerb, or the deck's barrier (m). */
	margin: 0.4,
	/** A road at least this wide gets a T-wall at each end of the line (m). */
	wallsFrom: 18,
	/** A chain-link gate only where the barriers would still run this far past it (m). */
	gateSpare: 3,
	/** The sign: this far in front of the line, just past the boom gate's arm. */
	signAhead: 3.2,
	/** The floodlight: in front of the line's far end from the booth. */
	floodAhead: 3.4,
	/** The cones staggered across the boom lane's approach, and the barrels at the run's ends. */
	coneAhead: [2.4, 4, 5.6] as readonly number[],
	barrelAhead: 1.3,
	/** Triangles a checkpoint may draw: the spec's 6,000 estimate, measured over every door (#1211). */
	triangles: 8000
} as const;

const ITEM = {
	jersey: 'checkposts/jersey',
	water: 'checkposts/water',
	block: 'checkposts/block',
	barrel: 'checkposts/barrel',
	cone: 'checkposts/cone',
	boom: 'checkposts/boom',
	booth: 'checkposts/booth',
	floodlight: 'checkposts/floodlight',
	twall: 'checkposts/twall',
	gate: 'checkposts/gate',
	sign: 'checkposts/sign'
} as const satisfies Record<string, ItemRef>;

/** The highway's barriers stand this wide inside its deck's edges (core/world/structure). */
const HIGHWAY_BARRIER = 0.5;

/** Evacuation checkpoints (#1211): standard, `?checkpoints=off` the kill switch. */
export function pickCheckpoints(search: string): boolean {
	const raw = new URLSearchParams(search).get('checkpoints')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Where a checkpoint stands. */
export type CheckpointSite = 'door' | 'highway' | 'mouth';

export interface Checkpoint {
	readonly site: CheckpointSite;
	/** The line's middle, on its floor. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Its front: radians about +y, 0 = +z, toward whoever comes up the road. */
	readonly yaw: number;
	/** Half the road it closes, kerb to kerb. */
	readonly half: number;
	/** Where the way past on foot is: metres along the line (local +x) from its middle. */
	readonly gapAt: number;
	readonly pieces: readonly Placement[];
}

/** A piece before it is placed: along the line (u, local +x) and in front of it (v). */
interface Piece {
	readonly item: ItemRef;
	readonly u: number;
	readonly v: number;
}

const width = (item: ItemRef) => itemSize(item)[0];

/**
 * One checkpoint's pieces in its own frame: the line across the road from
 * -half to +half, the booth at the -u end (`flip` mirrors it), then the way
 * past, the boom gate, a chain-link gate where `withGate` and there is room,
 * the barriers' run, and a T-wall at each end on a wide road. In front: the
 * sign, the floodlight, cones and barrels.
 */
function plan(
	half: number,
	margin: number,
	rnd: () => number,
	{ withGate, cones, barrels }: { withGate: boolean; cones: boolean; barrels: boolean }
): { pieces: Piece[]; gapAt: number } {
	const { gap, wallsFrom, gateSpare } = CHECKPOINT;
	const pieces: Piece[] = [];
	const walls = 2 * half >= wallsFrom;
	let u = -half + margin;
	let end = half - margin;
	if (walls) {
		pieces.push({ item: ITEM.twall, u: u + width(ITEM.twall) / 2, v: 0 });
		u += width(ITEM.twall);
		end -= width(ITEM.twall);
		pieces.push({ item: ITEM.twall, u: end + width(ITEM.twall) / 2, v: 0 });
	}
	pieces.push({ item: ITEM.booth, u: u + width(ITEM.booth) / 2, v: 0 });
	u += width(ITEM.booth);
	const gapAt = u + gap / 2;
	u += gap;
	// The boom's post (its -x end) stands by the way past; its arm reaches across the lane.
	const boom = { item: ITEM.boom, u: u + width(ITEM.boom) / 2, v: 0 };
	pieces.push(boom);
	u += width(ITEM.boom);
	const armTip = u;
	if (withGate && end - u >= width(ITEM.gate) + gateSpare) {
		pieces.push({ item: ITEM.gate, u: u + width(ITEM.gate) / 2, v: 0 });
		u += width(ITEM.gate);
	}
	// The barriers' run to the far end: jerseys, a water barrier now and then.
	const runFrom = u;
	const fill: ItemRef[] = [ITEM.jersey, ITEM.water, ITEM.block];
	while (end - u > 0.05) {
		const room = end - u;
		const want = rnd() < 0.25 ? ITEM.water : ITEM.jersey;
		const item = width(want) <= room ? want : fill.find((f) => width(f) <= room);
		if (!item) break;
		pieces.push({ item, u: u + width(item) / 2, v: 0 });
		u += width(item);
	}
	const { signAhead, floodAhead, coneAhead, barrelAhead } = CHECKPOINT;
	pieces.push({ item: ITEM.sign, u: armTip + width(ITEM.sign) / 2 + 0.4, v: signAhead });
	pieces.push({
		item: ITEM.floodlight,
		u: half - margin - width(ITEM.floodlight) / 2,
		v: floodAhead + itemSize(ITEM.floodlight)[2] / 2
	});
	if (cones)
		coneAhead.forEach((v, i) => pieces.push({ item: ITEM.cone, u: boom.u + (i - 1) * 1.6, v }));
	if (barrels && u - runFrom > 2) {
		pieces.push({ item: ITEM.barrel, u: runFrom + 0.6, v: barrelAhead });
		pieces.push({ item: ITEM.barrel, u: u - 0.6, v: barrelAhead });
	}
	return { pieces, gapAt };
}

/** A piece's box as drawn: its foot on `y`, centred on plan, turned `yaw`. */
function pieceBox(item: ItemRef, x: number, y: number, z: number, yaw: number): Box {
	const [w, h, d] = itemSize(item);
	return box(
		{ x, y: y + h / 2, z },
		{ x: w / 2, y: h / 2, z: d / 2 },
		{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
	);
}

/** Its footprint's corners and middle on plan. */
function footprint(item: ItemRef, x: number, z: number, yaw: number): [number, number][] {
	const [w, , d] = itemSize(item);
	const c = Math.cos(yaw),
		s = Math.sin(yaw);
	const out: [number, number][] = [[x, z]];
	for (const [a, b] of [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	] as const) {
		const lx = (a * w) / 2,
			lz = (b * d) / 2;
		out.push([x + lx * c + lz * s, z - lx * s + lz * c]);
	}
	return out;
}

/** A site to put a checkpoint on: its line's middle, its front, the road's half width and its floor. */
interface Site {
	readonly site: CheckpointSite;
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
	readonly half: number;
	/** Kept off each side of the road: a kerb, or the deck's barrier. */
	readonly margin: number;
	/** The floor at (x, z), or null where nothing may stand (the trench). */
	readonly floor: (x: number, z: number) => number | null;
}

/** Each tunnel mouth's street end, as a site: the line across the trench's width, just short of the ramp. */
function mouthSites(layout: CityLayout, tunnel: Tunnel): Site[] {
	return tunnel.mouths.map((m) => {
		// The ramp runs down from its street end; the road comes to it from the other way.
		const out = m.high === 'x0' ? -1 : 1;
		const top = m.high === 'x0' ? m.x0 : m.x1;
		const x = top + out * CHECKPOINT.mouthOff;
		const opening = { x0: m.x0, x1: m.x1 };
		return {
			site: 'mouth' as const,
			x,
			z: tunnel.z,
			yaw: (out * Math.PI) / 2,
			half: (tunnel.z1 - tunnel.z0) / 2,
			margin: CHECKPOINT.margin,
			floor: (px, pz) =>
				px > opening.x0 - 0.05 &&
				px < opening.x1 + 0.05 &&
				pz > tunnel.z0 - 0.05 &&
				pz < tunnel.z1 + 0.05
					? null
					: groundTop(layout, px, pz)
		};
	});
}

/** Every site, in a fixed order: the end doors as endDoors finds them, then the tunnel's mouths. */
export function checkpointSites(layout: CityLayout): Site[] {
	const walls = holdWalls();
	const out: Site[] = [];
	for (const d of endDoors(layout, walls)) {
		const w = walls[d.wall]!;
		const d0 = d.road === 'highway' ? END_DOOR.frameDepth : 0;
		const at = {
			x: w.a.x + w.along.x * d.s + w.inward.x * (CHECKPOINT.standoff + d0),
			z: w.a.z + w.along.z * d.s + w.inward.z * (CHECKPOINT.standoff + d0)
		};
		const deck = d.road === 'highway';
		out.push({
			site: deck ? 'highway' : 'door',
			x: at.x,
			z: at.z,
			yaw: Math.atan2(w.inward.x, w.inward.z),
			half: d.half,
			margin: deck ? HIGHWAY_BARRIER + CHECKPOINT.margin : CHECKPOINT.margin,
			floor: deck ? () => d.y0 : (px, pz) => groundTop(layout, px, pz)
		});
	}
	const tunnel = layout.tunnel;
	if (tunnel) out.push(...mouthSites(layout, tunnel));
	return out;
}

export interface CheckpointOptions {
	/** Low power leaves out the chain-link gate and the cones. */
	readonly lowPower: boolean;
	/**
	 * The player can drive (#1246; the cars themselves are #810): no checkpoint
	 * across the tunnel's mouths, so a car can go down the ramp and through.
	 * Every other checkpoint stands where it would without it.
	 */
	readonly driving: boolean;
}

/** How deep a piece may meet what is there before it is left out: touching faces, a hair. */
const TOUCH = 0.02;

/**
 * The city's checkpoints (#1211): one at each end door and tunnel mouth, its
 * pieces clear of `blocked` (what already stands there: the world's boxes
 * the pilot meets) and on level floor. Its own stream: nothing else moves.
 */
export function checkpoints(
	layout: CityLayout,
	blocked: readonly Box[],
	{ lowPower, driving }: CheckpointOptions
): Checkpoint[] {
	const rnd = seeded((layout.seed * 53 + 1211) >>> 0);
	const out: Checkpoint[] = [];
	for (const s of checkpointSites(layout)) {
		const flip = rnd() < 0.5;
		const runSeed = Math.floor(rnd() * 2 ** 31);
		// Drawn first, so an open mouth moves nothing in the checkpoints after it.
		if (driving && s.site === 'mouth') continue;
		const place = (flipped: boolean, opts: Parameters<typeof plan>[3]) => {
			const { pieces, gapAt } = plan(s.half, s.margin, seeded(runSeed), opts);
			const placed: Placement[] = [];
			const boxes: Box[] = [];
			const c = Math.cos(s.yaw),
				sn = Math.sin(s.yaw);
			const k = flipped ? -1 : 1;
			for (const p of pieces) {
				const u = p.u * k;
				const x = s.x + u * c + p.v * sn;
				const z = s.z - u * sn + p.v * c;
				// Mirrored, the boom turns about so its post stays by the way past.
				const yaw = s.yaw + (flipped && p.item === ITEM.boom ? Math.PI : 0);
				const floors = footprint(p.item, x, z, yaw).map(([fx, fz]) => s.floor(fx, fz));
				const y = floors[0];
				if (y === null || y === undefined) continue;
				if (floors.some((f) => f === null || Math.abs(f - y) > 0.03)) continue;
				const b = pieceBox(p.item, x, y, z, yaw);
				const [w, , d] = itemSize(p.item);
				const r = Math.hypot(w, d) / 2;
				if (near(blocked, x, z, r, r).some((o) => overlapDepth(b, o) > TOUCH)) continue;
				// Nor into a piece already down: on a narrow road the floodlight meets the cones.
				if (boxes.some((o) => overlapDepth(b, o) > TOUCH)) continue;
				boxes.push(b);
				placed.push({ item: p.item, x, y, z, yaw, scale: 1, prop: -1 });
			}
			return { placed, gapAt: gapAt * k };
		};
		// The fullest checkpoint under the cap: the gate, then the cones, then the barrels go.
		const tries = [
			{ withGate: !lowPower, cones: !lowPower, barrels: true },
			{ withGate: false, cones: !lowPower, barrels: true },
			{ withGate: false, cones: false, barrels: true },
			{ withGate: false, cones: false, barrels: false }
		];
		const fullest = (flipped: boolean) => {
			let made = place(flipped, tries[0]!);
			for (const t of tries.slice(1)) {
				if (checkpointTriangles(made.placed) <= CHECKPOINT.triangles) break;
				made = place(flipped, t);
			}
			return made;
		};
		// A checkpoint is its booth and its boom: on the seeded side, else the other, else none.
		const whole = (m: ReturnType<typeof place>) =>
			m.placed.some((p) => p.item === ITEM.booth) && m.placed.some((p) => p.item === ITEM.boom);
		let made = fullest(flip);
		if (!whole(made)) made = fullest(!flip);
		if (!whole(made)) continue;
		const y = made.placed.find((p) => p.item === ITEM.booth)!.y;
		out.push({
			site: s.site,
			x: s.x,
			y,
			z: s.z,
			yaw: s.yaw,
			half: s.half,
			gapAt: made.gapAt,
			pieces: made.placed
		});
	}
	return out;
}

/**
 * The checkpoints of a city whose world is built (core/city/simCity): laid round
 * everything in it the pilot meets, the footbridges' walkways too.
 */
export function checkpointsIn(world: CityWorld, options: CheckpointOptions): Checkpoint[] {
	return checkpoints(world.layout, view(world, FOOT | LAYER.FOOTWAY, LAYER.RAILS), options);
}

/** Every checkpoint's pieces, as the kits draw them and the world stands them. */
export function checkpointPlacements(list: readonly Checkpoint[]): Placement[] {
	return list.flatMap((c) => c.pieces);
}

/** What a checkpoint's pieces draw, triangles. */
export function checkpointTriangles(pieces: readonly Placement[]): number {
	return pieces.reduce((n, p) => n + itemTriangles(p.item), 0);
}
