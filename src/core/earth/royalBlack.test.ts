// The black and purple Royal Command Battloid (#4359), the rank and file's: it fights as Corg's green one does, and not as well.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Run } from '../run';
import { call, give, keepOn, RANK, rankOf, type Caller, type Order } from './invidOrders';
import { invidWeaponEvents } from './invidWeaponEvents';
import { HUES, ROYAL, royalAt, type RoyalHue } from './royal';
import { attacks, strayed, watch } from './royal.checks';
import { isRoyalStage, pickShotRoyal, royalPose } from './royalPose';
import { scoutAt, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { callerOf, soldierAt } from './soldier';

const { sim, world } = townOf(5, '&saddlegun=off');
const rulesFor = (words: string) =>
	buildCityRules(dataOf(5, `&saddlegun=off${words}`), code, { sim });
const begin = (words: string) =>
	startRun(rulesFor(words), { from: 'deck', speed: 0, stages: [], draw: 3 });
const EAST = Math.PI / 2;
const HERE = at(0, 0);
const one = (hue: RoyalHue, x = -30, z = 0, up = 3, id = 7): Scout =>
	royalAt(world, { x, z }, EAST, id, up, hue);

describe('the black one attacks on sight, as Corg’s does (#4359)', () => {
	it('with nobody having fired at it, as soon as it has made them out, its warning first', () => {
		const { steps } = watch(one('black'), world, 8, () => HERE);
		const saw = steps.find((s) => s.raised === 'spotted');
		const began = steps.find(attacks);
		expect(began!.ms - saw!.ms).toBeLessThan(2000);
		expect(began!.warns).toBeDefined();
		expect(steps.some((s) => s.fires || s.launches)).toBe(true);
	});

	it('and is as poor at finding anybody', () => {
		const { eyes, feels, hears, waits } = HUES.black;
		expect({ eyes, feels, hears, waits }).toEqual({
			...{ eyes: HUES.green.eyes, feels: HUES.green.feels, hears: HUES.green.hears },
			waits: false
		});
	});
});

describe('it is weaker than Corg’s (#4359)', () => {
	/** How many of the same blow, one a step, put one of `hue` down. */
	const blows = (hue: RoyalHue) => {
		const rules = rulesFor('');
		let run: Run = { ...begin(''), scouts: [one(hue)] };
		for (let n = 1; n < 100; n++) {
			run = applyHit(run, { victim: { kind: 'scout', id: 7 }, damage: 2 }, rules).run;
			if (run.scouts![0]!.health.left <= 0) return n;
		}
		return Infinity;
	};

	it('goes down sooner: 40 of health to Corg’s and Sera’s 60', () => {
		expect([blows('black'), blows('green'), blows('pink')]).toEqual([20, 30, 30]);
	});

	it('is worth less, in line with that, and more than a Scout', () => {
		const worth = (hue: RoyalHue) => {
			const rules = rulesFor('&at=chase');
			const start = begin('&at=chase');
			let run: Run = { ...start, scouts: [one(hue)] };
			run = applyHit(run, { victim: { kind: 'scout', id: 7 }, damage: 1000 }, rules).run;
			for (let t = 0; t < 3; t++) run = stepRun(run, hands(), rules).run;
			expect(run.waves!.kills).toBe((start.waves!.kills ?? 0) + 1);
			return run.waves!.worth ?? 0;
		};
		expect([worth('black'), worth('green')]).toEqual([40, 60]);
		expect(worth('black')).toBeGreaterThan(TIERS.grunt);
	});

	/** When each swarm's pods began to open, and how many missiles came of it, its gun kept out of it. */
	const swarms = (hue: RoyalHue) => {
		const s = one(hue);
		const idle = { ...s, royal: { ...s.royal!, rest: { point: 0, gun: 1e9, pods: 0 } } };
		const { steps } = watch(idle, world, 40, () => HERE);
		const opened = steps.filter(
			({ scout: { royal }, warns }) => warns && royal!.act?.kind === 'pods'
		);
		const went = opened.map(({ ms }, k) =>
			steps.filter((x) => x.launches && x.ms > ms && x.ms < (opened[k + 1]?.ms ?? Infinity))
		);
		return { opened, went };
	};

	it('lets five missiles go and not ten, from both its pods and fanned to both sides', () => {
		expect(swarms('green').went[0]).toHaveLength(10);
		const [first] = swarms('black').went;
		expect(first).toHaveLength(5);
		expect(new Set(first!.map((s) => s.launches!.from.z)).size).toBe(2);
		const shot = first!.map((s) => s.launches!);
		expect(shot.map((s) => s.nth)).toEqual([0, 1, 2, 3, 4]);
		expect(shot.every((s) => s.of === 5)).toBe(true);
	});

	it('takes 11 s to load the next, where Corg’s takes 9', () => {
		/** From the last of one swarm to its pods opening again, less what shutting them takes. */
		const loads = (hue: RoyalHue) => {
			const { opened, went } = swarms(hue);
			const { rest, act } = opened[0]!.scout.royal!;
			expect(act!.ms).toBe(0);
			expect(opened.length).toBeGreaterThan(1);
			const { openMs, everyMs, shutMs } = ROYAL.missiles;
			const load = rest.pods - openMs - went[0]!.length * everyMs - shutMs;
			expect(opened[1]!.ms - opened[0]!.ms).toBeGreaterThanOrEqual(rest.pods - STEP_MS);
			return load;
		};
		expect([loads('black'), loads('green')]).toEqual([11_000, 9000]);
	});

	it('warns for 1.4 s before its big gun fires, where Corg’s warns for 1.1, and is heard to', () => {
		const warning = (hue: RoyalHue) => {
			const s = one(hue);
			const gun = { ...s, royal: { ...s.royal!, rest: { point: 0, gun: 0, pods: 1e9 } } };
			const { steps } = watch(gun, world, 12, () => HERE);
			const began = steps.find((x) => x.warns)!;
			const fired = steps.find((x) => x.fires)!;
			const heard = invidWeaponEvents([gun], [began.scout]);
			expect(heard).toMatchObject([{ kind: 'charge', chargeMs: hue === 'black' ? 1400 : 1100 }]);
			return fired.ms - began.ms;
		};
		expect(Math.abs(warning('black') - 1400)).toBeLessThan(2 * STEP_MS);
		expect(Math.abs(warning('green') - 1100)).toBeLessThan(2 * STEP_MS);
	});

	it('flies no faster than Sera’s', () => {
		const fastest = (hue: RoyalHue) => {
			const { steps } = watch(one(hue, -170, 60, 20), world, 20, () => null);
			return Math.max(...steps.map((s) => s.scout.speed));
		};
		expect(fastest('black')).toBeCloseTo(fastest('pink'), 1);
		expect(fastest('green')).toBeGreaterThan(1.1 * fastest('black'));
	});
});

describe('it does not set out to bring a house down (#4359)', () => {
	const HOUSE = world.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
	const { lot } = world.layout.buildings[HOUSE]!;
	const midZ = (lot.z0 + lot.z1) / 2;
	const out = at(lot.x0 - 3, midZ);

	it('where Corg’s fires at the house somebody went into, it looks about and lets it be', () => {
		const shots = (hue: RoyalHue) => {
			const { steps } = watch(one(hue, lot.x0 - 30, midZ), world, 25, (ms) =>
				ms < 1200 ? out : null
			);
			expect(strayed(world, steps)).toEqual([]);
			return steps.filter((s) => s.ms > 4500 && (s.fires || s.launches || s.scout.royal!.razes));
		};
		expect(shots('green').length).toBeGreaterThan(0);
		expect(shots('black')).toEqual([]);
	});

	it('nor the one its crowd is round, though it sends them to look as Corg’s does', () => {
		const round = [-3, 0, 3].map((z, k): Scout => {
			const s = scoutAt(world, { x: lot.x0 - 3, z: midZ + z }, EAST, k + 20);
			return { ...s, alert: { ...s.alert, state: 'spotted', at: at(lot.x0 + 2, midZ) } };
		});
		const razes = (hue: RoyalHue) =>
			watch(
				one(hue, lot.x0 - 30, midZ),
				world,
				10,
				() => null,
				() => ({ others: round })
			).steps.some((s) => s.scout.royal!.razes);
		expect([razes('green'), razes('black')]).toEqual([true, false]);
		const { steps } = watch(one('black', -60, 40, 20), world, 40, () => null);
		expect(steps.filter((s) => s.looks && s.order).length).toBeGreaterThan(1);
	});

	it('spares whoever is in the Flowers of Life: David let Corg’s alone fire there (#3586)', () => {
		expect([HUES.black.spares, HUES.pink.spares, HUES.green.spares]).toEqual([true, true, false]);
	});
});

describe('whose orders it takes (#4359)', () => {
	const order = (by: Caller, place: Vec3): Order => ({
		...{ by: by.id, rank: by.rank, at: place, leave: [] }
	});
	const place = at(60, 0);
	const sent = (to: Scout, by: Scout) =>
		give(call([to], callerOf(by)), callerOf(by), order(callerOf(by), place))[0]!;

	it('Corg’s and Sera’s, and goes where they say; no Soldier’s, and none of its own kind’s', () => {
		for (const hue of ['green', 'pink'] as const)
			expect(sent(one('black'), one(hue, -40, 0, 3, 8)).told).toMatchObject({
				...{ by: 8, phase: 'go', at: place }
			});
		expect(sent(one('black'), soldierAt(world, { x: -40, z: 0 }, EAST, 8)).told).toBeUndefined();
		expect(sent(one('black'), one('black', -40, 0, 3, 8)).told).toBeUndefined();
		const { s, steps } = watch(
			sent(one('black', -60), one('green', -70, 0, 3, 8)),
			world,
			12,
			() => null
		);
		expect(apart(s.position, place)).toBeLessThan(45);
		expect(steps.some(attacks)).toBe(false);
	});

	it('drops a search it is on when they send it somewhere else', () => {
		const lost = watch(one('black', -30), world, 14, (ms) => (ms < 1000 ? HERE : null)).s;
		expect(lost.royal!.place).not.toBeNull();
		const far = at(160, 0);
		const by = callerOf(one('green', -40, 0, 3, 8));
		const gone = keepOn([lost], by, order(by, far))[0]!;
		const { s } = watch(gone, world, 12, () => null);
		expect(apart(s.position, far)).toBeLessThan(50);
	});

	it('neither Corg’s nor Sera’s takes its, and a Soldier and the Scouts do, over a Soldier’s', () => {
		const black = one('black', -40, 0, 3, 8);
		for (const hue of ['green', 'pink'] as const)
			expect(sent(one(hue), black).told).toBeUndefined();
		const soldier = soldierAt(world, { x: -44, z: 0 }, EAST, 30);
		const scout = scoutAt(world, { x: -40, z: 4 }, EAST, 31);
		for (const s of [soldier, scout]) expect(sent(s, black).told).toMatchObject({ by: 8 });
		const mine = sent(scout, black);
		expect(sent(mine, soldier).told).toMatchObject({ by: 8 });
		expect(sent(mine, one('pink', -40, 0, 3, 9)).told).toMatchObject({ by: 9 });
		expect(rankOf(black)).toBeGreaterThan(RANK.soldier);
		expect([rankOf(one('pink')), rankOf(one('green'))]).toEqual([2, 2]);
	});

	it('says its orders at its own rank, so that Corg’s word stands over them', () => {
		const { steps } = watch(one('black'), world, 8, () => HERE);
		const orders = steps.flatMap((s) => s.order ?? []);
		expect(orders.length).toBeGreaterThan(1);
		for (const o of orders) expect(o.rank).toBe(rankOf(one('black')));
	});
});

describe('where it is met (#4359)', () => {
	it('by a link, as the other two are, off the score', () => {
		const run = begin('&at=chase&bigger=black');
		expect(run.scouts!.flatMap((s) => (s.guest ? (s.royal?.hue ?? []) : []))).toEqual(['black']);
	});

	it('and staged for a capture (`?shotroyal=30:black`)', () => {
		const stage = pickShotRoyal('?shotroyal=30:black')!;
		expect(stage).toEqual({ kind: 'royal', off: 30, roused: false, hue: 'black' });
		expect(isRoyalStage({ ...stage })).toBe(true);
		const posed = royalPose(begin(''), rulesFor(''), stage);
		expect(posed.scouts!.flatMap((s) => s.royal?.hue ?? [])).toEqual(['black']);
	});

	it('and in no wave of its own accord', () => {
		// In the run's own waves (1..8) and in ?earthendless=old, no black Battloid spawns; from wave 9 on it climbs (#4360).
		for (const wave of [2, 6, 7, 8]) {
			const hues = begin(`&at=chase&wave=${wave}`).scouts!.flatMap((s) => s.royal?.hue ?? []);
			expect(hues).not.toContain('black');
		}
		for (const wave of [9, 13, 16, 19]) {
			const oldHues = begin(`&at=chase&wave=${wave}&earthendless=old`).scouts!.flatMap(
				(s) => s.royal?.hue ?? []
			);
			expect(oldHues).not.toContain('black');
			const hues = begin(`&at=chase&wave=${wave}`).scouts!.flatMap((s) => s.royal?.hue ?? []);
			expect(hues).toContain('black');
		}
	});

	it('several at once, each down on its own', () => {
		const rules = rulesFor('');
		const some = [1, 2, 3].map((id) => one('black', -30 - 14 * id, 0, 4, id));
		let run: Run = { ...placePilot(begin(''), rules, at(-480, -330), 0), scouts: some };
		run = applyHit(run, { victim: { kind: 'scout', id: 2 }, damage: 1000 }, rules).run;
		for (let t = 0; t < 120; t++) run = stepRun(run, hands(), rules).run;
		expect(run.scouts!.map((s) => s.health.left > 0)).toEqual([true, false, true]);
	});
});
