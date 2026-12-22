/**
 * The depot bunker's room dressed as a room inside a warship (#1214, the city
 * upgrade's slice N5, the spec's section G). The bunker under each depot
 * (#1074, core/city/bunker) is the one room of the SDF-1 itself the pilot
 * walks into; bare, it was a concrete box with three lights and the rack. This
 * lays the `bunkerdress` kit's pieces (core/city/kits BUNKER_DRESS) on its
 * walls and ceiling: a flanged main pipe high along one wall into the far
 * wall, a valve loop at hand height under it, a cable tray under the ceiling
 * along the other wall, a breaker panel or cabinet and a meter there, lamps
 * and beacons, Kitbash plating, a round hatch with rungs up to it and kick
 * plates on the far wall, and a pallet rack of stores in the far corner. Between
 * the power gear and that rack stands the store's console (#2176,
 * core/city/storeConsole), its screens to the room.
 *
 * Only in the room past the blockhouse: nothing over the stair (whose flight
 * fills the blockhouse's width), nothing near the door (up the stair, on the
 * landing), and nothing on the floor in the walk from the stair's foot to the
 * rack or in the rack's reach (core/depot/repair, 2.4 m): what stands on the
 * floor stands against a side wall, and those pieces are solid (`solids`).
 *
 * Engine-free, and plain: the room's `Interior` (core/city/bunker) carries the
 * placements on its room floor (`Floor.dress`) and their boxes in its
 * `boxes`, so the foot world and the camera know them, and the renderer only
 * draws what it is given (render/city/bunkerDressView). Its own seeded stream
 * (`seed`), so nothing else in the city moves. Standard (David's verdict on
 * #1252); `withPlainBunkers` (core/city/layout) leaves it bare for tests.
 *
 * Every height, side and piece is a guess (silhouettes, pacing), not yet seen
 * by David (Taste.md). The kit's colours are the packs' own, pastel-lifted.
 */
import { box, type Box } from '../collision/proxy';
import type { Placement } from './dressing';
import type { Bunker } from './bunker';
import { BUNKER } from './bunker';
import { itemTriangles, packPose, type BunkerDressItem, type ItemRef } from './kits';
import { consoleBox, consolePlacement, CONSOLE, type ConsoleSpot } from './storeConsole';
import { SKIN, interiorSeed, type XZ } from './stairFrame';
import { seeded } from '../breach/random';

/** The dressing's sizes and caps (metres, triangles). Guesses (silhouettes, pacing), not yet seen by David. */
export const BUNKER_DRESS = {
	/** Triangles a room's dressing at most, its store console apart: the slice's budget (the spec, G5), indoor only. */
	budget: 10_000,
	/** The rack's take radius (core/depot/repair): nothing on the floor inside it. */
	rackReach: 2.4,
	/** Half the walk's width down the room's middle, from the stair's foot to the rack. */
	walk: 1.3,
	/** Kept off the line where the room meets the stair's well. */
	stairClear: 0.05,
	/** The main pipe (L, 0.4 m): its axis under the ceiling, and off its wall (its clamp's reach, the pack's). */
	main: { below: 0.6, off: 0.5, radius: 0.5 },
	/** Where it comes out of its wall, past the room's start. */
	mainFrom: 0.3,
	/** The longest a 2 m straight is drawn (stretched along the run), and the shortest. */
	stretch: [0.8, 1.25] as const,
	/** The valve loop (M, 0.2 m): its axis over the floor, off its wall, and where it leaves the wall. */
	loop: { height: 2.1, off: 0.25, radius: 0.25, from: 1.0 },
	/** The cable tray: its foot under the ceiling (its hanger's drop), off its wall, at most this many 2 m lengths. */
	tray: { below: 0.5, off: 0.45, most: 3 },
	/** The power gear on the tray's wall: the panel's foot over the floor, the meter's origin, the lamp. */
	panelFoot: 1.0,
	meterAt: 1.4,
	lampAt: 2.9,
	beaconAt: 2.6,
	/** The pallet rack: off its wall (its half depth and a gap), off the far wall, and its decks (the pack's). */
	rack: { half: 0.54, gap: 0.03, end: 0.05, length: 2.9, decks: [0, 1.42] as const },
	/** The store's console (#2176): off its wall, and the power gear's end past the room's start, which it stands beyond. */
	console: { gap: 0.03, from: 2.4 },
	/** The far wall: the hatch's middle and its side offset, the access panel's middle, the vented panel's. */
	hatch: { u: 2.3, y: 2.2 },
	access: { y: 1.75 },
	vented: { u: 2.0, y: 1.6 },
	/** One ladder piece's height: the rungs stacked from the floor to the hatch. */
	rung: 0.524,
	kick: { u: 1.0, half: 0.075 },
	/** A floor mark sits this far over the floor, its own 3 to 6 mm over it besides. */
	mark: 0.004
} as const;

