// The Invid Scout flies (#3301): slowly and briefly, onto a roof, over what is in its way, and down again.
import { describe, expect, it } from 'vitest';
import { isPanel } from '../city/breakables';
import { box, localTop } from '../collision/proxy';
import { clearLine } from '../guide/alert';
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import { LAYER } from '../world/layers';
import { openingStart, posesAt } from './opening';
import type { Spot } from './openGround';
import {
	SCOUT,
	scoutAt,
	scoutsApart,
	scoutShapes,
	scoutWorld,
	stepScout,
	type Scout,
	type ScoutStep
} from './scout';
import { apart, hunt, townOf } from './scout.checks';
import { housePosts, RANK } from './invidOrders';
import { openTown } from './soldierIndoors.checks';
import { PILOT } from '../onfoot/pilot';
import { FLY, skyOf, thrustOf } from './scoutFly';

const SPRINT = 8.5;
const SEEDS = [5, 1, 42];
const inAir = (s: Scout) => s.flight?.phase === 'air';
const up = (p: Vec3, y: number): Vec3 => ({ ...p, y: p.y + y });

const townWith = (seed: number) => {
	const t = townOf(seed);
	return { ...t, sky: skyOf(t.sim.layout, t.sim.world) };
};
type Town = ReturnType<typeof townWith>;

