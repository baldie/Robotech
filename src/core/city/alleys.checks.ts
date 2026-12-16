// What every city's alley clutter keeps to (#1216), shared by alleys.test.ts
// (a seeded sample) and alleys.sweep.test.ts (every seed, both tiers). Each
// check returns its failures, so a test names them all.
import { box, type Box } from '../collision/proxy';
import { FOOT, LAYER } from '../world/layers';
import { overlapDepth } from '../world/placement';
import { view } from '../world/world';
import { cityWorld, type CityWorld } from '../world/city';
import {
	ALLEY_ITEMS,
	ALLEYS,
	alleyPlacements,
	alleyWalls,
	alleysIn,
	alleyTriangles,
	CAN_ITEM,
	pieceBox,
	PIPE_ITEMS,
	PIPE_PIECES,
	PIPES,
	STAIN_ITEMS,
	WALL_ITEMS,
	wallWindows,
	type Alley
} from './alleys';
import { GATHER_SLACK, trianglesFrom } from './budget';
import { dressCity, type Placement } from './dressing';
import { evacuate } from './evacuation';
import { Panes } from './glass';
import { groundTop } from './ground';
import { streetDoorsOf, type StreetDoor } from './interior';
import { itemSize, type ItemRef } from './kits';
import { CITY, SIDEWALK, type CityLayout } from './layout';
import { levelsOf, tramStairRects } from './levels';
import { PLANT_EXTENT } from './roofPlant';
import { cityLayout, setCitySwitches } from './simCity';

export interface AlleyCity {
	readonly seed: number;
	readonly lowPower: boolean;
	readonly layout: CityLayout;
	readonly world: CityWorld;
	readonly alleys: readonly Alley[];
	readonly pieces: readonly Placement[];
}

/** A city's alleys, laid round its world as render/city/biome lays them. */
export function alleyCity(seed: number, lowPower: boolean): AlleyCity {
	setCitySwitches('');
	const layout = cityLayout('', seed);
	const dressing = dressCity(layout, { lowPower });
	const evacuation = evacuate(layout, { lowPower }, dressing);
	const world = cityWorld(layout, {
		extraCars: evacuation.cars,
		placements: [...dressing, ...evacuation.cars]
	});
	const alleys = alleysIn(world, { lowPower });
	return { seed, lowPower, layout, world, alleys, pieces: alleyPlacements(alleys) };
}

const KINDS = new Set<ItemRef>(Object.values(ALLEY_ITEMS));
const isPipe = (p: Placement) => PIPE_PIECES.includes(p.item);
const PIPE_R = PLANT_EXTENT['pipe-2'].max[1]! * PIPES.scale;

/**
 * A pipe piece's box (#1280): a straight from its origin along its own x,
 * stood upright when rolled, else along its yaw; an elbow its whole reach
 * round its inlet, either way.
 */
export function pipeBox(p: Placement): Box {
	const yawQ = { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) };
	if (p.item === PIPE_ITEMS.elbow) {
		// Lying flat: its reach round its inlet on plan, the pipe's own thickness up.
		const r = PLANT_EXTENT['pipe-elbow'].max[0]! * p.scale;
		return box({ x: p.x, y: p.y, z: p.z }, { x: r, y: PIPE_R, z: r }, yawQ);
	}
	const len = 2 * p.scale * (p.stretch ?? 1);
	if (p.roll)
		return box({ x: p.x, y: p.y + len / 2, z: p.z }, { x: PIPE_R, y: len / 2, z: PIPE_R }, yawQ);
	const dx = Math.cos(p.yaw),
		dz = -Math.sin(p.yaw);
	return box(
		{ x: p.x + (dx * len) / 2, y: p.y, z: p.z + (dz * len) / 2 },
		{ x: len / 2, y: PIPE_R, z: PIPE_R },
		yawQ
	);
}

