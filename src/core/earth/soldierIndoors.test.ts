// The Invid Soldier comes in after you (#3424): the only one that does, at a walk, by its own eyes.
import { describe, expect, it } from 'vitest';
import { RUIN, RUIN_STAGES, pileLieAt, rubbleShape } from '../city/ruin';
import { createAlert } from '../guide/alert';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunStep } from '../run';
import { HOUSE_FALL } from './houseHarm';
import { INDOORS, seesFrom } from './indoors';
import { isRuinId } from './ruinPlans';
import { call, give, RANK, toldOn, type Order } from './invidOrders';
import { SCOUT, scoutAt, scoutBody, scoutsApart, scoutUp, stepScout, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { goOn, openTown, porchOf, searchOf, sentIn, waysOf } from './soldierIndoors.checks';
import { SOLDIER, soldierAt, stepSoldier } from './soldier';

const town = openTown(5);
const { layout } = town;
const houses = layout.buildings
	.map((b, id) => ({ b, id }))
	.filter(({ b }) => !b.prefab || !isRuinId(b.prefab.id));
const kindOf = ({ b }: (typeof houses)[number]) => b.prefab?.id.replace(/-.*/, '') ?? 'built';
/** One of each kind of the pack's homes, and a built one of each height, the shop among them. */
const oneOfEach = houses.filter((h, k) => {
	const key = (x: typeof h) =>
		`${kindOf(x)}${x.b.prefab ? '' : `${waysOf(town, x.id).inside.floors.length}${!!x.b.parts[0]!.shops}`}`;
	return houses.findIndex((o) => key(o) === key(h)) === k;
});
/** A home with a stair, and its lookouts by storey. */
const colonial = houses.find(({ b }) => b.prefab?.id === 'colonial-a')!.id;
const own = houses.find(({ b, id }) => !b.prefab && waysOf(town, id).inside.floors.length > 1)!.id;
const upstairs = (house: number) => {
	const { lookouts, inside } = waysOf(town, house);
	return lookouts.find((l) => l.y === inside.floors[1]!.y)!;
};
/** A Soldier in `house` already, stood at `spot`, looking `yaw`, with nothing to go on. */
function within(house: number, spot: Vec3, yaw: number): Scout {
	const { s } = goOn(
		sentIn(town, house, waysOf(town, house).lookouts[0]!),
		town,
		20,
		null,
		(x) => town.indoors!.at(x.scout.position) === house
	);
	const search = { ...s.soldier!.search!, way: [], bound: null };
	const soldier = { ...s.soldier!, search };
	const before = { position: spot, heading: yaw };
	return { ...s, position: spot, heading: yaw, before, speed: 0, soldier };
}
const facing = (a: Vec3, b: Vec3) => Math.atan2(b.x - a.x, b.z - a.z);

describe('a Soldier in a house (#3424)', () => {
	it.each(oneOfEach.map((h) => [layout.buildings[h.id]!.prefab?.id ?? `built ${h.id}`, h.id]))(
		'goes through every room of one, up the stairs and out again, never stuck (%s)',
		(_, id) => expect(searchOf(town, id as number)).toEqual([])
	);

	it('is not stuck for its furniture being thrown about round it', () => {
		for (const id of [own, colonial]) expect(searchOf(town, id, 25)).toEqual([]);
	});

	it('turns round on the stairs when it knows better', () => {
		const ways = waysOf(town, colonial);
		const low = ways.inside.floors[0]!.y;
		const mid = goOn(
			sentIn(town, colonial, upstairs(colonial)),
			town,
			90,
			null,
			({ scout }) => scout.position.y > low + 2
		).s;
		expect(mid.position.y).toBeLessThan(low + 2.2);
		const below = ways.lookouts.find((l) => l.y === low)!;
		const back = { ...mid, alert: { ...mid.alert, state: 'heard' as const, at: below, ms: 0 } };
		const { steps, s } = goOn(back, town, 30, null, (x) => apart(x.scout.position, below) < 0.3);
		expect(apart(s.position, below)).toBeLessThan(0.3);
		expect(s.position.y).toBeCloseTo(low);
		// Down the flight, never through the floor.
		const { from, to, y0, y1 } = ways.inside.stair.flights[0]!;
		const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
		for (const { scout } of steps) {
			const { x, y, z } = scout.position;
			if (y < y0 + 0.05) continue;
			const k = (y - y0) / (y1 - y0);
			const on = { x: from[0] + (to[0] - from[0]) * k, z: from[1] + (to[1] - from[1]) * k };
			expect(apart({ x, z }, on)).toBeLessThan(0.05 * long);
		}
	});

	// A home and a built house; every house of this town, and of four more, is the sweep's.
	it.each([
		['in', false],
		['out', true]
	])(
		'never cuts through the walls when it hears something from the porch, or that moves on, on its way %s',
		(_, out) =>
			expect(
				[
					[colonial, 0],
					[own, 40]
				].flatMap(([id, ticks]) => porchOf(town, id!, out as boolean, ticks))
			).toEqual([])
	);

	it('leaves a house another of them is in to that one', () => {
		const first = within(colonial, waysOf(town, colonial).lookouts[0]!, 0);
		const second = { ...sentIn(town, colonial, first.position), id: 8 };
		const goes = (others: readonly Scout[]) =>
			goOn(second, town, 20, null, () => {}, { others }).steps.some(
				(s) => !!s.scout.soldier!.search
			);
		expect(goes([]), 'on its own, it goes in').toBe(true);
		expect(goes([first])).toBe(false);
	});

	it('finds somebody who has gone upstairs, and nobody who has gone', () => {
		const up = upstairs(colonial);
		const door = waysOf(town, colonial).doors[0]!.inside;
		const { steps } = goOn(sentIn(town, colonial, door), town, 200, up, (s) => !!s.beam);
		expect(steps.at(-1)!.beam).toBeDefined();
		expect(steps.at(-1)!.scout.position.y).toBeGreaterThan(1);
		const gone = goOn(sentIn(town, colonial, door), town, 200, at(400, 400));
		expect(gone.steps.some((s) => s.raised === 'spotted' || s.beam)).toBe(false);
	});

	it('ducks and turns a shoulder to get through an inside door, and is slower for it', () => {
		const ways = waysOf(town, own);
		let through = 0;
		goOn(sentIn(town, own, upstairs(own)), town, 60, null, ({ scout: s }) => {
			const f = ways.inside.floors.find((x) => Math.abs(x.y - s.position.y) < 0.1);
			for (const w of f?.walls ?? [])
				for (const g of w.gaps) {
					const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
					const m = (g.from + g.to) / 2 / l;
					const x = w.a[0] + (w.b[0] - w.a[0]) * m;
					const z = w.a[1] + (w.b[1] - w.a[1]) * m;
					if (Math.hypot(x - s.position.x, z - s.position.z) > 0.25) continue;
					through++;
					expect(s.soldier!.duck).toBeGreaterThan(0.95);
					expect(s.speed).toBeLessThan(SOLDIER.walk * 0.8);
					// Under the door's head, and no wider than it.
					const body = scoutBody(s);
					expect(body.half.y * 2).toBeLessThan(2.2);
					expect(body.half.x).toBeLessThan(0.5);
				}
		});
		expect(through).toBeGreaterThan(10);
	});

	it('sees who is in the room with it, not through a wall, and not behind its back', () => {
		const ways = waysOf(town, colonial);
		const pairs = ways.lookouts.flatMap((a) =>
			ways.lookouts.filter((b) => b !== a).map((b) => [a, b] as const)
		);
		const eye = (p: Vec3) => ({ ...p, y: p.y + SOLDIER.eye });
		const chest = (p: Vec3) => ({ ...p, y: p.y + 1.4 });
		const sees = (a: Vec3, b: Vec3) => seesFrom(ways, town.sight, eye(a), chest(b));
		const walled = pairs.filter(([a, b]) => a.y === b.y && !sees(a, b));
		expect(walled.length).toBeGreaterThan(0);
		for (const [a, b] of walled) {
			const { s } = goOn(within(colonial, a, facing(a, b)), town, 0.1, b);
			expect(s.alert.sees).toBe(false);
		}
		// In plain view, three metres off.
		const [spot] = ways.lookouts;
		const by = Array.from({ length: 16 }, (_, k) => {
			const a = (k / 16) * 2 * Math.PI;
			return { x: spot!.x + 3 * Math.sin(a), y: spot!.y, z: spot!.z + 3 * Math.cos(a) };
		}).find((p) => sees(spot!, p));
		expect(by).toBeDefined();
		const ahead = facing(spot!, by!);
		const look = (yaw: number) => goOn(within(colonial, spot!, yaw), town, 0.1, by!).s.alert.sees;
		expect(look(ahead)).toBe(true);
		expect(look(ahead + Math.PI)).toBe(false);
	});

	it('goes in where its quarry was last seen by a door, and where one that outranks it says', () => {
		const { doors } = waysOf(town, colonial);
		const step = doors[0]!.gate;
		const lost = goOn(sentIn(town, colonial, { ...step, y: 0.1 }), town, 20, null).s;
		expect(town.indoors!.at(lost.position)).toBe(colonial);
		const free = { ...sentIn(town, colonial, step as Vec3), alert: createAlert() };
		const boss = {
			id: 1,
			rank: RANK.royalCommand,
			position: at(free.position.x + 10, free.position.z)
		};
		const order: Order = { by: 1, rank: boss.rank, at: upstairs(colonial), leave: [] };
		const [sent] = give([free], boss, order);
		expect(town.indoors!.at(goOn(sent!, town, 20, null).s.position)).toBe(colonial);
		// Called by it in there, it stops and listens; sent elsewhere, it comes out.
		const [called] = call([within(colonial, waysOf(town, colonial).lookouts[0]!, 0)], boss);
		expect(goOn(called!, town, 1, null).s.speed).toBe(0);
		const [off] = give([called!], boss, { ...order, at: at(0, 0) });
		expect(town.indoors!.at(goOn(off!, town, 40, null).s.position)).toBeUndefined();
	});

	it('never leaves its crowd without a word: they watch the doors, and are let go when it has looked', () => {
		const ways = waysOf(town, colonial);
		const from = sentIn(town, colonial, ways.lookouts[0]!);
		const { x, z } = from.position;
		let crowd = [-4, 0, 4].map((d, k) => scoutAt(town, { x: x + d * 2, z: z + 14 }, 0, k + 1));
		const { steps } = goOn(from, town, 6, null, (s) => !!s.order, { others: crowd });
		const { order, scout } = steps.at(-1)!;
		expect(order?.posts ?? []).not.toHaveLength(0);
		expect(town.indoors!.at(scout.position), 'still outside').toBeUndefined();
		const by = { id: scout.id, rank: RANK.soldier, position: scout.position };
		crowd = [...give(crowd, by, order!)];
		for (let t = 0; t < 45 * 60; t++)
			crowd = [
				...scoutsApart(
					crowd.map((s) => stepScout(toldOn(s, STEP_MS), null, town, STEP_MS).scout),
					town,
					STEP_MS
				)
			];
		// One by each door, and all of them still, looking at the house.
		for (const d of ways.doors)
			expect(Math.min(...crowd.map((s) => apart(s.position, d.at)))).toBeLessThan(8);
		expect(crowd.every((s) => s.speed < 0.5)).toBe(true);
		const last = goOn(scout, town, 200, null, (s) => !!s.over).steps.at(-1)!;
		expect(last.over).toBe(true);
		// ...and others are sent there again the next time.
		const others = [-4, 4].map((d, k) => scoutAt(town, { x: x + d, z: z + 14 }, 0, k + 1));
		const again = { ...from, soldier: { ...last.scout.soldier!, restMs: 0 } };
		const next = goOn(again, town, 6, null, (s) => !!s.order, { others });
		expect(next.steps.at(-1)!.order?.posts ?? []).not.toHaveLength(0);
	});

	it('gives a whole crowd spaced-apart posts round the house so none shove each other off (#3619)', () => {
		const ways = waysOf(town, colonial);
		const from = sentIn(town, colonial, ways.lookouts[0]!);
		const { x, z } = from.position;
		let crowd = Array.from({ length: 8 }, (_, k) =>
			scoutAt(town, { x: x + (k - 3.5) * 4, z: z + 14 + (k % 2) * 4 }, 0, k + 10)
		);
		const { steps } = goOn(from, town, 6, null, (s) => !!s.order, { others: crowd });
		const { order, scout } = steps.at(-1)!;
		const posts = order?.posts ?? [];
		expect(posts.length).toBeGreaterThanOrEqual(crowd.length);
		for (let i = 0; i < posts.length; i++)
			for (let j = i + 1; j < posts.length; j++)
				expect(apart(posts[i]!, posts[j]!)).toBeGreaterThanOrEqual(SCOUT.apart.least);

		const by = { id: scout.id, rank: RANK.soldier, position: scout.position };
		crowd = [...give(crowd, by, order!)];
		expect(new Set(crowd.map((s) => `${s.told?.post?.x},${s.told?.post?.z}`)).size).toBe(
			crowd.length
		);
		for (let t = 0; t < 35 * 60; t++)
			crowd = [
				...scoutsApart(
					crowd.map((s) => stepScout(toldOn(s, STEP_MS), null, town, STEP_MS).scout),
					town,
					STEP_MS
				)
			];
		for (const s of crowd) {
			expect(s.told?.post).toBeDefined();
			expect(apart(s.position, s.told!.post!), `scout ${s.id} at its post`).toBeLessThan(
				SCOUT.there
			);
			expect(s.speed, `scout ${s.id} settled`).toBeLessThan(0.2);
		}
	});

	it('knows the rumble, and walks for the door', () => {
		const lookouts = waysOf(town, colonial).lookouts;
		const plan = layout.buildings[colonial]!.lot;
		const start = within(colonial, lookouts[0]!, 0);
		expect(town.indoors!.at(start.position)).toBe(colonial);
		let s = start;
		for (let ms = HOUSE_FALL.noticeMs; ms < 12_000; ms += STEP_MS)
			s = stepSoldier(s, null, town, STEP_MS, {
				rumbles: [{ building: colonial, plan, ms }]
			}).scout;
		expect(town.indoors!.at(s.position)).toBeUndefined();
		expect(s.walked - start.walked).toBeLessThan(12 * SOLDIER.walk);
	});
});

const OPEN = '&saddlegun=off&bigger=waves';
const rules = buildCityRules(dataOf(5, OPEN), code, { sim: townOf(5).sim });
const begin = (): Run => startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 });
function play(run: Run, seconds: number, until: (s: RunStep) => boolean = () => false) {
	const steps: RunStep[] = [];
	const still = hands();
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, still, rules);
		steps.push(step);
		run = step.run;
		if (until(step)) break;
	}
	return { run, steps };
}

