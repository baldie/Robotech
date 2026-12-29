// Protoculture on Earth (#2897), played as the game plays it: the pilot's hands
// through `stepRun`, riding, walking, carrying and filling. ./pickups.test has what flies to them.
import { describe, expect, it } from 'vitest';
import type { RuinSim } from '../city/ruinSim';
import { reachOf } from '../collision/reach';
import { itemLoot } from '../hand/itemLoot';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import { buildCityRules } from '../net/cityRules';
import * as onFoot from '../onfoot';
import { takesBeam } from '../onfoot/loot';
import { placePilot } from '../onfoot/placePilot';
import { calm, code, hands, use } from '../players/stepWorld.checks';
import {
	driveOffer,
	heldBy,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunStep
} from '../run';
import { standBoxes } from '../world/city';
import { CELLS } from './cells';
import { hiddenIn } from './cells.checks';
import type { Spot } from './openGround';
import { apart, dataOf, townOf } from './scout.checks';

const { sim, ground } = townOf(5);
const rules = buildCityRules(dataOf(5, '&scout=off'), code, { sim });
const begin = (draw = 0): Run => startRun(rules, { from: 'deck', speed: 0, stages: [], draw });
const STILL = hands();
const drive = (forward: number) =>
	hands({
		foot: () => ({ ...onFoot.STAND_STILL, forward, sprint: forward > 0, gas: forward > 0 })
	});

const bikeId = rules.drive!.cars.find((c) => c.cls === 'cyclone')!.id;
const bikeOf = (run: Run) => run.drive ?? run.cars!.find((c) => c.id === bikeId)!;
const lying = (run: Run) => (run.hand?.dropped ?? []).filter((d) => d.item.kind === 'cell');
const levelOf = (run: Run) => run.tank?.level;

function play(run: Run, ticks: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput) => play(run, ticks, input).at(-1)!.run;

/** Beside the Cyclone and facing it, with `level` in the tank and `belt` ticks on them. */
function beside(run: Run, level: number, belt = 0): Run {
	const { x, y, z } = bikeOf(run);
	expect(run.tank, 'a tank').toBeDefined();
	expect(run.cells, 'cells').toBeDefined();
	return {
		...placePilot(run, rules, { x, y, z: z - 0.9 }, 0),
		tank: { ...run.tank!, level },
		cells: { ...run.cells!, belt, whole: belt }
	};
}

/** Walked to within `near` of (x, z) as a player would, round whatever stands in the way; null if never there. */
function walked(run: Run, to: Spot, near: number, seconds: number): Run | null {
	let way: Spot[] = [];
	let was: Spot = { x: Infinity, z: 0 };
	for (let t = 0; t < seconds * 60; t++) {
		const p = run.foot!.position;
		if (apart(p, to) < near) return run;
		if (t % 30 === 0) way = [...ground.way(p, to), to];
		while (way.length > 1 && apart(way[0]!, p) < 0.7) way.shift();
		const want = Math.atan2(way[0]!.x - p.x, way[0]!.z - p.z);
		const off = want - run.foot!.yaw;
		const turn = Math.atan2(Math.sin(off), Math.cos(off));
		// Over a yard's fence in a hop (#2912), when it is what stops them.
		const jump = t > 30 && apart(was, p) < 0.02;
		was = p;
		const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, turn, jump });
		run = after(run, 1, hands({ foot }));
	}
	return null;
}

