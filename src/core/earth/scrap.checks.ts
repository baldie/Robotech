// What scrap's tests share (#3438): a town to salvage in, the pilot put before a
// part, and what every seed's places must keep to.
import { STEP_MS } from '../loop';
import { HOLDS } from '../hold/hold';
import { reachOf } from '../collision/reach';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { LAYER } from '../world/layers';
import { atGarage } from './garage';
import { outwards, RINGS } from './land';
import { dataOf, townOf } from './scout.checks';
import {
	SCRAP,
	SCRAP_WORTH,
	shining,
	type Scrap,
	type ScrapKind,
	type ScrapPart,
	type ScrapPlace
} from './scrap';
import { partNow, salvageNow } from './scrapStep';
import { TOWN } from './town';
import { atTruck } from './trucks';

export const SEED = 5;
export const { sim } = townOf(SEED);
export const rulesFor = (more = '', seed = SEED): RunRules =>
	buildCityRules(dataOf(seed, more), code, { sim: townOf(seed).sim });
export const rules = rulesFor('&scout=off');

export const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
export const places = (r = rules): readonly ScrapPlace[] => r.scrap?.places ?? [];
export const live = (run: Run) => (run.scrap?.spots ?? []).filter(shining);

export const STAND = hands();
export const HOLD = hands({ exitHeld: () => true });
export const TAP = hands({ exitTap: () => true });

export function play(
	run: Run,
	ms: number,
	input: RunInput | ((ms: number) => RunInput) = STAND,
	r = rules
): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		steps.push(stepRun(run, typeof input === 'function' ? input(t) : input, r));
		run = steps.at(-1)!.run;
	}
	return steps;
}
export const last = (steps: readonly RunStep[]): Run => steps.at(-1)!.run;
/** The Use pressed, and let go `ms` after. */
export const held =
	(ms: number, on: RunInput = HOLD) =>
	(t: number) =>
		t === 0 ? use : t >= HOLDS.press && t < ms ? on : STAND;
/** A whole salvage and everything of it flown in. */
export const TAKE_MS = HOLDS.salvage + 1000;

/** The first place out in the town of `kind`; -1 for none. */
export const placeOf = (kind: ScrapKind, r = rules): number =>
	places(r).findIndex((p) => 'part' in p && p.part.kind === kind);
/** The first of house `house`'s. */
export const houseOf = (house: number, r = rules): number =>
	places(r).findIndex((p) => 'house' in p && p.house === house);

/** Where somebody taking `p` stands, `off` m before it. */
export function before(p: ScrapPart, off = 0.95): Vec3 {
	return { x: p.x + Math.sin(p.yaw) * off, y: p.floor, z: p.z + Math.cos(p.yaw) * off };
}

/** `run` with place `n` alone shining and the pilot at it, `turn` radians from facing it. */
export function at(n: number, run = begin(), r = rules, turn = 0): Run {
	const scrap: Scrap = {
		...(run.scrap ?? { have: 0, laid: 0, seed: 0 }),
		spots: [{ place: n }]
	};
	const lit = { ...run, scrap, scouts: [] };
	const p = partNow(lit, r, n, true);
	if (!p) return lit;
	return placePilot(lit, r, before(p), p.yaw + Math.PI + turn);
}

/** How far (x, z) is from `b` on plan; 0 over it. */
function off(b: Box, x: number, z: number): number {
	const { w, y } = b.orientation;
	const [c, s] = [w * w - y * y, 2 * w * y];
	const [dx, dz] = [x - b.center.x, z - b.center.z];
	return Math.hypot(
		Math.max(0, Math.abs(dx * c - dz * s) - b.half.x),
		Math.max(0, Math.abs(dx * s + dz * c) - b.half.z)
	);
}

const CELL = 0.25;
const OUT = 14;
/** Whether a pilot could walk from 14 m off to `to`, round everything of `boxes` too tall to step on. */
export function walkedTo(boxes: readonly Box[], to: Vec3): boolean {
	const near = boxes.filter((b) => {
		const r = reachOf(b);
		const [low, top] = [b.center.y - r.y, b.center.y + r.y];
		return top > to.y + 0.45 && low < to.y + 1.8 && off(b, to.x, to.z) < OUT + 2;
	});
	const n = Math.ceil(OUT / CELL);
	const wide = 2 * n + 1;
	const seen = new Uint8Array(wide * wide);
	const free = (i: number, j: number) =>
		near.every((b) => off(b, to.x + (i - n) * CELL, to.z + (j - n) * CELL) > 0.36);
	if (!free(n, n)) return false;
	const queue = [n + n * wide];
	seen[queue[0]!] = 1;
	for (let k = 0; k < queue.length; k++) {
		const [i, j] = [queue[k]! % wide, Math.floor(queue[k]! / wide)];
		if (Math.hypot(i - n, j - n) * CELL >= OUT - 0.5) return true;
		for (const [a, b] of [
			[i + 1, j],
			[i - 1, j],
			[i, j + 1],
			[i, j - 1]
		] as const) {
			if (a < 0 || b < 0 || a >= wide || b >= wide || seen[a + b * wide]) continue;
			seen[a + b * wide] = 1;
			if (free(a, b)) queue.push(a + b * wide);
		}
	}
	return false;
}