/** A passage's door in the room's side wall (#1773, core/city/spacyPassage): its sides on plan, and out of the room. */
export interface PassageDoorSpot {
	readonly a: XZ;
	readonly b: XZ;
	readonly out: XZ;
}

/** What the dressing gives a room: the placements to draw and the boxes the pilot meets. */
export interface BunkerDress {
	readonly placements: readonly Placement[];
	readonly solids: readonly Box[];
	/** Where the store's console stands (#2176); it is among both. */
	readonly console: ConsoleSpot;
}

/** The groups the budget leaves out first, in order, when a room's dressing comes to more than it. */
const OPTIONAL = ['box2', 'marks', 'beacon2', 'kick', 'vented', 'ladder'] as const;
type Group = (typeof OPTIONAL)[number] | 'core';

const ref = (item: BunkerDressItem): ItemRef => `bunkerdress/${item}`;

/** A piece's local box (its own frame, before its turn), for the few that stand on the floor or low on a wall. */
const LOCAL: Partial<Record<BunkerDressItem, { min: readonly number[]; max: readonly number[] }>> =
	{
		'pallet-rack': { min: [-1.45, 0, -0.54], max: [1.45, 3.713, 0.54] },
		'breaker-panel': { min: [-0.31, 0, 0], max: [0.305, 0.9, 0.195] },
		cabinet: { min: [-0.26, 0, 0], max: [0.255, 0.7, 0.245] }
	};

/**
 * The pieces the pack lays along their own +x from x = 0, and the plane each
 * is its own mirror across (core/city/kits packPose, #1332): drawn in
 * Babylon's frame they ran back from where they were put, the main pipe into
 * the wall at its start and short of the far wall, the tray off the far wall.
 * `put` takes the pose meant and draws it there.
 */
const ANCHORED: Partial<Record<BunkerDressItem, 'y' | 'z'>> = {
	'pipe-m-050': 'z',
	'pipe-m-100': 'z',
	'pipe-m-200': 'z',
	'pipe-m-elbow': 'y',
	'pipe-m-tee': 'y',
	'valve-m-gate': 'z',
	'pipe-l-200': 'z',
	'pipe-l-elbow': 'y',
	'pipe-l-tee': 'y',
	tray: 'z',
	'tray-cables': 'z'
};

/**
 * The room's frame (#1074, core/city/bunker bunkerPlan): `u` across the room
 * from its middle, `v` in from the blast door's plane, y up; and its walls.
 */
interface Frame {
	/** The door's middle, on plan. */
	readonly o: XZ;
	/** Across, and in (away from the street). */
	readonly s: XZ;
	readonly into: XZ;
	/** The side walls' inner faces at u = ±half; the room past the blockhouse from v0 to the far wall's face at v1. */
	readonly half: number;
	readonly v0: number;
	readonly v1: number;
	readonly floor: number;
	readonly ceiling: number;
}

function frameOf(b: Bunker): Frame {
	const o: XZ = [(b.door.a[0] + b.door.b[0]) / 2, (b.door.a[1] + b.door.b[1]) / 2];
	const into: XZ = [-b.out[0], -b.out[1]];
	const s: XZ = [b.out[1], -b.out[0]];
	const rackV = (b.rack.x - o[0]) * into[0] + (b.rack.z - o[1]) * into[1];
	return {
		o,
		s,
		into,
		half: BUNKER.houseWidth / 2 - SKIN,
		v0: BUNKER.houseDepth,
		v1: rackV + BUNKER.rackOff,
		floor: b.deep,
		ceiling: b.ground
	};
}