/** Points along a pipe piece, every half metre, for the glass and door tests. */
function pipePoints(p: Placement): [number, number, number][] {
	const b = pipeBox(p);
	if (p.item === PIPE_ITEMS.elbow) return [[p.x, p.y, p.z]];
	const out: [number, number, number][] = [];
	const len = 2 * p.scale * (p.stretch ?? 1);
	for (let t = 0; t <= len + 1e-6; t += 0.5)
		out.push(
			p.roll
				? [p.x, p.y + t, p.z]
				: [p.x + Math.cos(p.yaw) * t, b.center.y, p.z - Math.sin(p.yaw) * t]
		);
	return out;
}
const at = (c: AlleyCity, p: Placement) =>
	`seed ${c.seed}${c.lowPower ? ' low' : ''} ${p.item} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`;

/** Only the kit's own kinds, every kind somewhere, and a fair number of walls dressed. */
export function kinds(c: AlleyCity): string[] {
	const out: string[] = [];
	for (const p of c.pieces) if (!KINDS.has(p.item)) out.push(`${at(c, p)}: not an alley kind`);
	// A garbage can is the street's bin, drawn only (#1280): nothing knocks it over.
	for (const p of c.pieces)
		if ((p.item === CAN_ITEM) !== !!p.still) out.push(`${at(c, p)}: still only as a can`);
	if (c.alleys.length < 100) out.push(`seed ${c.seed}: only ${c.alleys.length} walls dressed`);
	return out;
}

/** Metres on plan from (x, z) to a door's opening. */
function toDoor(d: StreetDoor, x: number, z: number): number {
	const ux = d.b[0] - d.a[0],
		uz = d.b[1] - d.a[1];
	const t = Math.min(1, Math.max(0, ((x - d.a[0]) * ux + (z - d.a[1]) * uz) / (ux * ux + uz * uz)));
	return Math.hypot(d.a[0] + ux * t - x, d.a[1] + uz * t - z);
}

/**
 * Never in a door's way (#1065): every street, back and party door of every
 * building near, its opening and the ground a stride out from it.
 */
export function doors(c: AlleyCity): string[] {
	const out: string[] = [];
	const cache = new Map<number, readonly StreetDoor[]>();
	const doorsOf = (id: number) => {
		let d = cache.get(id);
		if (!d) cache.set(id, (d = streetDoorsOf(c.layout, id)));
		return d;
	};
	for (const p of c.pieces) {
		// A pipe (#1280): a downpipe's foot, or a wall run, which keeps over the doors' tops.
		if (isPipe(p)) {
			if (p.item === PIPE_ITEMS.straight && p.roll) {
				c.layout.buildings.forEach((_, id) => {
					for (const door of doorsOf(id))
						if (door.y0 <= p.y + 3 && toDoor(door, p.x, p.z) < PIPE_R * 2)
							out.push(`${at(c, p)}: in a door of building ${id}`);
				});
			} else {
				const low = pipeBox(p);
				for (const [x, , z] of pipePoints(p))
					c.layout.buildings.forEach((_, id) => {
						for (const door of doorsOf(id))
							if (
								toDoor(door, x, z) < 0.5 &&
								low.center.y - PIPE_R < door.y1 &&
								low.center.y + PIPE_R > door.y0
							)
								out.push(`${at(c, p)}: across a door of building ${id}`);
					});
			}
			continue;
		}
		const [w, , d] = itemSize(p.item);
		const r = WALL_ITEMS.includes(p.item) ? w / 2 : Math.hypot(w, d) / 2;
		c.layout.buildings.forEach((b, id) => {
			const q = b.parts[0]!;
			const far = Math.hypot(
				Math.max(q.x0 - p.x, 0, p.x - q.x1),
				Math.max(q.z0 - p.z, 0, p.z - q.z1)
			);
			if (far > r + 4) return;
			for (const door of doorsOf(id)) {
				if (door.y0 > p.y + 3) continue;
				// The opening itself, and a stride out in front of it.
				const ox = (door.a[0] + door.b[0]) / 2 + door.out[0] * 1.2,
					oz = (door.a[1] + door.b[1]) / 2 + door.out[1] * 1.2;
				if (toDoor(door, p.x, p.z) < r + 0.05 || Math.hypot(ox - p.x, oz - p.z) < r + 0.6)
					out.push(
						`${at(c, p)}: in a door of building ${id}${door.party !== undefined ? ' (party)' : door.back ? ' (back)' : ''}`
					);
			}
		});
	}
	return out;
}