/** Whether a pilot walking from where a run starts comes within a step of a spot, over the whole town at half a metre. */
function onFootFrom({ world, spawn }: typeof sim): (s: Spot) => boolean {
	const [CELL, REACH, BODY] = [0.5, 250, 0.35];
	const n = (2 * REACH) / CELL;
	const at = (v: number) => Math.floor((v + REACH) / CELL);
	const taken = new Uint8Array(n * n);
	for (const b of standBoxes(world)) {
		if (b.center.y - b.half.y > 1.7 || b.center.y + b.half.y < 0.45) continue;
		const r = reachOf(b);
		const [x0, x1] = [b.center.x - r.x - BODY, b.center.x + r.x + BODY].map(at) as [number, number];
		const [z0, z1] = [b.center.z - r.z - BODY, b.center.z + r.z + BODY].map(at) as [number, number];
		for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++)
			for (let z = Math.max(0, z0); z <= Math.min(n - 1, z1); z++) taken[z * n + x] = 1;
	}
	const queue = [at(spawn.position.z) * n + at(spawn.position.x)];
	for (let k = 0; k < queue.length; k++) {
		const c = queue[k]!;
		for (const [d, ok] of [
			[1, c % n < n - 1],
			[-1, c % n > 0],
			[n, c < n * (n - 1)],
			[-n, c >= n]
		] as const)
			if (ok && !taken[c + d]) {
				taken[c + d] = 2;
				queue.push(c + d);
			}
	}
	return ({ x, z }) =>
		[-1, 0, 1].some((i) =>
			[-1, 0, 1].some((j) => taken[at(z + j * CELL) * n + at(x + i * CELL)] === 2)
		);
}

