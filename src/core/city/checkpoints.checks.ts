// What every city's evacuation checkpoints keep to (#1211), shared by
// checkpoints.test.ts (a seeded sample) and checkpoints.sweep.test.ts (every
// seed, both tiers). Each check returns its failures, so a test names them all.
import { box } from '../collision/proxy';
import { FOOT, LAYER } from '../world/layers';
import { overlapDepth } from '../world/placement';
import { view } from '../world/world';
import { cityWorld, withFurniture } from '../world/city';
import {
	CHECKPOINT,
	checkpointPlacements,
	checkpointsIn,
	checkpointTriangles,
	type Checkpoint
} from './checkpoints';
import { dressCity, entryAprons } from './dressing';
import { evacuate } from './evacuation';
import { endDoors } from './endDoors';
import { holdWalls } from './holdDress';
import type { Rect } from './layout';
import { cityLayout, citySim, setCitySwitches, type CitySim } from './simCity';
import { kitBoxes } from './solids';
import { mouthRects } from './tunnel';

/** What a checkpoint may be built of: the eleven pieces the issue named, and their coarse copies. */
export const CHECKPOINT_PIECES = [
	'jersey',
	'water',
	'block',
	'barrel',
	'cone',
	'boom',
	'booth',
	'floodlight',
	'twall',
	'gate',
	'sign'
] as const;

const GRAZE = { radius: 1, skin: 0.1 } as never;

/** What the checks read of a city's sim side (core/city/simCity CitySim). */
type Sim = Pick<
	CitySim,
	'layout' | 'dressing' | 'evacuation' | 'checkpoints' | 'checkpointPieces' | 'world'
>;

export interface CheckpointCity {
	readonly seed: number;
	readonly lowPower: boolean;
	readonly on: Sim;
	readonly off: Sim;
}

/**
 * A city with its checkpoints on and off. `full`: each from citySim as the game
 * builds it (the sweep); else the parts the checkpoints read, built once (the
 * edit loop's sample, a few seconds faster), the world with them added as
 * simCity adds them.
 */
export function checkpointCity(seed: number, lowPower: boolean, full = false): CheckpointCity {
	if (full)
		return {
			seed,
			lowPower,
			on: citySim('', seed, { lowPower, graze: GRAZE }),
			off: citySim('', seed, { lowPower, graze: GRAZE, checkpoints: false })
		};
	setCitySwitches('');
	const layout = cityLayout('', seed);
	const dressing = dressCity(layout, { lowPower });
	const evacuation = evacuate(layout, { lowPower }, dressing);
	const world = cityWorld(layout, {
		extraCars: evacuation.cars,
		placements: [...dressing, ...evacuation.cars]
	});
	// The cars drive (#810, standard since #1385), so the tunnel's mouths stand open (#1246).
	const list = checkpointsIn(world, { lowPower, driving: true });
	const pieces = checkpointPlacements(list);
	const off = { layout, dressing, evacuation, checkpoints: [], checkpointPieces: [], world };
	return {
		seed,
		lowPower,
		on: {
			...off,
			checkpoints: list,
			checkpointPieces: pieces,
			world: withFurniture(world, pieces)
		},
		off
	};
}

const name = (c: CheckpointCity, k: Checkpoint) =>
	`city ${c.seed}${c.lowPower ? ' low power' : ''} ${k.site} (${k.x.toFixed(0)}, ${k.z.toFixed(0)})`;

/**
 * Every street door but those in the hold's corners has one; the highway's as its deck
 * allows. The tunnel's mouths have none: the cars drive (#1246, standard since #1385).
 */
export function missing(c: CheckpointCity): string[] {
	const out: string[] = [];
	const { layout } = c.on;
	const list = c.on.checkpoints;
	if (list.some((k) => k.site === 'mouth'))
		out.push(`city ${c.seed}: a tunnel mouth is closed, though the cars drive`);
	const streets = endDoors(layout, holdWalls()).filter((d) => d.road !== 'highway').length;
	const doors = list.filter((k) => k.site === 'door').length;
	// The two doors at the end wall's corners stand in the hull's curve (#672): none there.
	if (doors < streets - 2)
		out.push(`city ${c.seed}: ${doors} street checkpoints of ${streets} doors`);
	return out;
}