/** A direction in the room's frame (du across, dv in) on plan. */
const dirOf = (f: Frame, du: number, dv: number): XZ => [
	f.s[0] * du + f.into[0] * dv,
	f.s[1] * du + f.into[1] * dv
];
/** The yaw that turns a piece's +z onto a plan direction (core/city/dressing Placement). */
const yawTo = (d: XZ) => Math.atan2(d[0], d[1]);
/** The yaw that turns a piece's +x onto a plan direction: a run's way. */
const yawAlong = (d: XZ) => Math.atan2(-d[1], d[0]);

/**
 * Every piece of a bunker's room (#1214): placements and solids in the
 * world's frame, at most `BUNKER_DRESS.budget` triangles and the console's. `seed` is the
 * room's own stream (`bunkerDressSeed`).
 */
export function bunkerDress(
	b: Bunker,
	seed: number,
	door: PassageDoorSpot | null = null
): BunkerDress {
	const t = BUNKER_DRESS;
	const f = frameOf(b);
	const rnd = seeded(seed);
	const list: { group: Group; p: Placement }[] = [];
	const solids: { group: Group; box: Box }[] = [];
	// Which wall takes the pipes; the other takes the tray, the power gear and the rack.
	const drawn = rnd() < 0.5 ? -1 : 1;
	// A passage's door in a side wall (#1773): the pipes take that wall, high over it, clear of it.
	const a = door ? (door.out[0] * f.s[0] + door.out[1] * f.s[1] > 0 ? 1 : -1) : drawn;
	const doorV = door
		? [door.a, door.b].map((q) => (q[0] - f.o[0]) * f.into[0] + (q[1] - f.o[1]) * f.into[1])
		: null;
	const bSide = -a;
	const put = (
		group: Group,
		item: BunkerDressItem,
		u: number,
		v: number,
		y: number,
		yaw: number,
		extra: Partial<Placement> = {}
	) => {
		const x = f.o[0] + f.s[0] * u + f.into[0] * v;
		const z = f.o[1] + f.s[1] * u + f.into[1] * v;
		const mirror = ANCHORED[item];
		const meant: Placement = { item: ref(item), x, y, z, yaw, scale: 1, prop: -1, ...extra };
		let p = meant;
		if (mirror) {
			const pose = packPose(yaw, meant.tip ?? 0, mirror);
			p = { ...meant, yaw: pose.yaw, tip: pose.tip };
			if (!pose.tip) delete (p as { tip?: number }).tip;
		}
		list.push({ group, p });
		const local = LOCAL[item];
		if (local) solids.push({ group, box: boxOf(p, local) });
	};
	// A wall item on side `side`'s wall (its plane z = 0 on the wall, facing the room).
	const onSide = (
		group: Group,
		item: BunkerDressItem,
		side: number,
		v: number,
		y: number,
		extra: Partial<Placement> = {},
		off = 0
	) => put(group, item, side * (f.half - off), v, y, yawTo(dirOf(f, -side, 0)), extra);
	// A wall item on the far wall, `u` across.
	const onFar = (
		group: Group,
		item: BunkerDressItem,
		u: number,
		y: number,
		extra: Partial<Placement> = {}
	) => put(group, item, u, f.v1, y, yawTo(dirOf(f, 0, -1)), extra);
	// A Kitbash part (lying on y = 0, facing +y) stood on a wall: tipped up to face the room.
	const upright = { tip: Math.PI / 2 };

	// An elbow from `at` (u, v) heading `din` to heading `dout` (each a unit along u or v), radius R.
	const elbow = (group: Group, item: BunkerDressItem, at: XZ, din: XZ, dout: XZ, y: number) => {
		const w = dirOf(f, din[0], din[1]);
		const out = dirOf(f, dout[0], dout[1]);
		// Its out end turns to the piece's -z: (w.z, -w.x) at no tip; turned over (tip π) the other way.
		const flip = Math.abs(out[0] - w[1]) + Math.abs(out[1] + w[0]) > 1e-6;
		put(group, item, at[0], at[1], y, yawAlong(w), flip ? { tip: Math.PI } : {});
	};
	// Straight lengths of `item` (L metres each) from `from` heading `d`, `span` metres, stretched to fit.
	const straights = (
		group: Group,
		item: BunkerDressItem,
		length: number,
		from: XZ,
		d: XZ,
		span: number,
		y: number
	): number => {
		if (span <= 1e-6) return 0;
		const n = Math.max(1, Math.ceil(span / (length * t.stretch[1]) - 1e-9));
		const each = span / n;
		const yaw = yawAlong(dirOf(f, d[0], d[1]));
		for (let k = 0; k < n; k++)
			put(group, item, from[0] + d[0] * each * k, from[1] + d[1] * each * k, y, yaw, {
				stretch: each / length
			});
		return n;
	};

	// ---- The main pipe (L): out of the pipe wall past the room's start, along it high, into the far wall.
	{
		const y = f.ceiling - t.main.below;
		const R = t.main.radius;
		const wallV = f.v0 + t.mainFrom;
		const u = a * (f.half - t.main.off);
		// The elbow, laid from the run's end back to the wall: in heading out of the room, out into the wall.
		const startV = wallV + R;
		elbow('core', 'pipe-l-elbow', [u, startV], [0, -1], [a, 0], y);
		const span = f.v1 - startV;
		straights('core', 'pipe-l-200', 2, [u, startV], [0, 1], span, y);
		// Clamps to its wall, a third and two thirds along.
		for (const k of [1 / 3, 2 / 3])
			onSide('core', 'pipe-l-clamp', a, startV + span * k, y, {}, t.main.off);
	}
	// ---- The valve loop (M): out of the same wall, a gate valve in the middle, back in.
	{
		const y = f.floor + t.loop.height;
		const R = t.loop.radius;
		const u = a * (f.half - t.loop.off);
		const out0 = f.v0 + t.loop.from;
		const v = out0 + R;
		elbow('core', 'pipe-m-elbow', [u, v], [0, -1], [a, 0], y);
		put('core', 'pipe-m-050', u, v, y, yawAlong(dirOf(f, 0, 1)));
		put('core', 'valve-m-gate', u, v + 0.5, y, yawAlong(dirOf(f, 0, 1)));
		put('core', 'pipe-m-050', u, v + 1, y, yawAlong(dirOf(f, 0, 1)));
		elbow('core', 'pipe-m-elbow', [u, v + 1.5], [0, 1], [a, 0], y);
	}
	// ---- The cable tray: under the ceiling along the other wall, from the far wall back, its cables in it.
	{
		const y = f.ceiling - t.tray.below;
		const u = bSide * (f.half - t.tray.off);
		const n = Math.min(t.tray.most, Math.floor((f.v1 - f.v0 - t.stairClear) / 2));
		const yaw = yawAlong(dirOf(f, 0, 1));
		for (let k = 0; k < n; k++) {
			const v = f.v1 - 2 * (k + 1);
			put('core', 'tray', u, v, y, yaw);
			put('core', 'tray-cables', u, v, y, yaw);
			put('core', 'tray-hanger', u + 0, v + 1, y, yaw);
		}
	}
	// ---- The power gear under it: a breaker panel or a cabinet, a meter, a lamp; the rack in the far corner.
	{
		const panel: BunkerDressItem = rnd() < 0.5 ? 'breaker-panel' : 'cabinet';
		onSide('core', panel, bSide, f.v0 + 1.2, f.floor + t.panelFoot);
		onSide('core', 'meter-box', bSide, f.v0 + 2.2, f.floor + t.meterAt);
		onSide('core', 'wall-lamp', bSide, f.v0 + 1.7, f.floor + t.lampAt);
		const r = t.rack;
		const rv = f.v1 - r.end - r.length / 2;
		const ru = bSide * (f.half - r.half - r.gap);
		const ryaw = yawTo(dirOf(f, -bSide, 0));
		put('core', 'pallet-rack', ru, rv, f.floor, ryaw);
		// Its stores: one pallet of boxes on the floor at one end, one on the deck at the other.
		const end = rnd() < 0.5 ? -1 : 1;
		const along = (k: number) => rv + k * 0.72;
		put('core', 'pallet-boxes', ru, along(end), f.floor + r.decks[0], ryaw);
		put('box2', 'pallet-boxes', ru, along(-end), f.floor + r.decks[1], ryaw);
		put('marks', 'oil-stain', bSide * (f.half - 2.2), rv, f.floor + t.mark, rnd() * Math.PI * 2);
	}
	// ---- The store's console (#2176): against the same wall, midway between the power gear and the
	// pallet rack. Never the pipe wall, whose passage door is a walk away from the stair.
	const consoleV = (f.v0 + t.console.from + f.v1 - t.rack.end - t.rack.length) / 2;
	const consoleU = bSide * (f.half - CONSOLE.back - t.console.gap);
	const console: ConsoleSpot = {
		x: f.o[0] + f.s[0] * consoleU + f.into[0] * consoleV,
		y: f.floor,
		z: f.o[1] + f.s[1] * consoleU + f.into[1] * consoleV,
		yaw: yawTo(dirOf(f, -bSide, 0))
	};
	// ---- The pipe wall's lamp, and a beacon either side where the stair comes down.
	const lampV = f.v0 + Math.max(3.6, (f.v1 - f.v0) * 0.6);
	const clearOfDoor =
		doorV && lampV > Math.min(...doorV) - 0.5 && lampV < Math.max(...doorV) + 0.5
			? Math.min(...doorV) - 0.6
			: lampV;
	onSide('core', 'wall-lamp', a, clearOfDoor, f.floor + t.lampAt);
	onSide('core', 'beacon', bSide, f.v0 + 0.3, f.floor + t.beaconAt);
	onSide('beacon2', 'beacon', a, f.v0 + 0.15, f.floor + t.beaconAt);
	// ---- The far wall: the access panel over the rack, a round hatch with rungs up to it, a vented panel, kick plates.
	{
		onFar('core', 'panel-access', 0, f.floor + t.access.y, upright);
		const hu = a * t.hatch.u;
		onFar('core', 'panel-hatch', hu, f.floor + t.hatch.y, upright);
		const top = f.floor + t.hatch.y - 0.5;
		for (let y = top - t.rung / 2; y - t.rung / 2 > f.floor + 0.05; y -= t.rung)
			onFar('ladder', 'ladder-rungs', hu, y, upright);
		onFar('vented', 'panel-vented', bSide * t.vented.u, f.floor + t.vented.y, upright);
		for (const side of [-1, 1])
			onFar('kick', 'kick-plate', side * t.kick.u, f.floor + t.kick.half, upright);
	}
	// ---- A crack across the floor, part way down the room, off the walk.
	put(
		'marks',
		'crack',
		a * (t.walk + 0.9),
		f.v0 + (f.v1 - f.v0) * (0.3 + 0.2 * rnd()),
		f.floor + t.mark,
		rnd() * Math.PI * 2
	);

	// Over budget (the largest rooms): leave out the optional groups, in order.
	const left = new Set<Group>(['core', ...OPTIONAL]);
	const cost = () =>
		list.reduce((n, e) => (left.has(e.group) ? n + itemTriangles(e.p.item) : n), 0);
	for (const g of OPTIONAL) {
		if (cost() <= t.budget) break;
		left.delete(g);
	}
	return {
		// The console over and above the budget (#2176): it costs a room none of its dressing.
		placements: [
			...list.filter((e) => left.has(e.group)).map((e) => e.p),
			consolePlacement(console)
		],
		solids: [...solids.filter((e) => left.has(e.group)).map((e) => e.box), consoleBox(console)],
		console
	};
}

/** A bunker room's own stream (#1214): its building's interior seed, kept apart from every other draw. */
export function bunkerDressSeed(citySeed: number, building: number): number {
	return (interiorSeed(citySeed, building) ^ 0x4be) >>> 0;
}

/** A placed piece's box in the world: its local box turned by its yaw (a quarter turn, the room's walls). */
function boxOf(p: Placement, local: { min: readonly number[]; max: readonly number[] }): Box {
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	// Local x → (c, -s), local z → (s, c), on plan (render/city/kitView instanceMatrix).
	const xs: number[] = [];
	const zs: number[] = [];
	for (const lx of [local.min[0]!, local.max[0]!])
		for (const lz of [local.min[2]!, local.max[2]!]) {
			xs.push(p.x + c * lx + s * lz);
			zs.push(p.z - s * lx + c * lz);
		}
	const x0 = Math.min(...xs),
		x1 = Math.max(...xs),
		z0 = Math.min(...zs),
		z1 = Math.max(...zs);
	const y0 = p.y + local.min[1]!,
		y1 = p.y + local.max[1]!;
	return box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);
}