describe('a Soldier in a house, in a run (#3424)', () => {
	/** The pilot far off, or at `p`; a Soldier outside `house` that thinks somebody is in there. */
	const after = (house: number, p: Vec3 = at(0, 300)): Run => {
		const w = rules.scouts!.world;
		const s = sentIn(town, house, waysOf(town, house).lookouts[0]!);
		const run = placePilot(begin(), rules, p, 0);
		return {
			...run,
			scouts: [{ ...s, position: { ...s.position }, mind: soldierAt(w, s.position, 0, 7).mind }]
		};
	};

	it('swings the street door, and its steps are heard on the floor it is on, never felt', () => {
		const { steps } = play(after(own), 90);
		const pushed = steps.findIndex((s) => s.swings?.some((d) => d.kind === 'push'));
		expect(pushed).toBeGreaterThan(0);
		const [y0, y1] = waysOf(town, own).inside.floors.map((f) => f.y) as [number, number];
		const feet = steps.flatMap((s) => s.scouts?.walks ?? []);
		expect(feet.some((p) => Math.abs(p.y - y0) < 0.05)).toBe(true);
		expect(feet.some((p) => p.y > y1 - 0.05)).toBe(true);
		expect(steps.some((s) => s.tremors)).toBe(false);
	});

	it('finds the pilot there and fires: a wall stops it, and the house takes nothing', () => {
		const up = upstairs(own);
		const { run, steps } = play(after(own, up), 200, (s) => !!s.scouts?.beams);
		const beam = steps.at(-1)!.scouts?.beams?.[0];
		expect(beam?.hit).toBe(true);
		expect(run.death.mia).not.toBeNull();
		expect(run.ruins?.buildings.hurt[own]).toBeUndefined();
	});

	it('has a shot stopped by an inside wall, or breaks a window and goes on', () => {
		const ways = waysOf(town, own);
		const w = ways.inside.floors[0]!.walls.find((x) => !x.gaps.length || x.gaps[0]!.from > 1.5)!;
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		const [ux, uz] = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
		const m = { x: w.a[0] + ux * 0.9, z: w.a[1] + uz * 0.9 };
		const [near, far] = [1, -1].map((k) => at(m.x - uz * k, m.z + ux * k, w.y0)) as [Vec3, Vec3];
		const s = within(own, near, facing(near, far));
		const laser = {
			phase: 'aim' as const,
			ms: SOLDIER.laser.aimMs - 20,
			at: { ...far, y: far.y + 1.1 }
		};
		expect(town.indoors!.at(s.position)).toBe(own);
		expect(s.soldier!.search?.phase).toBe('in');
		const base = placePilot(begin(), rules, at(0, 300), 0);
		const chief = { ...s, soldier: { ...s.soldier!, laser } };
		const { run, steps } = play({ ...base, scouts: [chief] }, 0.2);
		const [beam] = steps.flatMap((x) => x.scouts?.beams ?? []);
		expect(apart(beam!.to, near)).toBeLessThan(1.05);
		expect(run.ruins?.buildings.hurt[own]).toBeUndefined();
	});

	it('goes in alone: its Scouts are sent to the doors, and go back to their rounds when it is done', () => {
		const run = after(colonial);
		const [chief] = run.scouts!;
		const { x, z } = chief!.position;
		const crowd = [-8, 0, 8].map((d, k) =>
			scoutAt(rules.scouts!.world, { x: x + d, z: z + 14 }, 0, k + 1)
		);
		const { steps } = play({ ...run, scouts: [...crowd, chief!] }, 150, (s) => {
			const now = s.run.scouts!.find((q) => q.kind)!;
			return now.walked > 20 && !now.soldier!.search;
		});
		const posted = steps.findIndex((s) => s.run.scouts!.filter((q) => q.told?.post).length === 3);
		const inside = steps.findIndex((s) =>
			s.run.scouts!.some((q) => town.indoors!.at(q.position) !== undefined)
		);
		expect(posted).toBeGreaterThan(0);
		expect(inside).toBeGreaterThan(posted);
		for (const { run: now } of steps)
			for (const s of now.scouts!)
				if (!s.kind) expect(town.indoors!.at(s.position)).toBeUndefined();
		expect(steps.at(-1)!.run.scouts!.some((s) => s.told)).toBe(false);
	});

	it('posts a whole crowd round the house in a run and lets every Scout settle without shoving (#3619)', () => {
		const run = after(colonial);
		const [chief] = run.scouts!;
		const { x, z } = chief!.position;
		const crowd = Array.from({ length: 8 }, (_, k) =>
			scoutAt(rules.scouts!.world, { x: x + (k - 3.5) * 4, z: z + 14 + (k % 2) * 4 }, 0, k + 10)
		);
		let postedAt = -1;
		const { run: settled } = play({ ...run, scouts: [...crowd, chief!] }, 60, (s) => {
			if (postedAt < 0 && s.run.scouts!.filter((q) => !q.kind && q.told?.post).length === 8)
				postedAt = s.run.clock;
			return postedAt >= 0 && s.run.clock >= postedAt + 25_000;
		});
		expect(postedAt).toBeGreaterThan(0);
		const watchers = settled.scouts!.filter((s) => !s.kind);
		expect(watchers).toHaveLength(8);
		expect(watchers.every((s) => !!s.told?.post)).toBe(true);
		expect(new Set(watchers.map((s) => `${s.told!.post!.x},${s.told!.post!.z}`)).size).toBe(8);
		for (const s of watchers) {
			expect(apart(s.position, s.told!.post!), `scout ${s.id} on post`).toBeLessThan(SCOUT.there);
			expect(s.speed, `scout ${s.id} still`).toBeLessThan(0.2);
		}
	});

	it('holds its post when it sees the pilot inside the watched house instead of shuttling (#3619)', () => {
		const ways = waysOf(town, own);
		const { lot } = layout.buildings[own]!;
		const floorY = ways.inside.floors[0]!.y;
		// Pick a side post of `own` and an indoor spot near a different wall visible through a window.
		const mid = { x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };
		const post = {
			x: mid.x,
			z: lot.z0 - SOLDIER.post,
			look: { x: mid.x, z: lot.z0 },
			building: own
		};
		const insideSpot = ways.lookouts.find(
			(l) => Math.abs(l.y - floorY) < 0.2 && l.x > lot.x0 + 1 && l.x < lot.x1 - 1
		)!;
		let s: Scout = {
			...scoutAt(town, post, 0, 1),
			told: { by: 7, rank: RANK.soldier, phase: 'go', ms: 0, at: insideSpot, leave: [], post }
		};
		// Force a fresh spotted sighting of the pilot inside the watched house.
		const spotted = {
			...s,
			alert: { ...s.alert, state: 'spotted' as const, sees: true, at: insideSpot }
		};
		s = spotted;
		let maxOff = 0;
		for (let t = 0; t < 10 * 60; t++) {
			s = stepScout(toldOn(s, STEP_MS), { position: insideSpot, afoot: true }, town, STEP_MS).scout;
			maxOff = Math.max(maxOff, apart(s.position, post));
		}
		expect(maxOff).toBeLessThan(SCOUT.there);
	});

	it('leaves its droplets when it is put down in there', () => {
		const inside = play(after(own), 150, (s) => (s.run.scouts![0]!.position.y ?? 0) > 1).run;
		const [s] = inside.scouts!;
		expect(s!.position.y).toBeGreaterThan(1);
		const dead = { ...inside, scouts: [{ ...s!, health: { ...s!.health, left: 0 } }] };
		const { run } = play(dead, 0.5);
		expect(run.cells!.droplets!.length).toBeGreaterThan(0);
		// It lies where it fell.
		expect(run.scouts![0]!.position.y).toBeCloseTo(s!.position.y);
	});

	it('drops onto the rubble when its house comes down while it lies dead upstairs (#3548)', () => {
		// Walk a Soldier upstairs on its own through the real run (bigger=waves), then finish the house with mines.
		const upstairsRun = play(
			after(own),
			150,
			(s) => (s.run.scouts![0]!.position.y ?? 0) > waysOf(town, own).inside.floors[1]!.y - 0.1
		).run;
		const [soldier] = upstairsRun.scouts!;
		const highY = soldier!.position.y;
		expect(highY).toBeGreaterThan(2.5);
		const shape = rubbleShape(layout, own);
		const rubbleY = pileLieAt(shape, soldier!.position.x, soldier!.position.z) ?? 0;
		expect(highY - rubbleY).toBeGreaterThan(1);

		// Put a dead Scout on the same house's roof as the control.
		const roofTop = Math.max(...layout.buildings[own]!.parts.map((p) => p.y1));
		const roofScout: Scout = {
			...scoutAt(rules.scouts!.world, soldier!.position, 0, 99),
			position: { x: soldier!.position.x, y: roofTop, z: soldier!.position.z },
			before: {
				position: { x: soldier!.position.x, y: roofTop, z: soldier!.position.z },
				heading: 0
			},
			roof: own,
			health: { max: 1, left: 0 }
		};

		// Helper to place enough mines against the wall to fell the house after its last-leg floor.
		const { lot } = layout.buildings[own]!;
		const wallMine = at(lot.x0 + 0.3, (lot.z0 + lot.z1) / 2, 1.2);
		const blast = (run: Run, n: number): Run => ({
			...run,
			mines: {
				held: false,
				set: Array.from({ length: n }, (_, id) => ({
					id,
					at: wallMine,
					yaw: 0,
					setAt: run.clock,
					goesAt: run.clock
				})),
				next: n
			}
		});

		// Case 1: killed upstairs BEFORE the house falls. While the house stands, it stays on its floor;
		// once the house falls, it drops to the rubble within 1 s, just like the control Scout.
		const killedBefore = applyHit(
			{ ...upstairsRun, scouts: [soldier!, roofScout] },
			{ victim: { kind: 'scout', id: soldier!.id }, damage: soldier!.health.max },
			rules
		).run;
		const standing = play(killedBefore, 1).run;
		expect(standing.scouts![0]!.position.y).toBeCloseTo(highY, 2);

		// Hit into lastLeg, wait out the last-leg floor, then finish with one more mine.
		const wounded = play(blast(standing, 10), RUIN_STAGES.floorS + 0.2).run;
		expect(rules.ruins!.fallen(own)).toBe(false);
		expect(wounded.scouts![0]!.position.y).toBeCloseTo(highY, 2);

		const fellStep = play(
			blast(wounded, 2),
			RUIN.rumbleS + 1,
			(s) => !!s.ruins?.events?.some((e) => e.building === own && e.kind === 'fall')
		);
		expect(rules.ruins!.fallen(own)).toBe(true);
		const afterDrop = play(fellStep.run, 1);
		const [droppedSoldier, droppedScout] = afterDrop.run.scouts!;
		expect(droppedScout!.position.y).toBeCloseTo(rubbleY, 1);
		expect(droppedSoldier!.position.y).toBeCloseTo(rubbleY, 1);
		expect(droppedSoldier!.before.position.y).toBeCloseTo(droppedSoldier!.position.y, 5);
		expect(droppedSoldier!.drop).toBeUndefined();
		expect(afterDrop.steps.flatMap((s) => s.scouts?.down ?? [])).toHaveLength(0);

		// Case 2: alive upstairs when the house falls (invidCrushed kills it on the fall tick).
		const woundedAlive = play(blast(upstairsRun, 10), RUIN_STAGES.floorS + 0.2).run;
		const farUp = waysOf(town, own)
			.lookouts.filter((l) => l.y === waysOf(town, own).inside.floors[1]!.y)
			.sort((a, b) => apart(b, soldier!.position) - apart(a, soldier!.position))[0]!;
		const stillUp: Run = {
			...woundedAlive,
			scouts: [
				{
					...soldier!,
					position: farUp,
					before: { position: farUp, heading: soldier!.heading },
					soldier: {
						...soldier!.soldier!,
						search: { ...soldier!.soldier!.search!, way: [], bound: null }
					}
				}
			]
		};
		const crushedStep = play(
			blast(stillUp, 2),
			RUIN.rumbleS + 1,
			(s) => !!s.ruins?.events?.some((e) => e.building === own && e.kind === 'fall')
		);
		expect(rules.ruins!.fallen(own)).toBe(true);
		const crushedAt = crushedStep.run.scouts![0]!;
		expect(scoutUp(crushedAt)).toBe(false);
		const crushedRubbleY = pileLieAt(shape, crushedAt.position.x, crushedAt.position.z) ?? 0;
		expect(crushedAt.position.y - crushedRubbleY).toBeGreaterThan(1);
		const crushedDrop = play(crushedStep.run, 1);
		const crushedSoldier = crushedDrop.run.scouts![0]!;
		expect(crushedSoldier.position.y).toBeCloseTo(crushedRubbleY, 1);
		expect(crushedSoldier.before.position.y).toBeCloseTo(crushedSoldier.position.y, 5);
		expect(crushedSoldier.drop).toBeUndefined();
		expect(
			[...crushedStep.steps, ...crushedDrop.steps].flatMap((s) => s.scouts?.down ?? [])
		).toHaveLength(1);
	});

	it('is worked out in the houses the run stands in by default, and left out with ?bigger=off', () => {
		expect(rules.scouts!.world.indoors).toBeDefined();
		const def = buildCityRules(dataOf(5, '&saddlegun=off'), code, { sim: townOf(5).sim });
		expect(def.scouts!.world.indoors).toBeDefined();
		const off = buildCityRules(dataOf(5, '&saddlegun=off&bigger=off'), code, {
			sim: townOf(5).sim
		});
		expect(off.scouts!.world.indoors).toBeUndefined();
		expect(INDOORS.body * 2).toBeLessThan(1);
	});
});