/** A booth and a boom each, only the named pieces, and no more triangles than the cap. */
export function whole(c: CheckpointCity): string[] {
	const out: string[] = [];
	const allowed = new Set<string>(CHECKPOINT_PIECES.map((p) => `checkposts/${p}`));
	for (const k of c.on.checkpoints) {
		const items = k.pieces.map((p) => p.item);
		if (!items.includes('checkposts/booth') || !items.includes('checkposts/boom'))
			out.push(`${name(c, k)}: no booth or no boom`);
		for (const i of items)
			if (!allowed.has(i)) out.push(`${name(c, k)}: ${i} is not a checkpoint piece`);
		const n = checkpointTriangles(k.pieces);
		if (n > CHECKPOINT.triangles) out.push(`${name(c, k)}: ${n} triangles`);
		if (c.lowPower && items.some((i) => i === 'checkposts/gate' || i === 'checkposts/cone'))
			out.push(`${name(c, k)}: a gate or cones on low power`);
	}
	return out;
}

/**
 * The way past on foot: a pilot-wide corridor through the line at `gapAt`,
 * from behind it to in front, clear of every piece and of everything else the
 * pilot walks into (its floor and the kerbs aside).
 */
export function wayPast(c: CheckpointCity): string[] {
	const out: string[] = [];
	const others = view(c.off.world, FOOT | LAYER.FOOTWAY, LAYER.RAILS | LAYER.GROUND);
	for (const k of c.on.checkpoints) {
		const cs = Math.cos(k.yaw),
			sn = Math.sin(k.yaw);
		const x = k.x + k.gapAt * cs,
			z = k.z - k.gapAt * sn;
		const corridor = box(
			{ x, y: k.y + 0.3 + 0.9, z },
			{ x: 0.45, y: 0.9, z: 2.5 },
			{ x: 0, y: Math.sin(k.yaw / 2), z: 0, w: Math.cos(k.yaw / 2) }
		);
		const pieces = k.pieces.flatMap((p) => kitBoxes(p));
		const hit = [...pieces, ...others].find((b) => overlapDepth(corridor, b) > 0.02);
		if (hit) out.push(`${name(c, k)}: the way past is shut`);
	}
	return out;
}

/** Nothing in a tunnel's trench, nor on the ground in front of a ramp's foot or a stair. */
export function clear(c: CheckpointCity): string[] {
	const out: string[] = [];
	const { layout } = c.on;
	const holes = layout.tunnel ? mouthRects(layout.tunnel) : [];
	const aprons = entryAprons(layout);
	// A rect on plan as a tall box, met by the piece's own turned box.
	const column = (q: Rect) =>
		box(
			{ x: (q.x0 + q.x1) / 2, y: 0, z: (q.z0 + q.z1) / 2 },
			{ x: (q.x1 - q.x0) / 2, y: 100, z: (q.z1 - q.z0) / 2 }
		);
	const holeBoxes = holes.map(column),
		apronBoxes = aprons.map(column);
	for (const k of c.on.checkpoints)
		for (const p of k.pieces)
			for (const b of kitBoxes(p)) {
				if (holeBoxes.some((h) => overlapDepth(b, h) > 0.02))
					out.push(`${name(c, k)}: ${p.item} over a tunnel mouth`);
				if (p.y < 1 && apronBoxes.some((a) => overlapDepth(b, a) > 0.02))
					out.push(`${name(c, k)}: ${p.item} on an entry apron`);
			}
	return out;
}

/**
 * On, the world holds every piece as the pilot's street furniture, and
 * nothing else in the city moves: the same layout, dressing, jams and boxes
 * as without them, the pieces' boxes added.
 */
export function movesNothing(c: CheckpointCity): string[] {
	const out: string[] = [];
	const { on, off } = c;
	if (JSON.stringify(on.dressing) !== JSON.stringify(off.dressing))
		out.push(`city ${c.seed}: the dressing moved`);
	if (JSON.stringify(on.evacuation.cars) !== JSON.stringify(off.evacuation.cars))
		out.push(`city ${c.seed}: the jams moved`);
	if (off.checkpoints.length) out.push(`city ${c.seed}: checkpoints with them off`);
	const added = on.checkpointPieces.flatMap((p) => kitBoxes(p)).length;
	if (on.world.boxes.length !== off.world.boxes.length + added)
		out.push(
			`city ${c.seed}: ${on.world.boxes.length - off.world.boxes.length} boxes added, not ${added}`
		);
	const kept = on.world.boxes.filter((e) => !(e.layers === LAYER.DRESSING));
	const was = off.world.boxes.filter((e) => !(e.layers === LAYER.DRESSING));
	if (JSON.stringify(kept.map((e) => e.box)) !== JSON.stringify(was.map((e) => e.box)))
		out.push(`city ${c.seed}: a box other than the dressing's moved`);
	return out;
}