/** No piece but a stain in front of a pane of real glass. */
export function panes(c: AlleyCity): string[] {
	const out: string[] = [];
	const glass = new Panes(c.layout);
	for (const p of c.pieces) {
		if (STAIN_ITEMS.includes(p.item)) continue;
		if (isPipe(p)) {
			for (const [x, y, z] of pipePoints(p))
				for (const { pane } of glass.near({ x, y, z }, PIPE_R))
					out.push(`${at(c, p)}: before pane ${pane.id}`);
			continue;
		}
		const [w, h] = itemSize(p.item);
		for (const { pane } of glass.near({ x: p.x, y: p.y + h / 2, z: p.z }, Math.max(w, h) / 2))
			out.push(`${at(c, p)}: before pane ${pane.id}`);
	}
	return out;
}

/** The backs only: off the streets and their pavements, off every stair and ramp, in the hold. */
export function backs(c: AlleyCity): string[] {
	const out: string[] = [];
	const lv = levelsOf(c.layout);
	const stairs = [...lv.ramps, ...tramStairRects(lv.tram, 0)];
	for (const p of c.pieces) {
		for (const s of c.layout.streets) {
			const half = s.width / 2 + SIDEWALK + ALLEYS.fromStreet - 0.01;
			const [across, along] = s.axis === 'x' ? [p.z, p.x] : [p.x, p.z];
			if (Math.abs(across - s.at) < half && along > s.from && along < s.to)
				out.push(`${at(c, p)}: on or by a street`);
		}
		if (stairs.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1))
			out.push(`${at(c, p)}: on a stair or ramp`);
		if (p.x < CITY.x0 || p.x > CITY.x1 || p.z < CITY.z0 || p.z > CITY.z1)
			out.push(`${at(c, p)}: out of the hold`);
	}
	return out;
}

/**
 * Each on its floor: a thing stood on the ground there, a stain just over it
 * (flat), a wall box up its wall between knee and head height.
 */
export function grounded(c: AlleyCity): string[] {
	const out: string[] = [];
	for (const p of c.pieces) {
		// A pipe (#1280): at its own scale, never tipped on its own; a downpipe's foot
		// just into the ground, or up its wall above the one under it.
		if (isPipe(p)) {
			if (p.scale !== PIPES.scale) out.push(`${at(c, p)}: not at the pipe's scale`);
			const g = groundTop(c.layout, p.x, p.z);
			if (p.roll && p.y < g - PIPES.sink - 1e-6) out.push(`${at(c, p)}: into the ground`);
			if (!p.roll && p.y < g + PIPES.runAt[0] - 0.6) out.push(`${at(c, p)}: a wall run too low`);
			continue;
		}
		const wall = WALL_ITEMS.includes(p.item);
		const g = wall ? null : groundTop(c.layout, p.x, p.z);
		if (STAIN_ITEMS.includes(p.item)) {
			if (Math.abs(p.y - (g! + ALLEYS.stainLift)) > 1e-6)
				out.push(`${at(c, p)}: not flat on the ground`);
			if (itemSize(p.item)[1] !== 0) out.push(`${at(c, p)}: a stain with height`);
		} else if (!wall && Math.abs(p.y - g!) > 1e-6) out.push(`${at(c, p)}: off the ground`);
		if (p.scale !== 1 || p.tip) out.push(`${at(c, p)}: scaled or tipped`);
	}
	return out;
}