/** Those out in the town of every seed. */
export const OUTDOORS: readonly ScrapKind[] = [
	'car',
	'pump',
	'rubble',
	'copier',
	'dumpster',
	'generator',
	'transformer',
	'alpha',
	'ac',
	'mower',
	'radio',
	'forklift',
	'airstation',
	'scooter'
];

/** What is wrong with the places of `seed`'s town. `houses`: how many to go into. */
export function checkScrap(seed: number, houses = Infinity): string[] {
	const { sim: town } = townOf(seed);
	const r = rulesFor('&scout=off', seed);
	const bad: string[] = [];
	const say = (what: string) => bad.push(`seed ${seed}: ${what}`);
	const all = places(r);
	const solid = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
	const boxes = town.world.boxes
		.filter((b) => b.layers & solid && !(reachOf(b.box).x > 100))
		.map((b) => b.box);
	for (const kind of OUTDOORS)
		if (!all.some((p) => 'part' in p && p.part.kind === kind)) say(`no ${kind}`);
	for (const p of all) {
		if (!('part' in p) || p.wreck) continue;
		const { part } = p;
		const it = `${part.kind} at ${part.x.toFixed(1)}, ${part.z.toFixed(1)}`;
		if (!walkedTo(boxes, before(part))) say(`${it}, out of reach`);
		if (atGarage(town.layout.garages, part.x, part.z)) say(`${it}, in a garage`);
		if (atTruck(town.layout.trucks, part.x, part.z)) say(`${it}, by a truck`);
		if (outwards(part.x, part.z) > RINGS.sand[1]) say(`${it}, out on the sand`);
	}
	const ids = [...new Set(all.flatMap((p) => ('house' in p ? [p.house] : [])))];
	// What was left for it is solid, as it is drawn.
	for (const item of [
		'roofplant/transformer',
		'salvage/dumpster-rusty',
		'salvage/alpha-wreck',
		'salvage/ac-group',
		'salvage/fuel-pump-open',
		'salvage/lawn-mower',
		'salvage/radio-table',
		'salvage/forklift',
		'salvage/air-station',
		'salvage/scooter',
		'depotstores/generator',
		'office/copier'
	])
		if (!town.world.boxes.some((b) => b.placement?.item === item)) say(`${item} is not solid`);
	// Each is had from where a pilot would stand to it.
	const run = begin(r);
	all.forEach((p, n) => {
		if ('part' in p && p.wreck) return;
		if ('house' in p && !(ids.indexOf(p.house) < houses)) return;
		if (salvageNow(at(n, run, r), r) !== n) say(`${JSON.stringify(p)}, not to be had`);
	});
	// Every house has some, no two alike, and each is walked to from a street door of it.
	if (ids.length < TOWN.houses - 1) say(`${ids.length} houses with any`);
	for (const id of ids.slice(0, houses)) {
		const parts = r.scrap!.houses.of(id);
		const want = all.filter((p) => 'house' in p && p.house === id).length;
		if (parts.length < want) say(`house ${id}: ${parts.length} of ${want}`);
		if (new Set(parts.map((p) => p.kind)).size !== parts.length) say(`house ${id}: two alike`);
		const edge = r.scrap!.houses.edge(id);
		if (!walkedTo(boxesBut(town.world.boxes, id), before(edge)))
			say(`house ${id}: fallen, out of reach`);
	}
	return bad;
}

const boxesBut = (
	all: readonly { readonly box: Box; readonly layers: number; readonly building?: number }[],
	id: number
) =>
	all
		.filter(
			(b) =>
				b.building !== id &&
				b.layers & (LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING) &&
				!(reachOf(b.box).x > 100)
		)
		.map((b) => b.box);

/** What shines in `run`, by what it is worth. */
export const worthOut = (run: Run, r = rules): number =>
	live(run).reduce((n, { place }) => {
		const p = places(r)[place]!;
		return n + ('part' in p ? SCRAP_WORTH[p.part.kind] : 2);
	}, 0);
export { SCRAP };