describe('Protoculture on Earth (#2897)', () => {
	it('ridden dry, walked for, carried back and poured in, the Cyclone rides again', () => {
		let run = beside(begin(), CELLS.start);
		run = after(run, 1, use);
		expect(run.drive?.id).toBe(bikeId);
		// Down the main street until it dies under them, and they are off it.
		let ticks = 0;
		const slow = hands({
			foot: () => ({ ...onFoot.STAND_STILL, gas: ticks++ % 4 === 0 })
		});
		const ride = play(run, 60 * 70, slow);
		const dry = ride.findIndex((s) => s.cells?.dry);
		expect(dry).toBeGreaterThan(60 * 30);
		expect(ride.slice(dry + 1).some((s) => s.cells?.dry)).toBe(false);
		const off = ride.findIndex((s, k) => k > dry && !s.run.drive);
		expect(off).toBeGreaterThan(dry);
		run = ride[off]!.run;
		expect(levelOf(run)).toBe(0);
		expect(run.death.mia).toBeNull();
		// The nearest cell, on foot.
		const here = run.foot!.position;
		const cell = lying(run).sort((a, b) => apart(a.at, here) - apart(b.at, here))[0]!;
		const there = walked(run, cell.at, 1.2, 90);
		expect(there, 'at the cell').not.toBeNull();
		run = after(there!, 60, STILL);
		expect(run.cells!.belt).toBe(CELLS.cell);
		expect(lying(run).some((d) => d.id === cell.id)).toBe(false);
		// Back to the bike with it, poured in, and away.
		const back = walked(run, bikeOf(run), 1.8, 90);
		expect(back, 'back at the bike').not.toBeNull();
		run = after(back!, 45, hands({ exitHeld: () => true }));
		expect(run.cells!.belt).toBe(0);
		expect(levelOf(run)).toBeCloseTo(CELLS.cell);
		run = after(run, 1, use);
		expect(run.drive?.id).toBe(bikeId);
		expect(rules.drive!.code.engineOn(run.drive!)).toBe(true);
	}, 30_000);

	it('burns a full tank in about two minutes, moving or not, and nothing on foot', () => {
		const on = after(beside(begin(), CELLS.tank), 1, use);
		const full = levelOf(on)!;
		for (const input of [STILL, drive(1)])
			expect(full - levelOf(after(on, 600, input))!).toBeCloseTo(CELLS.tank / 12, 3);
		const afoot = beside(begin(), 5);
		expect(levelOf(after(afoot, 600, STILL))).toBe(5);
	});

	it('says once that it runs low, under its rider only, and again only once filled (#3462)', () => {
		const lows = (steps: RunStep[]) => steps.filter((s) => s.cells?.low).length;
		const at = (run: Run, level: number): Run => ({ ...run, tank: { ...run.tank!, level } });
		const afoot = beside(begin(), CELLS.low - 0.1);
		expect(lows(play(afoot, 60, STILL))).toBe(0);
		const on = after(beside(begin(), 5), 1, use);
		const ride = play(at(on, CELLS.low + 0.02), 120, STILL);
		expect(lows(ride)).toBe(1);
		expect(ride.find((s) => s.cells?.low)!.run.tank!.level).toBeCloseTo(CELLS.low, 1);
		// A droplet caught at the mark lifts it over, and it falls past it again.
		const beaded = play(at(ride.at(-1)!.run, CELLS.low + 0.02), 120, STILL);
		expect(lows(beaded)).toBe(0);
		// One canister in an empty tank is a filling.
		const filled = play(at(beaded.at(-1)!.run, CELLS.cell), 5, STILL).at(-1)!.run;
		expect(lows(play(at(filled, CELLS.low + 0.02), 120, STILL))).toBe(1);
		// Got on with it low already, nothing yet said of it.
		expect(lows(play(afoot, 1, use).concat(play(after(afoot, 1, use), 60, STILL)))).toBe(1);
	});

	it('dry, still steers and brakes as it rolls, and never pulls', () => {
		const on = after(beside(begin(), 1), 1, use);
		const fast = { ...on.drive!, x: -300, z: 300, heading: 0, vx: 0, vz: 20 };
		const rolling = after({ ...on, tank: { ...on.tank!, level: 1e-4 }, drive: fast }, 1, STILL);
		expect(rolling.drive?.dry).toBe(true);
		const speed = (r: Run) => Math.hypot(r.drive!.vx, r.drive!.vz);
		const coast = after(rolling, 30, drive(1));
		expect(speed(coast)).toBeLessThan(20);
		expect(speed(after(rolling, 30, drive(-1)))).toBeLessThan(speed(coast) - 5);
		const turned = after(rolling, 30, hands({ foot: () => ({ ...onFoot.STAND_STILL, right: 1 }) }));
		expect(Math.abs(turned.drive!.heading)).toBeGreaterThan(0.3);
	});

	it('takes nobody on with nothing in it', () => {
		const run = beside(begin(), 0);
		expect(driveOffer(run, rules)).toBeNull();
		const step = play(run, 1, use)[0]!;
		expect(step.run.drive ?? null).toBeNull();
		expect(step.cells?.refused).toBe('empty');
	});

	it('full, takes none: the press gets on, and what the pilot has stays on them', () => {
		const run = beside(begin(), CELLS.tank, 6);
		expect(useOffer(run, rules)).toBeNull();
		expect(driveOffer(run, rules)).toBe('in');
		const step = play(run, 1, use)[0]!;
		expect(step.run.drive?.id).toBe(bikeId);
		expect(step.run.cells!.belt).toBe(6);
		expect(lying(step.run)).toHaveLength(lying(run).length);
	});

	it('full, a pod in hand goes down behind the pilot as they get on, and is in nobody’s way after', () => {
		const full = beside(begin(), CELLS.tank);
		const run = { ...full, cells: { ...full.cells!, pod: 8 } };
		const on = after(run, 1, use);
		expect(on.drive?.id).toBe(bikeId);
		expect(heldBy(on, rules)).toBeNull();
		expect(lying(on).at(-1)!.item).toEqual({ kind: 'cell', pod: 8 });
		// Got off beside it again, that pod never comes between the pilot and the bike.
		const again = after(after(on, 1, use), 1, STILL);
		expect(again.drive ?? null).toBeNull();
		const mounted = after({ ...again, tank: { level: CELLS.tank, max: CELLS.tank } }, 1, use);
		expect(mounted.drive?.id).toBe(bikeId);
	});

	it('never holds more than its most, and offers to fill until the bar reads full', () => {
		const run = beside(begin(), CELLS.tank - 1.5, 3);
		expect(useOffer(run, rules)).toBe('fill');
		const end = after(run, 60, hands({ exitHeld: () => true }));
		expect(end.drive ?? null).toBeNull();
		expect(levelOf(end)).toBe(CELLS.tank);
		expect(useOffer(end, rules)).toBeNull();
	});

	it('leaves a pod where it was dropped, for good, and has nothing of the belt to drop', () => {
		let run = beside(begin(), 3, 3);
		const kept = after(
			placePilot(run, rules, { x: -250, y: 0, z: 40 }, 0),
			1,
			hands({ drop: () => true })
		);
		expect([kept.cells!.belt, lying(kept).length]).toEqual([3, lying(run).length]);
		run = { ...run, cells: { ...run.cells!, pod: 8 } };
		run = placePilot(run, rules, { x: -250, y: 0, z: 40 }, 0);
		run = after(run, 1, hands({ drop: () => true }));
		const mine = lying(run).at(-1)!;
		expect(heldBy(run, rules)).toBeNull();
		// Past the time any other item goes home.
		run = after({ ...run, clock: run.clock + 10 * 60_000 }, 5, STILL);
		expect(lying(run).find((d) => d.id === mine.id)?.at).toEqual(mine.at);
		// Taking it with one in hand swaps them.
		const both = { ...run, cells: { ...run.cells!, pod: 5 } };
		const down = after(both, 1, use);
		const swapped = after(down, 1, hands({ exitTap: () => true }));
		expect(heldBy(swapped, rules)).toEqual({ kind: 'cell', pod: 8 });
		expect(lying(swapped)).toHaveLength(lying(both).length);
	});

	it('is always there to find: with none left, one turns up at once, away from the pilot', () => {
		let run = beside(begin(), 0);
		for (let n = 0; n < 60; n++) {
			run = after({ ...run, hand: { ...run.hand!, dropped: [] } }, 1, STILL);
			const [cell, ...more] = lying(run);
			expect(more).toEqual([]);
			expect(cell, `cell ${n}`).toBeDefined();
			expect(apart(cell!.at, run.foot!.position)).toBeGreaterThanOrEqual(CELLS.away);
		}
	});

	it('turns up slowly to a most, wherever the pilot has left others', () => {
		const run = begin();
		expect(lying(run)).toHaveLength(CELLS.out);
		const next = after(run, CELLS.everyMs * 0.06 + 2, STILL);
		expect(lying(next)).toHaveLength(CELLS.out + 1);
		expect(lying(after(next, CELLS.everyMs * 0.06 + 2, STILL))).toHaveLength(CELLS.most);
	});

	it('counts no cell a fallen house buried as one to find', () => {
		const run = begin();
		const { spots } = rules.cells ?? { spots: [] };
		expect(spots.length).toBeGreaterThan(0);
		const house = spots.findIndex((s) => s.building !== null);
		const buried = {
			id: 99,
			item: { kind: 'cell', spot: house },
			at: spots[house]!,
			yaw: 0
		} as const;
		const ruins = Object.create(rules.ruins!, { fallen: { value: () => true } }) as RuinSim;
		const down = { ...rules, ruins };
		const { run: now } = stepRun(
			{ ...run, hand: { ...run.hand!, dropped: [buried] } },
			STILL,
			down
		);
		expect(lying(now)).toHaveLength(2);
		// Every house down, it is out in the open.
		expect(spots[(lying(now)[1]!.item as { spot: number }).spot]!.building).toBeNull();
	});

	it('lies outdoors where the pilot can get to it, in every town', () => {
		for (const seed of [1, 5, 42]) {
			const town = townOf(seed);
			const { layout } = town.sim;
			const r = seed === 5 ? rules : buildCityRules(dataOf(seed), code, { sim: town.sim });
			const spots = r.cells?.spots ?? [];
			expect(spots.length, `seed ${seed}`).toBeGreaterThan(30);
			const gets = onFootFrom(town.sim);
			for (const s of spots) {
				const inside = layout.buildings.some(
					({ lot }) => s.x > lot.x0 && s.x < lot.x1 && s.z > lot.z0 && s.z < lot.z1
				);
				expect(inside).toBe(false);
				expect(gets(s), `seed ${seed}: ${s.x}, ${s.z}`).toBe(true);
			}
		}
	}, 30_000);

	// cells.sweep.test.ts has every spot of many more.
	it.each([
		[196769, '&at=chase'],
		[616476, '']
	])('starts with none hidden in a crate (#3317, seed %i%s)', (seed, more) => {
		const town = townOf(seed, more).sim;
		const r = buildCityRules(dataOf(seed, more), code, { sim: town });
		const run = startRun(r, { from: 'chase', speed: 0, stages: [] });
		expect(lying(run)).toHaveLength(CELLS.out);
		expect(lying(run).flatMap((d) => hiddenIn(town.world, d.at))).toEqual([]);
		expect(r.cells!.spots.flatMap((s) => hiddenIn(town.world, s))).toEqual([]);
	});

	it('lies somewhere new each run, and the same for the same run', () => {
		const at = (run: Run) => lying(run).map((d) => d.at);
		expect(at(begin()).length).toBeGreaterThan(0);
		expect(at(begin())).toEqual(at(begin()));
		expect(at(begin(1))).not.toEqual(at(begin()));
	});

	it('is on the radar where it lies, with a beam over it (#3185)', () => {
		const run = begin();
		const marks = itemLoot(run, {});
		expect(marks.map((m) => m.kind)).toEqual(Array(CELLS.out).fill('protoculture'));
		expect(marks.every(takesBeam)).toBe(true);
	});

	it('loses its beam once taken, and has none thrown (#3185)', () => {
		const beams = (run: Run) =>
			itemLoot(run, {})
				.filter(takesBeam)
				.map(({ x, y, z }) => ({ x, y, z }));
		const [first] = lying(begin());
		const { x, y, z } = first!.at;
		// Clear of the bike, facing it.
		const run = placePilot(begin(), rules, { x, y, z: z - 1 }, 0);
		expect(beams(run)).toContainEqual(first!.at);
		const held = after(run, 60, STILL);
		expect(held.cells!.belt).toBe(CELLS.cell);
		expect(beams(held)).toHaveLength(CELLS.out - 1);
		expect(beams(held)).not.toContainEqual(first!.at);
		// In the air, calling or spent, it is no pickup.
		const open = placePilot(held, rules, { x: -60, y: 0, z: 0 }, Math.PI / 2);
		let gone = after(open, 1, use);
		gone = after(gone, HOLDS.press / STEP_MS, hands({ exitHeld: () => true }));
		for (const ticks of [1, 120, 60 * 15]) {
			gone = after(gone, ticks, STILL);
			expect(gone.cells!.thrown).toHaveLength(1);
			const at = gone.cells!.thrown![0]!.at;
			expect(beams(gone).filter((b) => apart(b, at) < 1)).toEqual([]);
		}
	});

	it('beside a house that has come down, can still be taken, so keeps its beam (#3185)', () => {
		const { spots } = rules.cells!;
		const houses = [...new Set(spots.flatMap((s) => s.building ?? []))].slice(0, 5);
		for (const house of houses) {
			const spot = spots.findIndex((s) => s.building === house);
			const at = spots[spot]!;
			const part = sim.layout.buildings[house]!.parts[0]!;
			const to = { x: part.x0 + 0.3, y: part.y0 + 1, z: (part.z0 + part.z1) / 2 };
			const shot = { kind: 'pulse', from: { x: 0, y: 300, z: 0 }, to, travelMs: 0, lands: 'world' };
			const begun = begin();
			const laid: Run = {
				...begun,
				hand: { ...begun.hand!, dropped: [{ id: 99, item: { kind: 'cell', spot }, at, yaw: 0 }] }
			};
			const shots = Array(3000).fill(shot) as never;
			let run = rules.ruins!.step(
				laid,
				{ contact: null, hit: null, intruderFire: { shots, blasts: [] }, run: laid },
				rules
			).run;
			run = after(run, 60 * 25, STILL);
			expect(rules.ruins!.fallen(house), `house ${house}`).toBe(true);
			expect(itemLoot(run, {}).filter(takesBeam)).toContainEqual(expect.objectContaining(at));
			// From the side away from the pile.
			const out = (lo: number, hi: number, v: number) => (v < lo ? -1 : v > hi ? 1 : 0);
			const { lot } = sim.layout.buildings[house]!;
			const [dx, dz] = [out(lot.x0, lot.x1, at.x), out(lot.z0, lot.z1, at.z)];
			const feet = { x: at.x + dx, y: at.y, z: at.z + dz };
			run = after(placePilot(run, rules, feet, Math.atan2(-dx, -dz)), 60, STILL);
			expect(run.cells!.belt, `house ${house}`).toBe(CELLS.cell);
		}
	}, 30_000);

	it('is Earth’s alone: the city has no tank and no cells', () => {
		expect(rules.cells).toBeTruthy();
		expect(calm.cells ?? null).toBeNull();
		expect(startRun(calm, { from: 'chase', speed: 150, stages: [] }).tank).toBeUndefined();
	});
});