/** In nothing the pilot meets (a wall box only against its own wall), nor in another piece. */
export function clear(c: AlleyCity): string[] {
	const out: string[] = [];
	const solid = view(c.world, FOOT | LAYER.FOOTWAY, LAYER.RAILS);
	// As alleys tests them (PROBE tall at least), a hair smaller: touching is not standing in.
	const boxOf = (p: Placement) => {
		const b = isPipe(p) ? pipeBox(p) : pieceBox(p.item, p.x, p.y, p.z, p.yaw);
		return { ...b, half: { x: b.half.x - 0.03, y: b.half.y - 0.005, z: b.half.z - 0.03 } };
	};
	const boxes = c.pieces.map(boxOf);
	c.pieces.forEach((p, i) => {
		const b = boxes[i]!;
		// A wall box and a pipe (#1280) stand against their own wall.
		if (!WALL_ITEMS.includes(p.item) && !isPipe(p))
			for (const o of solid)
				if (overlapDepth(b, o) > 0.02) {
					out.push(`${at(c, p)}: in something the pilot meets`);
					break;
				}
		for (let k = 0; k < i; k++) {
			// A pipe's own pieces meet end to end.
			if (isPipe(p) && isPipe(c.pieces[k]!)) continue;
			if (overlapDepth(b, boxes[k]!) > 0.02) out.push(`${at(c, p)}: in ${c.pieces[k]!.item}`);
		}
	});
	return out;
}

/** Each wall's cluster under its cap, its pipes apart (#1280: they are held to the frame budget). */
export function capped(c: AlleyCity): string[] {
	return c.alleys
		.filter((a) => alleyTriangles(a.pieces.filter((p) => !isPipe(p))) > ALLEYS.triangles)
		.map(
			(a) =>
				`seed ${c.seed} building ${a.building} wall ${a.face}: ${alleyTriangles(a.pieces)} triangles`
		);
}

/** The spec's budget: at most this many triangles the alleys add to any frame at street height (#1216). */
export const ALLEY_FRAME = 8000;

/** What the alleys add to the heaviest frame from an eye on a `step` m grid at street height. */
export function worstAdded(
	c: AlleyCity,
	step: number
): { triangles: number; at: [number, number] } {
	let worst = { triangles: 0, at: [0, 0] as [number, number] };
	for (let x = CITY.x0; x <= CITY.x1; x += step)
		for (let z = CITY.z0; z <= CITY.z1; z += step) {
			const n = trianglesFrom(c.pieces, [x, 2, z], c.lowPower, GATHER_SLACK);
			if (n > worst.triangles) worst = { triangles: n, at: [x, z] };
		}
	return worst;
}

/**
 * No meter or junction box hung over a window its wall paints (#1708): each
 * wall piece's span along its wall and up it, against the wall's ground-storey
 * window rects, measured from the ground under it as the alleys lay it.
 */
export function windowsClear(c: AlleyCity): string[] {
	const out: string[] = [];
	const walls = new Map(alleyWalls(c.layout).map((w) => [`${w.building}:${w.face}`, w]));
	for (const a of c.alleys) {
		const wall = walls.get(`${a.building}:${a.face}`);
		if (!wall) continue;
		const { f } = wall;
		const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
		const ax = (f.b[0] - f.a[0]) / l,
			az = (f.b[1] - f.a[1]) / l;
		const windows = wallWindows(c.layout, a.building, f);
		for (const p of a.pieces) {
			if (!WALL_ITEMS.includes(p.item)) continue;
			const [w, h] = itemSize(p.item);
			const u = (p.x - f.a[0]) * ax + (p.z - f.a[1]) * az;
			const g = groundTop(c.layout, p.x + f.out[0] * 0.4, p.z + f.out[1] * 0.4);
			const y0 = p.y - g,
				y1 = y0 + h;
			for (const r of windows)
				if (r.s0 < u + w / 2 && u - w / 2 < r.s1 && r.y0 < y1 && y0 < r.y1)
					out.push(
						`${at(c, p)}: building ${a.building} face ${a.face}, u ${u.toFixed(2)} over the window at u ${r.s0.toFixed(2)}-${r.s1.toFixed(2)}`
					);
		}
	}
	return out;
}