/** The middle of each side of house `id`'s roof, a little in from the edge, as soles stand there. */
function onRoof({ sim, sky }: Town, id: number, off = 3): Vec3[] {
	const { lot } = sim.layout.buildings[id]!;
	const [x, z] = [(lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2];
	const roof = sky.roof(id);
	const sides = [
		{ x: lot.x0 + off, z },
		{ x: lot.x1 - off, z },
		{ x, z: lot.z0 + off },
		{ x, z: lot.z1 - off }
	];
	const { prefab, parts } = sim.layout.buildings[id]!;
	if (!prefab)
		return sides
			.filter((p) => !roof || apart(roof.free(p), p) < 0.05)
			.map((p) => ({ ...p, y: roof?.surface(p.x, p.z) ?? parts[0]!.y1 }));
	// A pre-built home's (#2912) is not its whole lot: where a slant of it is under them.
	const slants = parts.filter((b) => b.slope);
	return !roof
		? []
		: sides
				.filter((p) => slants.some((b) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1))
				.map((p) => ({ ...p, y: roof.surface(p.x, p.z) }));
}
/** A Scout on open ground about `off` from `p`, looking at it with nothing between; null where there is no such spot. */
function watching({ world, ground }: Town, p: Vec3, off = 26): Scout | null {
	for (let k = 0; k < 16; k++) {
		const a = (k / 16) * 2 * Math.PI;
		const spot = { x: p.x + Math.sin(a) * off, z: p.z + Math.cos(a) * off };
		if (apart(ground.free(spot), spot) > 0.01) continue;
		const s = scoutAt(world, spot, a + Math.PI);
		if (clearLine(world.sight, up(s.position, SCOUT.eye), up(p, 1.4))) return s;
	}
	return null;
}
/** Every house's roof with somebody on it, and a Scout that can see them there. */
function rooftops(seed: number, off?: number) {
	const town = townWith(seed);
	const found = town.sim.layout.buildings.flatMap((_, id) => {
		for (const p of onRoof(town, id)) {
			const scout = watching(town, p, off);
			if (scout) return [{ id, p, scout }];
		}
		return [];
	});
	return { town, found };
}
/** One storey, and flat: the plainest roof of the town of `seed` with one watching it. */
function lowRoof(seed = 5) {
	const { town, found } = rooftops(seed);
	const it = found.find(({ id }) => town.sim.layout.buildings[id]!.parts[0]!.y1 < 5)!;
	expect(it, 'a low roof').toBeDefined();
	return { town, ...it };
}
/** ...with it in the air on its way up there, just over the wall. */
function aloft(seed = 5) {
	const low = lowRoof(seed);
	const { steps } = hunt(
		low.scout,
		low.town.world,
		30,
		low.p,
		(s) => inAir(s.scout) && s.scout.position.y > 4
	);
	const { scout } = steps.at(-1)!;
	expect(inAir(scout), 'in the air').toBe(true);
	return { ...low, scout };
}

/** What stands in the town: walls, trunks, rocks. */
const solidsOf = ({ sim }: Town) =>
	sim.world.boxes.filter(
		(e) =>
			e.layers & (LAYER.BUILDING | LAYER.STRUCTURE | LAYER.POST) &&
			Math.max(e.box.half.x, e.box.half.z) < 200 &&
			// (A fence it goes through, #2912.)
			!sim.layout.yards?.some(
				(p) => isPanel(p.item) && apart(p, e.box.center) < 0.5 && e.building === undefined
			)
	);
/** Whether any of `s` is inside anything that stands, by points all over its shapes. */
function insideAny(s: Scout, solids: ReturnType<typeof solidsOf>): boolean {
	const near = solids.filter(
		({ box: b }) => apart(b.center, s.position) < Math.hypot(b.half.x, b.half.z) + 6
	);
	return scoutShapes(s).some(({ center, half, orientation }) => {
		for (const i of [-1, 0, 1])
			for (const j of [-1, 0, 1])
				for (const k of [-1, 0, 1]) {
					const v = rotateVector(orientation, { x: i * half.x, y: j * half.y, z: k * half.z });
					const p = { x: center.x + v.x, y: center.y + v.y, z: center.z + v.z };
					for (const { box: b } of near) {
						const q = b.orientation;
						const l = rotateVector(
							{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
							{ x: p.x - b.center.x, y: p.y - b.center.y, z: p.z - b.center.z }
						);
						if (
							Math.abs(l.x) < b.half.x - 0.02 &&
							l.y > -b.half.y + 0.02 &&
							// (Level on a slanted roof, an edge of it dips in a little: more on a home's steep one, #2912.)
							l.y < localTop(b, l.x, l.z) - (b.slope ? (b.slope.drop > 2 ? 0.65 : 0.3) : 0.02) &&
							Math.abs(l.z) < b.half.z - 0.02
						)
							return true;
					}
				}
		return false;
	});
}

describe('an Invid Scout that sees its quarry up on a roof (#3301)', () => {
	it.each(SEEDS)(
		'flies up, lands there and claws them, whichever house it is (seed %i)',
		(seed) => {
			const { town, found } = rooftops(seed);
			expect(found.length, 'roofs in sight').toBeGreaterThan(15);
			const solids = solidsOf(town);
			const failed: string[] = [];
			for (const { id, p, scout } of found) {
				const { steps } = hunt(scout, town.world, 40, p, (s) => !!s.struck);
				const end = steps.at(-1)!;
				if (!end.struck || end.scout.roof !== id) failed.push(`house ${id}: never got to them`);
				const air = steps.filter((s) => inAir(s.scout));
				if (air.some((s) => insideAny(s.scout, solids))) failed.push(`house ${id}: through a wall`);
				const longest = Math.max(0, ...air.map((s) => s.scout.flight!.ms));
				if (longest > FLY.longestMs) failed.push(`house ${id}: ${longest} ms up`);
				if (steps.some((s) => s.scout.flight && s.scout.claw)) failed.push(`house ${id}: swiped`);
			}
			expect(failed).toEqual([]);
		}
	);

	it('takes off by its ball first, and that goes out once its feet are down', () => {
		const { town, p, scout } = lowRoof();
		const { steps } = hunt(scout, town.world, 40, p, (s) => !!s.struck);
		const first = steps.findIndex((s) => s.scout.flight);
		const left = steps.findIndex((s) => inAir(s.scout));
		const down = steps.findIndex((s) => s.scout.flight?.phase === 'out');
		const out = steps.findIndex((s, k) => k > down && !s.scout.flight);
		expect(first).toBeGreaterThan(-1);
		expect((left - first) * STEP_MS, 'a warning').toBeGreaterThan(500);
		expect((out - down) * STEP_MS).toBeGreaterThan(250);
		const thrust = steps.map((s) => thrustOf(s.scout.flight));
		for (let k = first + 1; k < left; k++) {
			expect(thrust[k]).toBeGreaterThan(thrust[k - 1]!);
			expect(steps[k]!.scout.position.y).toBeCloseTo(steps[first]!.scout.position.y, 1);
		}
		for (let k = left; k < down; k++) expect(thrust[k]).toBe(1);
		for (let k = down; k < out; k++) {
			expect(thrust[k + 1]).toBeLessThan(thrust[k]!);
			expect(steps[k]!.scout.position.y).toBeCloseTo(p.y, 0);
		}
	});

	it('is slow up there: a pilot who sprints gets away from it', () => {
		const { town, p, scout } = lowRoof();
		const { steps } = hunt(scout, town.world, 40, p, (s) => !!s.struck);
		const air = steps.filter((s) => inAir(s.scout));
		expect(air.length).toBeGreaterThan(60);
		const over = air.map((s) => apart(s.scout.position, s.scout.before.position) * 60);
		expect(Math.max(...over)).toBeGreaterThan(1);
		expect(Math.max(...over)).toBeLessThan(SPRINT * 0.75);
	});

	it('comes down after them when they do, once it has got its breath back', () => {
		const { town, id, p, scout } = lowRoof();
		const there = hunt(scout, town.world, 40, p, (s) => s.scout.roof === id && !s.scout.flight);
		const landed = there.scout;
		expect(landed.roof).toBe(id);
		// Down in the yard, in plain sight of it a moment, and standing there.
		const yard = town.world.places.hiding.find((h) => h.building === id)!;
		const at = { x: yard.x, y: 0, z: yard.z };
		const knows: Scout = {
			...landed,
			alert: { ...landed.alert, state: 'spotted', at, sees: true, unseenMs: 0 }
		};
		const { steps } = hunt(knows, town.world, 40, at, (s) => !!s.struck);
		const again = steps.findIndex((s) => s.scout.flight);
		expect(again * STEP_MS, 'rested').toBeGreaterThan(FLY.restMs * 0.8);
		expect(steps.at(-1)!.scout.roof).toBeUndefined();
		expect(steps.at(-1)!.struck).toBe(true);
	});
});

describe('a Scout posted to watch a house, its quarry not in it (#3619)', () => {
	const town = townWith(5);
	const open = openTown(5);
	/** `s`, told to watch house `id` from the post nearest it. */
	const posted = (s: Scout, id: number, at: Vec3): Scout => {
		const [post] = housePosts(open, id, [], 4, 8).sort(
			(a, b) => apart(a, s.position) - apart(b, s.position)
		);
		expect(post, `a post at house ${id}`).toBeDefined();
		return {
			...s,
			told: { by: 7, rank: RANK.soldier, phase: 'go', ms: 0, at, leave: [], post: post! }
		};
	};
	const strikes = (s: Scout, p: Vec3) =>
		!!hunt(s, open, 40, p, (step) => !!step.struck).steps.at(-1)!.struck;

	it('goes up after a pilot it sees on the roof, flat or slanted', () => {
		// Under a tall house's wall it loses sight of them and goes back to its post, whatever that is
		// for: so against one whose post names no house, which nothing has watch for them inside.
		const tried = rooftops(5).found.map(({ id, p, scout }) => {
			const s = posted(scout, id, p);
			const { x, z, look } = s.told!.post!;
			const free = { ...s, told: { ...s.told!, post: { x, z, look } } };
			return { id, free: strikes(free, p), watching: strikes(s, p) };
		});
		expect(tried.filter((t) => t.free).length, 'roofs it gets to').toBeGreaterThanOrEqual(18);
		expect(
			tried.filter((t) => t.free && !t.watching).map((t) => t.id),
			'houses whose roof it never went for'
		).toEqual([]);
	});

	it('goes for a pilot it sees in the open on the lot of a home', () => {
		const { layout } = town.sim;
		const spots = layout.buildings.flatMap(({ prefab, lot }, id) => {
			if (!prefab) return [];
			const corners = [lot.x0 + 0.6, lot.x1 - 0.6].flatMap((x) =>
				[lot.z0 + 0.6, lot.z1 - 0.6].map((z) => ({ x, y: 0, z }))
			);
			for (const p of corners) {
				if (open.indoors!.at(p) !== undefined || apart(town.ground.free(p), p) > 0.01) continue;
				const scout = watching(town, p, 14);
				if (scout) return [{ id, p, scout }];
			}
			return [];
		});
		expect(spots.length, 'homes with open ground on their lot').toBeGreaterThan(5);
		const failed = spots
			.filter(({ id, p, scout }) => !strikes(posted(scout, id, p), p))
			.map(({ id }) => id);
		expect(failed, 'homes on whose lot it never went for them').toEqual([]);
	});
});

describe('what a Scout does not know, it does not fly to (#3301)', () => {
	it.each(SEEDS)('a pilot who got onto a roof unseen is never gone after (seed %i)', (seed) => {
		const town = townWith(seed);
		// Seen in the street, then gone.
		const from = scoutAt(town.world, { x: -60, z: 0 }, Math.PI / 2);
		const lost = hunt(from, town.world, 4, { x: -20, y: 0, z: 0 }, (s) => s.raised === 'spotted');
		const blind = hunt(lost.scout, town.world, 40, null).steps;
		let compared = 0;
		town.sim.layout.buildings.forEach((_, id) => {
			if (id % 3) return;
			const [p] = onRoof(town, id, 7);
			let s = lost.scout;
			for (const was of blind) {
				s = hunt(s, town.world, STEP_MS / 2000, p!).scout;
				// Seen fair and square: from here on it knows.
				if (s.alert.sees) break;
				expect(s.roof, `house ${id}`).not.toBe(id);
				expect(s.flight).toEqual(was.scout.flight);
				expect(s.position).toEqual(was.scout.position);
				compared++;
			}
		});
		expect(compared).toBeGreaterThan(blind.length * 2);
	});
});

describe('when a Scout walks, and when it flies (#3301)', () => {
	it('never flies after a pilot over open ground: its legs are quicker', () => {
		const { world } = townWith(5);
		const { steps } = hunt(
			scoutAt(world, { x: -60, z: 0 }, Math.PI / 2),
			world,
			25,
			(t) => ({ x: -25 + PILOT.jog * t, y: 0, z: 0 }),
			(s) => !!s.struck
		);
		expect(steps.at(-1)!.struck).toBe(true);
		expect(steps.some((s) => s.scout.flight)).toBe(false);
	});

	it('goes over what is a long way round, where that is sooner, and round it where that is', () => {
		const { sim } = townWith(5);
		/** Alone on the sand with a wall `long` m long across its way, and somewhere to go beyond it. */
		const beyond = (long: number) => {
			const at = { x: 0, y: 0, z: 330 };
			const wall = {
				box: box({ x: 0, y: 1.5, z: 320 }, { x: long / 2, y: 1.8, z: 0.3 }),
				layers: LAYER.STRUCTURE
			};
			const world = scoutWorld(sim.layout, { ...sim.world, boxes: [wall] }, sim.roam);
			const scout = scoutAt(world, { x: 0, z: 310 }, 0);
			const heard: Scout = { ...scout, alert: { ...scout.alert, state: 'heard', at } };
			const { steps } = hunt(heard, world, 40, null, (s) => apart(s.scout.position, at) < 1.5);
			expect(apart(steps.at(-1)!.scout.position, at)).toBeLessThan(1.5);
			const over = steps.filter((s) => Math.abs(s.scout.position.z - 320) < 1.6);
			return {
				flew: steps.some((s) => inAir(s.scout)),
				low: Math.min(...over.map((s) => s.scout.position.y))
			};
		};
		const long = beyond(170);
		expect(long.flew).toBe(true);
		expect(long.low, 'over it, not through it').toBeGreaterThan(3.3);
		expect(beyond(30).flew).toBe(false);
	});

	it('is the same flight every time', () => {
		const { town, p, scout } = lowRoof(42);
		const once = hunt(scout, town.world, 12, p).scout;
		expect(once.roof).toBeDefined();
		expect(hunt(scout, town.world, 12, p).scout).toEqual(once);
	});
});

describe('a Scout in the air (#3301)', () => {
	it('comes down, and does not drop, when the house it was making for goes', () => {
		const { town, id, scout: from } = aloft();
		let scout = from;
		const ys = [scout.position.y];
		for (let k = 0; k < 60 * 12 && scout.flight; k++) {
			scout = stepScout(scout, null, town.world, STEP_MS, (b) => b === id).scout;
			ys.push(scout.position.y);
		}
		expect(scout.flight, 'down').toBeUndefined();
		expect(scout.roof).toBeUndefined();
		const under = skyOf(town.sim.layout, town.sim.world, (b) => b === id).ground;
		expect(scout.position.y).toBeCloseTo(under.height(scout.position.x, scout.position.z), 1);
		const drops = ys.slice(1).map((y, k) => (ys[k]! - y) * 60);
		expect(Math.max(...drops)).toBeLessThan(FLY.sink + 0.1);
	});

	it('is hit where it is: its body off the ground, and its legs out behind', () => {
		const { scout } = aloft();
		const shapes = scoutShapes(scout);
		expect(shapes.length).toBeGreaterThan(1);
		for (const { center, half } of shapes)
			expect(center.y - half.y, 'nothing hangs down').toBeGreaterThan(scout.position.y + 0.3);
		const [s, c] = [Math.sin(scout.heading), Math.cos(scout.heading)];
		const along = shapes.map(({ center: p, half }) => ({
			mid: (p.x - scout.position.x) * s + (p.z - scout.position.z) * c,
			half: half.z
		}));
		expect(Math.min(...along.map((a) => a.mid - a.half))).toBeLessThan(-2.4);
		// Standing, it is the one box it ever was.
		expect(scoutShapes(lowRoof().scout)).toHaveLength(1);
	});

	it('killed up there, its ball goes out at once and it falls to what is under it', () => {
		const { town, scout } = aloft();
		const dead: Scout = { ...scout, health: { ...scout.health, left: 0 } };
		const steps: ScoutStep[] = [];
		let s = dead;
		for (let k = 0; k < 180; k++) {
			const step = stepScout(s, null, town.world, STEP_MS);
			steps.push(step);
			s = step.scout;
		}
		expect(steps[0]!.down).toBeDefined();
		expect(steps.filter((x) => x.down)).toHaveLength(1);
		expect(thrustOf(steps[0]!.scout.flight)).toBe(0);
		expect(steps[20]!.scout.position.y).toBeLessThan(scout.position.y);
		const { x, y, z } = s.position;
		const roof = town.sky.roofUnder({ x, y: y + 0.5, z });
		const under = roof === undefined ? town.ground : town.sky.roof(roof)!;
		expect(y).toBeCloseTo(under.height(x, z), 1);
		expect(insideAny(s, solidsOf(town)), 'in a wall').toBe(false);
	});

	it('keeps clear of another one flying, and they do not land on each other', () => {
		const { town, p, scout, id } = lowRoof();
		const beside = town.ground.free({ x: scout.position.x + 4.5, z: scout.position.z });
		let two: readonly Scout[] = [
			scout,
			{ ...scoutAt(town.world, beside, scout.heading, 2), alert: scout.alert }
		];
		let both = 0;
		let least = Infinity;
		for (let k = 0; k < 60 * 30; k++) {
			const now = [...two];
			two.forEach((s, i) => {
				const rest = now.filter((_, j) => j !== i);
				now[i] = stepScout(
					s,
					{ position: p, afoot: true },
					town.world,
					STEP_MS,
					undefined,
					[],
					[],
					undefined,
					[],
					rest
				).scout;
			});
			two = scoutsApart(now, town.world, STEP_MS);
			const [a, b] = two as [Scout, Scout];
			// (On the ground they were always slow to give way.)
			if ((inAir(a) || inAir(b)) && Math.abs(a.position.y - b.position.y) < 1.5)
				least = Math.min(least, apart(a.position, b.position));
			if (inAir(a) && inAir(b)) both++;
		}
		expect(both, 'both in the air').toBeGreaterThan(30);
		expect(least).toBeGreaterThan(SCOUT.apart.least * 0.8);
		expect(two.every((s) => s.roof === id)).toBe(true);
	});
});

describe('the one that lands in the opening (#2913), on the same ball (#3301)', () => {
	it('flies down, touches down when it always did, and then its ball goes out', () => {
		const lander = (ms: number) => posesAt({ phase: 'land', ms, walkMs: ms })[0]!;
		expect(lander(100).flight?.phase).toBe('air');
		expect(lander(100).flight?.legs).toBe(1);
		expect(lander(2000).y).toBeGreaterThan(0);
		expect(lander(2000).flight!.legs, 'feet coming down').toBeLessThan(1);
		expect(lander(2101).y).toBe(0);
		expect(lander(2101).flight?.phase).toBe('out');
		expect(lander(2101 + FLY.outMs).flight).toBeUndefined();
		const start: Spot = openingStart();
		expect(apart(lander(2101), start)).toBeLessThan(30);
		expect(posesAt({ phase: 'yard', ms: 0, walkMs: 7000 }).some((p) => p.flight)).toBe(false);
	});
});
